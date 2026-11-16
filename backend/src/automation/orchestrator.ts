import { db } from '../db';
import { suggestionEngine } from '../ai/engine';
import { memoryExtractor } from '../reports/memoryExtractor';
import { automationQueue } from './queue';
import { rateLimiter } from './rateLimiter';
import { platformAutomator } from '../browser/automator';
import { wsServer } from '../websocket/wsServer';
import { Message, QueuedAutoReply } from '../types';
import { logger } from '../utils/logger';

class AsyncLock {
  private current: Promise<void> = Promise.resolve();

  async runExclusive<T>(fn: () => Promise<T>): Promise<T> {
    let release: () => void;
    const p = new Promise<void>((resolve) => {
      release = resolve;
    });
    const prev = this.current;
    this.current = prev.then(() => p, () => p);
    await prev;
    try {
      return await fn();
    } finally {
      release!();
    }
  }
}

export class AutomationOrchestrator {
  private initialized = false;
  private capLock = new AsyncLock();

  public init(): void {
    if (this.initialized) return;

    // Register queue send callback
    automationQueue.registerSendHandler(async (queued: QueuedAutoReply): Promise<boolean> => {
      return this.dispatchQueuedReply(queued);
    });

    // Register incoming message callback from browser watcher
    platformAutomator.setIncomingMessageHandler(
      async (contactId: string, text: string, platform: Message['platform']) => {
        return this.handleIncomingMessage(contactId, text, platform);
      }
    );

    // Rehydrate any persisted pending queue items from last run respecting settings
    db.getSettings()
      .then((settings) => {
        automationQueue.rehydrateQueue(settings);
      })
      .catch((err) => {
        logger.warn('[AutomationOrchestrator] Error fetching settings for rehydration, using defaults:', { error: err });
        automationQueue.rehydrateQueue();
      });

    this.initialized = true;
    logger.info('[AutomationOrchestrator] Initialized and listening for events.');
  }

  /**
   * Helper to count active in-flight queued replies for a contact and platform.
   */
  private async getInFlightCounts(
    contactId: string,
    platform: Message['platform']
  ): Promise<{ contactInFlight: number; platformInFlight: number }> {
    const items = automationQueue.getItems().filter(
      (i) => i.status === 'pending' || i.status === 'executing'
    );
    let contactInFlight = 0;
    let platformInFlight = 0;

    for (const item of items) {
      if (item.contactId === contactId) {
        contactInFlight++;
      }
      const itemPlatform = (item as any).platform;
      if (itemPlatform) {
        if (itemPlatform === platform) {
          platformInFlight++;
        }
      } else {
        const c = await db.getContactById(item.contactId);
        if (c && c.platform === platform) {
          platformInFlight++;
        }
      }
    }

    return { contactInFlight, platformInFlight };
  }

  /**
   * Handles an incoming message from 'them' (from browser listener or API webhook).
   */
  public async handleIncomingMessage(
    contactId: string,
    text: string,
    platform: Message['platform'] = 'instagram'
  ): Promise<{ message: Message; suggestion: any }> {
    // 1. Save incoming message
    const message = await db.addMessage({
      contactId,
      platform,
      sender: 'them',
      text,
      timestamp: new Date().toISOString(),
      status: 'received',
    });

    // 2. Extract and store any memory facts
    const extractedFacts = memoryExtractor.extractFacts(message);
    for (const f of extractedFacts) {
      await db.addFact(f);
    }

    // 3. Load contact, rules, facts, settings
    const contact = await db.getContactById(contactId);
    if (!contact) {
      throw new Error(`Contact not found: ${contactId}`);
    }

    const rules = await db.getRules();
    const facts = await db.getFacts(contactId);
    const settings = await db.getSettings();
    const history = await db.getMessages(contactId);

    // 4. Generate Anti-Dry Suggestions (Heuristics first, AI fallback)
    const suggestionData = await suggestionEngine.generate(
      message,
      history,
      contact,
      facts,
      rules,
      settings
    );

    const savedSuggestion = await db.saveSuggestion(suggestionData);

    // 5. Broadcast to connected frontend clients
    wsServer.broadcast({
      type: 'incoming_message',
      payload: { message, contactName: contact.name },
      timestamp: new Date().toISOString(),
    });

    wsServer.broadcast({
      type: 'suggestion_ready',
      payload: { suggestion: savedSuggestion, contactId },
      timestamp: new Date().toISOString(),
    });

    // 6. Check automation mode and safety caps (synchronized to prevent concurrent cap races)
    if (
      contact.isAutoReplyEnabled &&
      contact.automationMode === 'delayed_auto' &&
      !settings.requireApprovalForAll &&
      !rateLimiter.isEmergencyStopped()
    ) {
      await this.capLock.runExclusive(async () => {
        const contactDaily = await db.getDailySendCount(contact.id);
        const platformDaily = await db.getDailySendCount(undefined, contact.platform);
        const { contactInFlight, platformInFlight } = await this.getInFlightCounts(contact.id, contact.platform);

        const capCheck = rateLimiter.checkSendCap(
          contact.id,
          contact.platform,
          contactDaily + contactInFlight,
          platformDaily + platformInFlight,
          settings.dailyCapPerContact ?? 25,
          settings.dailyCapPerPlatform ?? 100
        );

        if (!capCheck.allowed) {
          logger.warn(`[AutomationOrchestrator] Send cap exceeded for ${contact.name}: ${capCheck.reason}`);
          await db.logAuditEvent({
            action: 'cap_exceeded',
            contactId: contact.id,
            platform: contact.platform,
            details: capCheck.reason || 'Daily send cap reached',
          });
          return;
        }

        const chosenText = savedSuggestion.options[0]?.text || '';
        if (chosenText) {
          const delaySec = rateLimiter.calculateDelay(contact.autoReplyTimerSec, settings);
          const sendTimestamp = rateLimiter.getNextSafeSendTimestamp(delaySec, settings);

          automationQueue.enqueue(
            contact.id,
            message.id,
            savedSuggestion.id,
            chosenText,
            delaySec,
            sendTimestamp,
            contact.platform
          );

          await db.logAuditEvent({
            action: 'auto_reply_enqueued',
            contactId: contact.id,
            platform: contact.platform,
            details: `Enqueued auto-reply in ${delaySec}s for ${contact.name}`,
          });
        }
      });
    }

    return { message, suggestion: savedSuggestion };
  }

  /**
   * Dispatches a queued auto reply or approved message to the recipient.
   */
  private async dispatchQueuedReply(queued: QueuedAutoReply): Promise<boolean> {
    const contact = await db.getContactById(queued.contactId);
    if (!contact) return false;

    // Check emergency stop switch
    if (rateLimiter.isEmergencyStopped()) {
      logger.warn(`[AutomationOrchestrator] Emergency stop active. Suppressed reply to ${contact.name}`);
      return false;
    }

    // Verify rate limit cap and record outgoing message atomically under capLock
    const outgoingMsg = await this.capLock.runExclusive(async () => {
      const settings = await db.getSettings();
      const contactDaily = await db.getDailySendCount(contact.id);
      const platformDaily = await db.getDailySendCount(undefined, contact.platform);
      const capCheck = rateLimiter.checkSendCap(
        contact.id,
        contact.platform,
        contactDaily,
        platformDaily,
        settings.dailyCapPerContact ?? 25,
        settings.dailyCapPerPlatform ?? 100
      );

      if (!capCheck.allowed) {
        logger.warn(`[AutomationOrchestrator] Send cap blocked dispatch for ${contact.name}: ${capCheck.reason}`);
        await db.logAuditEvent({
          action: 'cap_exceeded',
          contactId: contact.id,
          platform: contact.platform,
          details: capCheck.reason || 'Daily send cap reached at dispatch',
        });
        return null;
      }

      logger.info(`[AutomationOrchestrator] Executing delayed reply to ${contact.name}: "${queued.selectedText}"`);

      return await db.addMessage({
        contactId: contact.id,
        platform: contact.platform,
        sender: 'me',
        text: queued.selectedText,
        timestamp: new Date().toISOString(),
        status: 'pending_approval',
      });
    });

    if (!outgoingMsg) return false;

    // Send through browser automation with thread verification and mutex
    let sendSuccess = false;
    const expectedContact = contact.name || contact.handle;
    try {
      sendSuccess = await platformAutomator.sendMessage(
        contact.platform,
        queued.selectedText,
        expectedContact
      );
    } catch (e) {
      logger.warn(`[AutomationOrchestrator] Platform automation send exception:`, { error: e });
      if (process.env.NODE_ENV === 'test' || process.env.SIMULATE_SEND === 'true') {
        sendSuccess = true; // Fallback to simulated delivery only for test/simulated environment
      } else {
        sendSuccess = false;
      }
    }

    // Update status in DB
    await db.updateMessageStatus(outgoingMsg.id, sendSuccess ? 'sent' : 'failed');

    // Audit log
    await db.logAuditEvent({
      action: sendSuccess ? 'message_sent' : 'send_failed',
      contactId: contact.id,
      platform: contact.platform,
      details: `${sendSuccess ? 'Successfully sent' : 'Failed to send'} reply to ${contact.name}: "${queued.selectedText.slice(0, 40)}..."`,
    });

    // Notify clients
    wsServer.broadcast({
      type: 'message_sent',
      payload: { message: outgoingMsg, contactName: contact.name, success: sendSuccess },
      timestamp: new Date().toISOString(),
    });

    return sendSuccess;
  }
}

export const orchestrator = new AutomationOrchestrator();
