import crypto from 'crypto';
import { EventEmitter } from 'events';
import type { ElementHandle, Page } from 'playwright-core';
import { browserController } from './controller';
import { Contact, Platform } from '../types';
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
   * Verify a recipient from the active conversation header. Inbox rows, page titles,
   * and partial name matches cannot identify an open thread.
   */
  private async verifyOpenConversation(
    page: Page,
    platform: Platform,
    { handle, name }: Pick<Contact, 'handle' | 'name'>
  ): Promise<boolean> {
    const url = new URL(page.url());
    if (url.protocol !== 'https:') return false;
    switch (platform) {
      case 'instagram':
        if (!['www.instagram.com', 'instagram.com'].includes(url.hostname) ||
            !url.pathname.startsWith('/direct/t/')) return false;
        break;
      case 'whatsapp':
        if (url.hostname !== 'web.whatsapp.com') return false;
        break;
      default:
        if (browserController.getStatus().activePlatform !== platform) return false;
    }

    const selectors = platform === 'instagram'
      ? ['[role="main"] header', '[role="main"] [data-testid="conversation-header"]']
      : platform === 'whatsapp'
        ? ['#main header', '#main [data-testid="conversation-header"]']
        : ['main header', 'main [data-testid="conversation-header"]', '.chat-header'];
    // WhatsApp commonly shows the saved display name in the open chat header.
    const expected = (platform === 'whatsapp' ? name || handle : handle || name)?.trim();
    if (!expected) return false;
    return page.evaluate(({ selectors, expected, platform }) => {
      const normalize = (value: string) => value.trim().replace(/^@/, '').toLowerCase();
      const target = normalize(expected);
      if (!target) return false;
      const headers = document.querySelectorAll(selectors.join(','));
      for (const header of Array.from(headers)) {
        if (header.closest('#side, #pane-side, nav, aside, [role="navigation"]')) continue;
        const candidates = [header, ...Array.from(header.querySelectorAll(
          'a, span, h1, h2, [role="heading"], [data-testid="chat-title"], [title], [aria-label]'
        ))];
        for (const candidate of candidates) {
          if ([candidate.textContent, candidate.getAttribute('title'), candidate.getAttribute('aria-label')]
            .some((value) => value && normalize(value) === target)) return true;
          if (platform === 'instagram' &&
              normalize(candidate.getAttribute('href')?.replace(/^\/|\/$/g, '') ?? '') === target) return true;
        }
      }
      return false;
    }, { selectors, expected, platform });
  }

  /**
   * Both automated and manually approved sends use the same recipient and composer checks.
   */
  async sendMessage(
    platform: Platform,
    text: string,
    recipient: Pick<Contact, 'handle' | 'name'>,
    signal?: AbortSignal
  ): Promise<'sent' | 'failed' | 'delivery_uncertain'> {
    return globalAutomatorSendMutex.runExclusive(async () => {
      const page = browserController.getActivePage();
      if (!page) return 'failed';

      const stopped = () => Boolean(signal?.aborted) || rateLimiter.isEmergencyStopped();
      const checkThread = async (): Promise<boolean> => {
        if (stopped() || browserController.getActivePage() !== page) return false;
        const matches = await this.verifyOpenConversation(page, platform, recipient);
        if (!matches) {
          this.emit('thread_mismatch', {
            platform,
            expectedContact: recipient.handle || recipient.name,
            timestamp: new Date().toISOString(),
          });
        }
        return matches;
      };

      let input: ElementHandle | null = null;
      let typedText = '';
      let submitted = false;
      try {
        if (!(await checkThread())) return 'failed';
        input = await this.findComposer(page, platform, stopped);
        if (!input || !(await checkThread()) || stopped()) return 'failed';
        if ((await this.readComposer(input)).trim() || stopped()) return 'failed';

        // Fill the verified composer in one action so embedded newlines are never
        // sent as Enter keypresses and remote focus changes cannot redirect typing.
        typedText = text;
        await input.fill(text, { timeout: 3000 });

        if ((await this.readComposer(input)).trim() !== text.replace(/\r\n/g, '\n').trim()) return 'failed';
        if (!(await checkThread()) || stopped()) return 'failed';
        submitted = true;
        await input.press('Enter', { timeout: 3000 });
        this.lastOutgoingTimestamp = Date.now();
        return 'sent';
      } catch (err) {
        logger.error('[PlatformAutomator] Could not complete browser send.', { platform, error: err });
        this.emit('selectors_broken', {
          platform,
          error: err instanceof Error ? err.message : String(err),
          timestamp: new Date().toISOString(),
        });
        // A transport error after pressing Enter is ambiguous.
        return submitted ? 'delivery_uncertain' : 'failed';
      } finally {
        if (!submitted && input && typedText) {
          // Clear only our own still-attached draft and leave any user-edited draft alone.
          await input.evaluate((element, typed) => {
            if (!element.isConnected) return;
            if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
              if (element.value.trim() !== typed.trim()) return;
              element.value = '';
            } else {
              if (!(element instanceof HTMLElement) || element.innerText.trim() !== typed.trim()) return;
              element.textContent = '';
            }
            element.dispatchEvent(new Event('input', { bubbles: true }));
          }, typedText.replace(/\r\n/g, '\n')).catch(() => {});
        }
      }
    });
  }

  private readComposer(input: ElementHandle): Promise<string> {
    return input.evaluate((element) => {
      if (!element.isConnected) throw new Error('The message composer was removed.');
      return element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement
        ? element.value
        : element instanceof HTMLElement ? element.innerText : '';
    });
  }

  private async findComposer(
    page: Page,
    platform: Platform,
    stopped: () => boolean
  ): Promise<ElementHandle | null> {
    const config = PLATFORM_SELECTORS[platform === 'instagram' || platform === 'whatsapp' ? platform : 'generic'];
    for (const selector of config.inputSelectors) {
      if (stopped()) return null;
      const scopedSelector = config.chatContainerSelectors.map((container) => `${container} ${selector}`).join(', ');
      const input = await page.waitForSelector(scopedSelector, { timeout: 2000 }).catch(() => null);
      if (input) return input;
    }
    this.emit('selectors_broken', {
      platform,
      type: 'input_not_found',
      timestamp: new Date().toISOString(),
    });
    return null;
  }
}

export const platformAutomator = new PlatformAutomator();
