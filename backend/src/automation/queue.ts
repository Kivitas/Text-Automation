import { v4 as uuidv4 } from 'uuid';
import { AISettings, Platform, QueuedAutoReply } from '../types';
import { rateLimiter } from './rateLimiter';
import { db } from '../db';
import { logger } from '../utils/logger';

type SendCallback = (queued: QueuedAutoReply, signal?: AbortSignal) => Promise<boolean>;

interface QueueEntry {
  item: QueuedAutoReply;
  timer: NodeJS.Timeout | null;
  abortController: AbortController;
}

const MAX_STALE_REHYDRATE_AGE_MS = 30 * 60 * 1000;

export class AutomationQueueManager {
  private queue: Map<string, QueueEntry> = new Map();
  private sendHandler: SendCallback | null = null;
  private onQueueChangeCallback: (() => void) | null = null;
  private loaded = false;
  private ready = false;
  private draining = false;

  public registerSendHandler(handler: SendCallback): void {
    this.sendHandler = handler;
  }

  public onQueueChange(cb: () => void): void {
    this.onQueueChangeCallback = cb;
  }

  private notifyChange(): void {
    this.onQueueChangeCallback?.();
  }

  private persistQueueState(): boolean {
    try {
      db.savePendingQueue(this.getItems());
      return true;
    } catch (err) {
      logger.warn('[Queue] Failed to persist queue state:', { error: err });
      return false;
    }
  }

  private schedule(entry: QueueEntry): void {
    const waitMs = Math.max(1000, (entry.item.scheduledTime ?? Date.now()) - Date.now());
    entry.timer = setTimeout(() => void this.executeItem(entry.item.id), waitMs);
  }

  private loadQueue(): void {
    if (this.loaded) return;

    for (const item of db.getPendingQueue()) {
      if (item.status === 'executing' || item.status === 'sending') {
        item.status = 'paused';
        item.pauseReason = 'delivery_uncertain';
      }
      if (item.status === 'queued') item.status = 'pending';
      if (item.status === 'pending' || item.status === 'paused') {
        this.queue.set(item.id, { item, timer: null, abortController: new AbortController() });
      }
    }
    this.loaded = true;
  }

  /**
   * Reschedules pending work and pauses interrupted delivery attempts for review.
   */
  public rehydrateQueue(settings?: AISettings): number {
    if (this.ready || this.draining) return 0;

    this.loadQueue();
    let accumulatedStaggerSec = 0;
    const now = Date.now();
    const stopped = settings?.emergencyStop || rateLimiter.isEmergencyStopped();
    const activeSettings: AISettings = settings || {
      preferredProvider: 'gemini',
      filterExplicit: true,
      quietHoursStart: '23:30',
      quietHoursEnd: '08:30',
      minDelaySeconds: 120,
      maxDelaySeconds: 420,
      timezone: 'Asia/Kolkata',
    };

    for (const { item } of this.queue.values()) {
      if (item.status !== 'pending') continue;

      const legacyTimestamp = Date.parse(item.scheduledSendTime ?? '');
      const scheduledTime = item.scheduledTime ?? (Number.isFinite(legacyTimestamp) ? legacyTimestamp : now);
      if (stopped || now - scheduledTime > MAX_STALE_REHYDRATE_AGE_MS) {
        this.queue.delete(item.id);
        continue;
      }

      let delaySec = Math.ceil((scheduledTime - now) / 1000);
      if (scheduledTime <= now) {
        accumulatedStaggerSec += Math.floor(Math.random() * (300 - 30 + 1)) + 30;
        delaySec = accumulatedStaggerSec;
      }
      item.scheduledTime = rateLimiter.getNextSafeSendTimestamp(delaySec, activeSettings);
    }

    const saved = this.persistQueueState();
    for (const entry of this.queue.values()) {
      if (entry.item.status !== 'pending') continue;
      if (saved) {
        this.schedule(entry);
      } else {
        entry.item.status = 'paused';
        entry.item.pauseReason = 'storage_error';
      }
    }
    this.ready = true;
    this.notifyChange();
    logger.info(`[Queue] Recovered ${this.queue.size} queue items from local storage.`);
    return this.queue.size;
  }

  /**
   * Stops timers and pauses any send that was in progress when shutdown began.
   */
  public drainOrPersist(): void {
    this.draining = true;
    if (!this.loaded) return;

    for (const entry of this.queue.values()) {
      if (entry.timer) {
        clearTimeout(entry.timer);
        entry.timer = null;
      }
      if (entry.item.status === 'executing') {
        entry.abortController.abort();
        entry.item.status = 'paused';
        entry.item.pauseReason = 'delivery_uncertain';
      }
    }
    this.persistQueueState();
  }

  public enqueue(
    contactId: string,
    messageId: string,
    suggestionId: string,
    selectedText: string,
    delaySeconds: number,
    scheduledTimestamp: number,
    platform?: Platform
  ): QueuedAutoReply {
    if (this.draining) throw new Error('Queue is shutting down');

    this.loadQueue();
    if (suggestionId) {
      const existing = this.getItems().find(
        (item) => item.contactId === contactId && item.suggestionId === suggestionId
      );
      if (existing) return existing;
    }

    const item: QueuedAutoReply = {
      id: uuidv4(),
      contactId,
      messageId,
      suggestionId,
      selectedText,
      scheduledTime: scheduledTimestamp,
      delaySeconds,
      platform,
      status: 'pending',
    };
    const entry = { item, timer: null, abortController: new AbortController() };
    this.queue.set(item.id, entry);
    if (!this.persistQueueState()) {
      this.queue.delete(item.id);
      throw new Error('Could not persist queued reply');
    }
    if (this.ready) this.schedule(entry);
    this.notifyChange();
    logger.info(`[Queue] Enqueued reply for contact ${contactId} (ID: ${item.id}).`);
    return { ...item };
  }

  private cancelEntries(entries: QueueEntry[]): void {
    for (const entry of entries) {
      if (entry.timer) {
        clearTimeout(entry.timer);
        entry.timer = null;
      }
      entry.abortController.abort();
      this.queue.delete(entry.item.id);
    }

    if (!this.persistQueueState()) {
      for (const entry of entries) {
        entry.item.pauseReason = entry.item.status === 'executing'
          ? 'delivery_uncertain'
          : entry.item.pauseReason ?? 'storage_error';
        entry.item.status = 'paused';
        this.queue.set(entry.item.id, entry);
      }
      this.notifyChange();
      throw new Error('Could not persist queue cancellation');
    }

    this.notifyChange();
  }

  public cancel(id: string): boolean {
    this.loadQueue();
    const entry = this.queue.get(id);
    if (!entry) return false;
    this.cancelEntries([entry]);
    return true;
  }

  public cancelContact(contactId: string): void {
    this.loadQueue();
    const entries = [...this.queue.values()].filter(({ item }) => item.contactId === contactId);
    if (entries.length > 0) this.cancelEntries(entries);
  }

  public cancelAll(): number {
    this.loadQueue();
    rateLimiter.setEmergencyStop(true);
    const entries = [...this.queue.values()];
    this.cancelEntries(entries);
    logger.info(`[Queue] Emergency stop engaged: ${entries.length} queue items cleared.`);
    return entries.length;
  }

  public resume(): void {
    rateLimiter.setEmergencyStop(false);
    this.notifyChange();
    logger.info('[Queue] Operation resumed from emergency stop.');
  }

  private async executeItem(id: string): Promise<void> {
    const entry = this.queue.get(id);
    if (!entry || entry.item.status !== 'pending' || this.draining) return;
    entry.timer = null;

    if (rateLimiter.isEmergencyStopped()) {
      try {
        this.cancelEntries([entry]);
      } catch (err) {
        logger.warn('[Queue] Emergency-stop cancellation could not be saved:', { error: err });
      }
      return;
    }

    entry.item.status = 'executing';
    if (!this.persistQueueState()) {
      entry.item.status = 'paused';
      entry.item.pauseReason = 'storage_error';
      this.notifyChange();
      return;
    }
    this.notifyChange();

    const signal = entry.abortController.signal;
    let sent = false;
    try {
      if (this.sendHandler && !signal.aborted) {
        sent = await this.sendHandler({ ...entry.item }, signal);
      }
    } catch (err) {
      logger.error(`[Queue] Error executing item ${id}:`, { error: err });
    }

    if (signal.aborted) return;
    if (sent) {
      this.queue.delete(id);
    } else {
      entry.item.status = 'paused';
      entry.item.pauseReason = 'dispatch_failed';
    }
    this.persistQueueState();
    this.notifyChange();
  }

  public getItems(): QueuedAutoReply[] {
    this.loadQueue();
    return [...this.queue.values()].map(({ item }) => ({ ...item }));
  }
}

export const automationQueue = new AutomationQueueManager();
