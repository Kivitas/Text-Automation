import { v4 as uuidv4 } from 'uuid';
import { AISettings, QueuedAutoReply } from '../types';
import { rateLimiter } from './rateLimiter';
import { db } from '../db';
import { logger } from '../utils/logger';

type SendCallback = (queued: QueuedAutoReply, signal?: AbortSignal) => Promise<boolean>;

interface QueueEntry {
  item: QueuedAutoReply;
  timer: NodeJS.Timeout | null;
  abortController: AbortController;
}

const MAX_STALE_REHYDRATE_AGE_MS = 30 * 60 * 1000; // 30 minutes

export class AutomationQueueManager {
  private queue: Map<string, QueueEntry> = new Map();
  private sendHandler: SendCallback | null = null;
  private onQueueChangeCallback: (() => void) | null = null;

  public registerSendHandler(handler: SendCallback): void {
    this.sendHandler = handler;
  }

  public onQueueChange(cb: () => void): void {
    this.onQueueChangeCallback = cb;
  }

  private notifyChange(): void {
    this.persistQueueState();
    if (this.onQueueChangeCallback) {
      this.onQueueChangeCallback();
    }
  }

  private persistQueueState(): void {
    try {
      db.savePendingQueue(this.getItems());
    } catch (err) {
      logger.warn('[Queue] Warning persisting queue to database:', { error: err });
    }
  }

  /**
   * Rehydrates pending, executing, and paused items from persistent storage.
   * Staggers overdue items with random jitter spread (30-300s increments) respecting quiet hours.
   * Rehydrates executing items as pending.
   * Keeps paused items in queue map with status paused until cancelled (no auto-retry).
   */
  public rehydrateQueue(settings?: AISettings): number {
    try {
      const persisted = db.getPendingQueue();
      let count = 0;
      let overdueCount = 0;
      let accumulatedStaggerSec = 0;
      const now = Date.now();

      const activeSettings: AISettings = settings || {
        preferredProvider: 'gemini',
        filterExplicit: true,
        quietHoursStart: '23:30',
        quietHoursEnd: '08:30',
        minDelaySeconds: 120,
        maxDelaySeconds: 420,
        timezone: 'Asia/Kolkata',
      };

      for (const item of persisted) {
        // Rehydrate 'executing' items as pending
        if (item.status === 'executing') {
          item.status = 'pending';
        }

        // Keep paused items visible in queue with no timer (no auto-retry loops)
        if (item.status === 'paused') {
          if (this.queue.has(item.id)) {
            const existing = this.queue.get(item.id);
            if (existing?.timer) clearTimeout(existing.timer);
          }
          this.queue.set(item.id, { item, timer: null, abortController: new AbortController() });
          count++;
          continue;
        }

        if (item.status === 'pending') {
          if (this.queue.has(item.id)) {
            const existing = this.queue.get(item.id);
            if (existing?.timer) clearTimeout(existing.timer);
          }

          let scheduledTime = item.scheduledTime ?? now;
          if (scheduledTime <= now) {
            // Expire items that are excessively stale after prolonged downtime
            if (now - scheduledTime > MAX_STALE_REHYDRATE_AGE_MS) {
              item.status = 'cancelled';
              logger.warn(`[Queue] Expired stale queue item ${item.id} (overdue by >30m).`);
              continue;
            }
            // Overdue item from brief restart: stagger with random jitter spread (30-300s increments)
            overdueCount++;
            const jitterIncrement = Math.floor(Math.random() * (300 - 30 + 1)) + 30; // 30-300s
            accumulatedStaggerSec += jitterIncrement;
            scheduledTime = rateLimiter.getNextSafeSendTimestamp(accumulatedStaggerSec, activeSettings);
            item.scheduledTime = scheduledTime;
          } else {
            const delaySec = Math.max(0, Math.round((scheduledTime - now) / 1000));
            scheduledTime = rateLimiter.getNextSafeSendTimestamp(delaySec, activeSettings);
            item.scheduledTime = scheduledTime;
          }

          const waitMs = Math.max(1000, scheduledTime - Date.now());
          const timer = setTimeout(async () => {
            await this.executeItem(item.id);
          }, waitMs);

          this.queue.set(item.id, { item, timer, abortController: new AbortController() });
          count++;
        }
      }

      this.persistQueueState();
      logger.info(`[Queue] Rehydrated ${count} queue items (${overdueCount} overdue staggered) from persistent storage.`);
      return count;
    } catch (err) {
      logger.error('[Queue] Error during queue rehydration:', { error: err });
      return 0;
    }
  }

  /**
   * Drains active timers and ensures all items are persisted for clean shutdown.
   */
  public drainOrPersist(): void {
    for (const [id, entry] of this.queue.entries()) {
      if (entry.timer) {
        clearTimeout(entry.timer);
        entry.timer = null;
      }
      if (entry.item.status === 'executing') {
        entry.item.status = 'pending';
      }
    }
    this.persistQueueState();
    logger.info(`[Queue] Cleanly drained and persisted ${this.queue.size} queue items.`);
  }

  /**
   * Enqueues an auto-reply to be sent after delaySeconds.
   */
  public enqueue(
    contactId: string,
    messageId: string,
    suggestionId: string,
    selectedText: string,
    delaySeconds: number,
    scheduledTimestamp: number,
    platform?: string
  ): QueuedAutoReply {
    const id = uuidv4();
    const waitMs = Math.max(1000, scheduledTimestamp - Date.now());

    const item: QueuedAutoReply = {
      id,
      contactId,
      messageId,
      suggestionId,
      selectedText,
      scheduledTime: scheduledTimestamp,
      delaySeconds,
      status: 'pending',
    };
    if (platform) {
      (item as any).platform = platform;
    }

    const timer = setTimeout(async () => {
      await this.executeItem(id);
    }, waitMs);

    this.queue.set(id, { item, timer, abortController: new AbortController() });
    this.notifyChange();
    logger.info(`[Queue] Enqueued reply for contact ${contactId} in ${Math.round(waitMs / 1000)}s (ID: ${id})`);
    return item;
  }

  /**
   * Cancels a pending or paused queued item (manual review safety gate).
   */
  public cancel(id: string): boolean {
    const entry = this.queue.get(id);
    if (!entry) return false;

    if (entry.timer) {
      clearTimeout(entry.timer);
      entry.timer = null;
    }
    entry.abortController.abort();
    entry.item.status = 'cancelled';
    this.queue.delete(id);
    this.notifyChange();
    logger.info(`[Queue] Cancelled queued reply: ${id}`);
    return true;
  }

  /**
   * Emergency stop: clears all pending timers and marks them paused/cancelled.
   */
  public cancelAll(): number {
    let count = 0;
    for (const [, entry] of this.queue.entries()) {
      if (entry.timer) {
        clearTimeout(entry.timer);
        entry.timer = null;
      }
      entry.abortController.abort();
      entry.item.status = 'cancelled';
      count++;
    }
    this.queue.clear();
    rateLimiter.setEmergencyStop(true);
    this.notifyChange();
    logger.info(`[Queue] Emergency stop engaged: ${count} queue items cleared.`);
    return count;
  }

  /**
   * Resumes normal operation after emergency stop.
   */
  public resume(): void {
    rateLimiter.setEmergencyStop(false);
    this.notifyChange();
    logger.info('[Queue] Operation resumed from emergency stop.');
  }

  /**
   * Executes the sending of the reply when timer fires.
   * Paused (failed) items are kept in a visible 'paused' state in the queue map until cancelled.
   */
  private async executeItem(id: string): Promise<void> {
    const entry = this.queue.get(id);
    if (!entry) return;

    if (rateLimiter.isEmergencyStopped()) {
      logger.warn(`[Queue] Skipped sending item ${id} due to emergency stop.`);
      entry.item.status = 'cancelled';
      this.queue.delete(id);
      this.notifyChange();
      return;
    }

    entry.item.status = 'executing';
    entry.timer = null;
    this.notifyChange();

    try {
      if (this.sendHandler) {
        const success = await this.sendHandler(entry.item, entry.abortController.signal);
        if ((entry.item.status as string) !== 'cancelled' && !entry.abortController.signal.aborted) {
          entry.item.status = success ? 'completed' : 'paused';
        }
      } else {
        logger.warn('[Queue] No sendHandler registered, cannot dispatch message.');
        if ((entry.item.status as string) !== 'cancelled') {
          entry.item.status = 'paused';
        }
      }
    } catch (err) {
      logger.error(`[Queue] Error executing item ${id}:`, { error: err });
      if ((entry.item.status as string) !== 'cancelled') {
        entry.item.status = 'paused';
      }
    } finally {
      const currentStatus = entry.item.status as string;
      if (currentStatus === 'completed' || currentStatus === 'cancelled' || entry.abortController.signal.aborted) {
        this.queue.delete(id);
      } else if (currentStatus === 'paused') {
        // Paused (failed) items should be kept in a visible 'paused' state in queue map until cancelled
        entry.timer = null;
      }
      this.notifyChange();
    }
  }

  /**
   * Lists all current queue items.
   */
  public getItems(): QueuedAutoReply[] {
    return Array.from(this.queue.values()).map((v) => v.item);
  }
}

export const automationQueue = new AutomationQueueManager();
