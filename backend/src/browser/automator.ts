import crypto from 'crypto';
import { EventEmitter } from 'events';
import { Page } from 'playwright-core';
import { browserController } from './controller';
import { Platform } from '../types';
import { rateLimiter } from '../automation/rateLimiter';
import { PLATFORM_SELECTORS } from './selectors';
import { db } from '../db';
import { logger } from '../utils/logger';

export function hashMessage(text: string): string {
  return crypto.createHash('sha256').update(text.trim()).digest('hex');
}

export class AsyncMutex {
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

// Global async mutex so concurrent sends never interleave on the shared page
export const globalAutomatorSendMutex = new AsyncMutex();

interface MessageHashEntry {
  hash: string;
  timestamp: number;
}

export class PlatformAutomator extends EventEmitter {
  private watcherTimer: NodeJS.Timeout | null = null;
  private lastSeenMessageHash: string | null = null;
  private recentHashes: MessageHashEntry[] = [];
  private readonly maxRecentHashes = 30;
  private lastOutgoingTimestamp: number = 0;
  private activeWatchedContactId: string | null = null;
  private activeWatchedPlatform: Platform | null = null;
  private isPolling: boolean = false;
  private incomingMessageHandler:
    | ((contactId: string, text: string, platform: Platform) => Promise<any>)
    | null = null;

  constructor() {
    super();
  }

  /**
   * Registers callback invoked when a new incoming message is scraped.
   */
  public setIncomingMessageHandler(
    handler: (contactId: string, text: string, platform: Platform) => Promise<any>
  ): void {
    this.incomingMessageHandler = handler;
  }

  /**
   * Opens Instagram Direct Messages inbox.
   */
  async openInstagram(): Promise<boolean> {
    try {
      await browserController.navigate('https://www.instagram.com/direct/inbox/', 'instagram');
      return true;
    } catch (err) {
      logger.error('[PlatformAutomator] Failed to open Instagram:', { error: err });
      return false;
    }
  }

  /**
   * Opens WhatsApp Web.
   */
  async openWhatsApp(): Promise<boolean> {
    try {
      await browserController.navigate('https://web.whatsapp.com/', 'whatsapp');
      return true;
    } catch (err) {
      logger.error('[PlatformAutomator] Failed to open WhatsApp:', { error: err });
      return false;
    }
  }

  /**
   * Scrapes the latest incoming message from the open conversation in the active browser tab.
   */
  async scrapeLatestIncomingMessage(platform: Platform): Promise<string | null> {
    const page = browserController.getActivePage();
    if (!page) {
      return null;
    }

    try {
      if (platform === 'whatsapp') {
        return await this.scrapeWhatsAppLatest(page);
      } else if (platform === 'instagram') {
        return await this.scrapeInstagramLatest(page);
      } else {
        return await this.scrapeGenericLatest(page);
      }
    } catch (err) {
      logger.warn(`[PlatformAutomator] Error scraping latest message for ${platform}:`, { error: err });
      return null;
    }
  }

  /**
   * WhatsApp Web: Scrapes the latest .message-in bubble text.
   */
  private async scrapeWhatsAppLatest(page: Page): Promise<string | null> {
    const config = PLATFORM_SELECTORS.whatsapp;
    return await page.evaluate((cfg) => {
      let inBubbles: NodeListOf<Element> | null = null;
      for (const sel of cfg.incomingBubbleSelectors) {
        const found = document.querySelectorAll(sel);
        if (found && found.length > 0) {
          inBubbles = found;
          break;
        }
      }

      if (!inBubbles || inBubbles.length === 0) return null;

      const lastBubble = inBubbles[inBubbles.length - 1];
      const textNode = lastBubble.querySelector('.selectable-text, .copyable-text, span._ao3e, span');
      return textNode ? (textNode.textContent || '').trim() : null;
    }, config);
  }

  /**
   * Instagram Web: Scrapes the latest incoming message bubble in the open DM thread.
   */
  private async scrapeInstagramLatest(page: Page): Promise<string | null> {
    const config = PLATFORM_SELECTORS.instagram;
    return await page.evaluate((cfg) => {
      const main = document.querySelector('div[role="main"]') || document.body;
      const rows = Array.from(main.querySelectorAll('div[role="row"], div[role="listitem"]')) as HTMLElement[];

      if (rows.length > 0) {
        // Iterate backwards through rows to find the latest incoming bubble
        for (let i = rows.length - 1; i >= 0; i--) {
          const row = rows[i];
          const isOutgoing =
            row.querySelector(cfg.outgoingBubbleSelectors.join(',')) !== null ||
            window.getComputedStyle(row).justifyContent === 'flex-end';

          if (!isOutgoing) {
            const textEl = row.querySelector('div[dir="auto"], span[dir="auto"], div[role="none"]');
            const text = textEl ? (textEl.textContent || '').trim() : '';
            if (text && !text.includes('Seen') && !text.includes('Active')) {
              return text;
            }
          }
        }
      }

      // Fallback: search for dir="auto" text elements inside main excluding message input
      const textNodes = Array.from(main.querySelectorAll('div[dir="auto"]')) as HTMLElement[];
      for (let i = textNodes.length - 1; i >= 0; i--) {
        const node = textNodes[i];
        if (node.getAttribute('contenteditable') === 'true' || node.closest('div[role="textbox"]')) {
          continue;
        }
        const text = (node.textContent || '').trim();
        if (text && text.length > 0 && text.length < 500) {
          return text;
        }
      }

      return null;
    }, config);
  }

  /**
   * Generic fallback for custom platforms
   */
  private async scrapeGenericLatest(page: Page): Promise<string | null> {
    const config = PLATFORM_SELECTORS.generic;
    return await page.evaluate((cfg) => {
      for (const sel of cfg.incomingBubbleSelectors) {
        const candidates = document.querySelectorAll(sel);
        if (candidates.length > 0) {
          return (candidates[candidates.length - 1].textContent || '').trim();
        }
      }
      return null;
    }, config);
  }

  /**
   * Starts periodic background polling for incoming messages in the open browser tab.
   */
  startIncomingWatcher(contactId: string, platform: Platform, intervalMs = 4000): void {
    if (this.watcherTimer) {
      clearInterval(this.watcherTimer);
    }

    this.activeWatchedContactId = contactId;
    this.activeWatchedPlatform = platform;
    this.recentHashes = [];

    // Load persisted watcher state if present
    const state = db.getWatcherState();
    if (state[contactId]) {
      this.lastSeenMessageHash = state[contactId].lastMessageHash;
      this.recentHashes.push({
        hash: state[contactId].lastMessageHash,
        timestamp: Date.parse(state[contactId].timestamp) || Date.now(),
      });
    } else {
      this.lastSeenMessageHash = null;
    }

    logger.info(
      `[PlatformAutomator] Starting incoming watcher for contact ${contactId} on ${platform} (${intervalMs}ms)`
    );

    this.watcherTimer = setInterval(async () => {
      await this.pollIncomingMessage();
    }, intervalMs);
  }

  /**
   * Stops the background incoming message watcher.
   */
  stopIncomingWatcher(): void {
    if (this.watcherTimer) {
      clearInterval(this.watcherTimer);
      this.watcherTimer = null;
      this.activeWatchedContactId = null;
      this.activeWatchedPlatform = null;
      this.lastSeenMessageHash = null;
      this.recentHashes = [];
      this.lastOutgoingTimestamp = 0;
      logger.info('[PlatformAutomator] Stopped incoming message watcher.');
    }
  }

  /**
   * Checks whether the incoming message watcher is actively running.
   */
  isWatcherRunning(): boolean {
    return this.watcherTimer !== null;
  }

  /**
   * Internal polling cycle with sha256 message deduplication and persistent state.
   * Capped scraped text (2000 chars), ring-buffer hash tracking with timestamps,
   * and debug logging replacing silent catches.
   */
  private async pollIncomingMessage(): Promise<void> {
    if (this.isPolling) return;
    if (!this.activeWatchedContactId || !this.activeWatchedPlatform) return;
    const page = browserController.getActivePage();
    if (!page) return;

    this.isPolling = true;
    try {
      const latestText = await this.scrapeLatestIncomingMessage(this.activeWatchedPlatform);
      if (!latestText || !latestText.trim()) return;

      const trimmed = latestText.trim();
      const capped = trimmed.length > 2000 ? trimmed.slice(0, 2000) : trimmed;
      const currentHash = hashMessage(capped);
      const now = Date.now();

      // Check if the latest bubble on the page is an outgoing message
      const isLatestBubbleOutgoing = await page.evaluate(() => {
        const all = Array.from(
          document.querySelectorAll('.message-in, .message-out, div[role="row"], div[role="listitem"]')
        );
        if (all.length === 0) return false;
        const last = all[all.length - 1];
        if (last.classList.contains('message-out')) return true;
        if (last.querySelector('[data-testid="outgoing-message"], .x1heor9g')) return true;
        if (window.getComputedStyle(last).justifyContent === 'flex-end') return true;
        return false;
      }).catch(() => false);

      if (isLatestBubbleOutgoing) {
        this.lastOutgoingTimestamp = Math.max(this.lastOutgoingTimestamp, now);
      }

      // Establish baseline on first poll to prevent re-triggering historical messages
      if (this.lastSeenMessageHash === null && this.recentHashes.length === 0) {
        this.lastSeenMessageHash = currentHash;
        this.recentHashes.push({ hash: currentHash, timestamp: now });

        const state = db.getWatcherState();
        state[this.activeWatchedContactId] = {
          lastMessageHash: currentHash,
          timestamp: new Date().toISOString(),
        };
        db.saveWatcherState(state);
        logger.info(`[PlatformAutomator] Watcher initialized baseline: "${capped.slice(0, 35)}..." [hash: ${currentHash.slice(0, 8)}]`);
        return;
      }

      // Check if message is new:
      // 1. Current hash differs from the most recent hash (after a different message), OR
      // 2. Current hash equals previous hash but an outgoing message was sent/detected since then
      const lastEntry = this.recentHashes.length > 0 ? this.recentHashes[this.recentHashes.length - 1] : null;
      const isDifferentMessage = !lastEntry || currentHash !== lastEntry.hash;
      const isRepeatedAfterOutgoing =
        lastEntry !== null &&
        currentHash === lastEntry.hash &&
        this.lastOutgoingTimestamp > lastEntry.timestamp;

      if (isDifferentMessage || isRepeatedAfterOutgoing) {
        logger.info(`[PlatformAutomator] New incoming message detected via watcher: "${capped.slice(0, 50)}..." [hash: ${currentHash.slice(0, 8)}]`);
        this.lastSeenMessageHash = currentHash;
        this.recentHashes.push({ hash: currentHash, timestamp: now });
        if (this.recentHashes.length > this.maxRecentHashes) {
          this.recentHashes.shift();
        }

        const state = db.getWatcherState();
        state[this.activeWatchedContactId] = {
          lastMessageHash: currentHash,
          timestamp: new Date().toISOString(),
        };
        db.saveWatcherState(state);

        if (this.incomingMessageHandler) {
          await this.incomingMessageHandler(
            this.activeWatchedContactId,
            capped,
            this.activeWatchedPlatform
          );
        } else {
          const { orchestrator } = await import('../automation/orchestrator');
          await orchestrator.handleIncomingMessage(
            this.activeWatchedContactId,
            capped,
            this.activeWatchedPlatform
          );
        }
      }
    } catch (err) {
      logger.debug('[PlatformAutomator] Error during pollIncomingMessage cycle:', { error: err });
    } finally {
      this.isPolling = false;
    }
  }

  /**
   * Verifies that the open conversation in the browser matches the expected contact handle or name.
   */
  private async verifyOpenConversation(page: Page, expected: string): Promise<boolean> {
    try {
      const cleanExpected = expected.trim().toLowerCase();
      if (!cleanExpected) return true;
      const withoutAt = cleanExpected.startsWith('@') ? cleanExpected.slice(1) : cleanExpected;

      // Check page title
      const title = await page.title().catch(() => '');
      const lowerTitle = title.toLowerCase();
      if (lowerTitle.includes(cleanExpected) || (withoutAt && lowerTitle.includes(withoutAt))) {
        return true;
      }

      // Check header and conversation elements scoped strictly to the active thread panel
      // (avoiding left-sidebar inbox lists like #side / #pane-side / nav / aside)
      const headerMatched = await page.evaluate(
        ({ target, noAt }: { target: string; noAt: string }) => {
          if (document.title) {
            const dt = document.title.toLowerCase();
            if (dt.includes(target) || (noAt && dt.includes(noAt))) return true;
          }

          const scopedHeaderSelectors = [
            '#main header',
            'div[data-testid="conversation-header"]',
            'div[data-testid="chat-title"]',
            'div[role="main"] header',
            'div[role="main"] [data-testid*="header"]',
            'div[role="main"] [role="heading"]',
            'div[role="main"] h1',
            'div[role="main"] h2',
            'div[role="main"] > div > div > div:first-child',
            'main header',
            '.chat-header',
          ];

          for (const sel of scopedHeaderSelectors) {
            const elements = document.querySelectorAll(sel);
            for (const el of Array.from(elements)) {
              // Explicitly skip any element nested inside a sidebar/navigation pane
              if (el.closest('#side, #pane-side, nav, aside, [role="navigation"]')) {
                continue;
              }
              const text = (el.textContent || '').toLowerCase();
              const titleAttr = (el.getAttribute('title') || '').toLowerCase();
              if (text.includes(target) || (noAt && text.includes(noAt))) return true;
              if (titleAttr.includes(target) || (noAt && titleAttr.includes(noAt))) return true;
            }
          }

          return false;
        },
        { target: cleanExpected, noAt: withoutAt }
      ).catch(() => false);

      return headerMatched;
    } catch {
      return false;
    }
  }

  /**
   * Sends a message into the currently open conversation with human typing simulation.
   * Protected by global async mutex to prevent concurrent interleaving on the shared page.
   * If expectedContact is provided, verifies open conversation header/title matches before typing.
   */
  async sendMessage(platform: Platform, text: string, expectedContact?: string): Promise<boolean> {
    return await globalAutomatorSendMutex.runExclusive(async () => {
      const page = browserController.getActivePage();
      if (!page) {
        logger.error('[PlatformAutomator] No active page available to send message.');
        return false;
      }

      if (rateLimiter.isEmergencyStopped()) {
        logger.warn('[PlatformAutomator] Sending aborted: Emergency Stop active.');
        return false;
      }

      // Verify open conversation matches expected contact if provided
      if (expectedContact) {
        const matches = await this.verifyOpenConversation(page, expectedContact);
        if (!matches) {
          logger.warn(`[PlatformAutomator] Thread mismatch: expected "${expectedContact}" not found in page header/title.`);
          this.emit('thread_mismatch', {
            platform,
            expectedContact,
            timestamp: new Date().toISOString(),
          });
          return false;
        }
      }

      try {
        let sent = false;
        if (platform === 'instagram') {
          sent = await this.sendInstagramMessage(page, text);
        } else if (platform === 'whatsapp') {
          sent = await this.sendWhatsAppMessage(page, text);
        } else {
          sent = await this.sendGenericMessage(page, text);
        }

        if (sent) {
          this.lastOutgoingTimestamp = Date.now();
        }
        return sent;
      } catch (err: any) {
        logger.error(`[PlatformAutomator] Error typing and sending to ${platform}:`, { error: err });
        this.emit('selectors_broken', {
          platform,
          error: err.message || String(err),
          timestamp: new Date().toISOString(),
        });
        return false;
      }
    });
  }

  /**
   * Instagram Web DM sender
   */
  private async sendInstagramMessage(page: Page, text: string): Promise<boolean> {
    const selectors = PLATFORM_SELECTORS.instagram.inputSelectors;
    let input = null;

    for (const sel of selectors) {
      try {
        input = await page.waitForSelector(sel, { timeout: 3000 });
        if (input) break;
      } catch {
        // try next fallback selector
      }
    }

    if (!input) {
      this.emit('selectors_broken', {
        platform: 'instagram',
        type: 'input_not_found',
        timestamp: new Date().toISOString(),
      });
      throw new Error('Instagram message input field not found using resilient selectors.');
    }

    await input.click();
    await page.waitForTimeout(300 + Math.random() * 200);

    // Human typing simulation
    await this.typeHumanLike(page, text);

    await page.waitForTimeout(200 + Math.random() * 300);
    await page.keyboard.press('Enter');

    logger.info(`[PlatformAutomator] Instagram message sent: "${text}"`);
    return true;
  }

  /**
   * WhatsApp Web sender
   */
  private async sendWhatsAppMessage(page: Page, text: string): Promise<boolean> {
    const selectors = PLATFORM_SELECTORS.whatsapp.inputSelectors;
    let input = null;

    for (const sel of selectors) {
      try {
        input = await page.waitForSelector(sel, { timeout: 3000 });
        if (input) break;
      } catch {
        // try next fallback selector
      }
    }

    if (!input) {
      this.emit('selectors_broken', {
        platform: 'whatsapp',
        type: 'input_not_found',
        timestamp: new Date().toISOString(),
      });
      throw new Error('WhatsApp message input field not found using resilient selectors.');
    }

    await input.click();
    await page.waitForTimeout(300 + Math.random() * 200);

    // Human typing simulation
    await this.typeHumanLike(page, text);

    await page.waitForTimeout(200 + Math.random() * 300);
    await page.keyboard.press('Enter');

    logger.info(`[PlatformAutomator] WhatsApp message sent: "${text}"`);
    return true;
  }

  /**
   * Generic sender fallback
   */
  private async sendGenericMessage(page: Page, text: string): Promise<boolean> {
    const selectors = PLATFORM_SELECTORS.generic.inputSelectors;
    let input = null;

    for (const sel of selectors) {
      try {
        input = await page.waitForSelector(sel, { timeout: 2000 });
        if (input) break;
      } catch {}
    }

    if (!input) return false;

    await input.click();
    await this.typeHumanLike(page, text);
    await page.keyboard.press('Enter');
    return true;
  }

  /**
   * Simulates human typing keystrokes with variable pauses and realistic cadence.
   */
  private async typeHumanLike(page: Page, text: string): Promise<void> {
    for (const char of text) {
      await page.keyboard.type(char, {
        delay: rateLimiter.getRandomTypingDelayMs(),
      });

      // Natural pause at punctuation marks
      if (['.', ',', '!', '?', ';'].includes(char)) {
        await page.waitForTimeout(180 + Math.random() * 220);
      }
    }
  }
}

export const platformAutomator = new PlatformAutomator();
