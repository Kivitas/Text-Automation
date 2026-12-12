import path from 'path';
import fs from 'fs';
import { chromium, BrowserContext, Page, CDPSession } from 'playwright-core';
import { BrowserStatus, Platform } from '../types';
import { logger } from '../utils/logger';

type ScreencastFrameCallback = (frameBase64: string) => void;
export const BROWSER_VIEWPORT = { width: 1280, height: 800 };

export class PersistentBrowserController {
  private context: BrowserContext | null = null;
  private activePage: Page | null = null;
  private cdpSession: CDPSession | null = null;
  private isRunning = false;
  private activePlatform: Platform | null = null;
  private screencastListeners: Set<ScreencastFrameCallback> = new Set();
  private lastError: string | null = null;

  /**
   * Resolves the Chromium binary path, specifically supporting Oracle Cloud ARM64.
   */
  private resolveExecutablePath(): string | undefined {
    if (process.env.CHROME_BIN && fs.existsSync(process.env.CHROME_BIN)) {
      return process.env.CHROME_BIN;
    }

    // Common ARM64 Linux paths
    const linuxArmPaths = [
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/snap/bin/chromium',
    ];
    for (const p of linuxArmPaths) {
      if (fs.existsSync(p)) {
        return p;
      }
    }

    // Windows standard locations for dev
    if (process.platform === 'win32') {
      const winPaths = [
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
      ];
      for (const p of winPaths) {
        if (fs.existsSync(p)) {
          return p;
        }
      }
    }

    // Let Playwright attempt its default or throw friendly error
    return undefined;
  }

  /**
   * Starts or attaches to persistent Chromium browser instance.
   */
  public async launch(headless?: boolean): Promise<BrowserContext> {
    if (this.context && this.isRunning) {
      return this.context;
    }

    const profileDir = path.resolve(
      process.cwd(),
      process.env.BROWSER_PROFILE_DIR || './browser-profile'
    );
    if (!fs.existsSync(profileDir)) {
      fs.mkdirSync(profileDir, { recursive: true });
    }

    const executablePath = this.resolveExecutablePath();
    const isHeadless =
      headless !== undefined
        ? headless
        : process.env.HEADLESS !== 'false';

    logger.info('[BrowserController] Launching Chromium persistent context...', {
      profileDir,
      executable: executablePath || 'Playwright default',
      headless: isHeadless,
    });

    // Chromium sandbox is ON by default. Disable explicitly (CHROMIUM_NO_SANDBOX=true) only in
    // containers where the sandbox cannot start (e.g. no user namespaces under cap_drop ALL).
    const noSandbox = process.env.CHROMIUM_NO_SANDBOX === 'true';
    if (noSandbox) {
      logger.warn('[BrowserController] Chromium sandbox DISABLED via CHROMIUM_NO_SANDBOX=true.');
    }

    try {
      this.context = await chromium.launchPersistentContext(profileDir, {
        headless: isHeadless,
        executablePath,
        args: [
          ...(noSandbox ? ['--no-sandbox', '--disable-setuid-sandbox'] : []),
          '--disable-dev-shm-usage',
          '--disable-blink-features=AutomationControlled',
          '--window-size=1280,800',
        ],
        viewport: BROWSER_VIEWPORT,
        userAgent: process.env.BROWSER_USER_AGENT || undefined,
      });

      this.context.on('close', () => {
        logger.info('[BrowserController] Browser context closed.');
        this.isRunning = false;
        this.activePage = null;
        this.cdpSession = null;
      });

      const pages = this.context.pages();
      this.activePage = pages.length > 0 ? pages[0] : await this.context.newPage();
      this.isRunning = true;
      this.lastError = null;

      this.activePage.on('crash', () => {
        logger.error('[BrowserController] Active page crashed. Closing context for clean recovery.');
        this.lastError = 'Browser page crashed';
        void this.close().then(() => this.launch(isHeadless)).catch((err) => {
          logger.error('[BrowserController] Recovery relaunch failed:', { error: err });
        });
      });

      // Initialize CDP Screencast
      await this.initScreencast(this.activePage);

      return this.context;
    } catch (err: any) {
      this.lastError = err.message || 'Unknown browser launch failure';
      logger.error('[BrowserController] Failed to launch Chromium:', { error: err });
      throw err;
    }
  }

  /**
   * Sets up Chrome DevTools Protocol (CDP) live screencast frames.
   */
  private async initScreencast(page: Page): Promise<void> {
    try {
      this.cdpSession = await page.context().newCDPSession(page);

      this.cdpSession.on('Page.screencastFrame', async (params: { data: string; sessionId: number }) => {
        try {
          // Acknowledge the frame to request next
          await this.cdpSession?.send('Page.screencastFrameAck', { sessionId: params.sessionId });
        } catch {
          // Ignore ack errors during teardown
        }

        if (this.screencastListeners.size === 0) return;

        // Broadcast frame to registered WS listeners
        for (const listener of this.screencastListeners) {
          try {
            listener(params.data);
          } catch (e) {
            logger.error('[BrowserController] Listener error:', { error: e });
          }
        }
      });

      await this.cdpSession.send('Page.startScreencast', {
        format: 'jpeg',
        quality: 72,
        maxWidth: 1280,
        maxHeight: 800,
        everyNthFrame: 2,
      });

      logger.info('[BrowserController] Live screencast started successfully.');
    } catch (err) {
      logger.warn('[BrowserController] CDP Screencast initialization notice:', { error: (err as Error).message });
    }
  }

  /**
   * Registers a client listener for live JPEG frames.
   */
  public addScreencastListener(listener: ScreencastFrameCallback): () => void {
    this.screencastListeners.add(listener);
    return () => {
      this.screencastListeners.delete(listener);
    };
  }

  /**
   * Navigates the active page to a platform or URL.
   */
  public async navigate(url: string, platform?: Platform): Promise<void> {
    if (!this.isRunning || !this.activePage) {
      await this.launch();
    }
    if (platform) this.activePlatform = platform;
    if (this.activePage) {
      await this.activePage.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    }
  }

  public getActivePage(): Page | null {
    return this.activePage;
  }

  /**
   * Remote interaction: Click at (x, y) coordinates on the 1280x800 viewport.
   */
  public async clickAt(x: number, y: number): Promise<void> {
    if (!this.activePage) return;
    await this.activePage.mouse.click(x, y);
  }

  /**
   * Remote interaction: Type text into the currently focused element in the remote browser.
   */
  public async typeInput(text: string, delay = 65): Promise<void> {
    if (!this.activePage) return;
    await this.activePage.keyboard.type(text, { delay });
  }

  /**
   * Remote interaction: Press a special key (Enter, Backspace, Tab, Escape, etc.).
   */
  public async pressKey(key: string): Promise<void> {
    if (!this.activePage) return;
    await this.activePage.keyboard.press(key);
  }

  /**
   * Remote interaction: Scroll mouse wheel on viewport.
   */
  public async scroll(deltaX: number, deltaY: number, x?: number, y?: number): Promise<void> {
    if (!this.activePage) return;
    if (typeof x === 'number' && typeof y === 'number' && Number.isFinite(x) && Number.isFinite(y)) {
      await this.activePage.mouse.move(x, y);
    }
    await this.activePage.mouse.wheel(deltaX, deltaY);
  }

  /**
   * Browser navigation history controls: Back, Forward, Reload.
   */
  public async goBack(): Promise<void> {
    if (!this.activePage) return;
    await this.activePage.goBack({ waitUntil: 'domcontentloaded' }).catch(() => {});
  }

  public async goForward(): Promise<void> {
    if (!this.activePage) return;
    await this.activePage.goForward({ waitUntil: 'domcontentloaded' }).catch(() => {});
  }

  public async reload(): Promise<void> {
    if (!this.activePage) return;
    await this.activePage.reload({ waitUntil: 'domcontentloaded' }).catch(() => {});
  }

  /**
   * Disconnect / Remove a social platform's cookies from the persistent context.
   * Matches cookie domains precisely (domain === d, domain === '.' + d, or domain.endsWith('.' + d)).
   * Safely restores original cookies if adding filtered cookies fails.
   */
  public async disconnectPlatform(platform: Platform): Promise<void> {
    if (!this.context) return;
    const domainMap: Record<Platform, string> = {
      instagram: 'instagram.com',
      whatsapp: 'whatsapp.com',
      telegram: 'telegram.org',
      discord: 'discord.com',
      custom: '',
    };
    const targetDomain = domainMap[platform];
    if (targetDomain) {
      const originalCookies = await this.context.cookies();
      const filtered = originalCookies.filter((c) => {
        const domain = c.domain;
        const matches =
          domain === targetDomain ||
          domain === '.' + targetDomain ||
          domain.endsWith('.' + targetDomain);
        return !matches;
      });

      await this.context.clearCookies();
      if (filtered.length > 0) {
        try {
          await this.context.addCookies(filtered);
        } catch (addErr) {
          logger.error('[BrowserController] Failed to re-add filtered cookies, restoring original cookies:', { error: addErr });
          try {
            await this.context.addCookies(originalCookies);
          } catch (restoreErr) {
            logger.error('[BrowserController] Critical failure restoring original cookies:', { error: restoreErr });
          }
          throw addErr;
        }
      }
    } else {
      await this.context.clearCookies();
    }
    if (this.activePage && this.activePlatform === platform) {
      await this.activePage.goto('about:blank');
      this.activePlatform = null;
    }
  }

  public getStatus(): BrowserStatus {
    return {
      isRunning: this.isRunning,
      activePlatform: this.activePlatform,
      currentUrl: this.activePage ? this.activePage.url() : null,
      isLoggedIn: this.isRunning && !!this.activePage && !this.activePage.url().includes('login'),
      screencastActive: this.isRunning && !!this.cdpSession,
      connectedClients: this.screencastListeners.size,
      lastError: this.lastError,
    };
  }

  /**
   * Shuts down the browser context.
   */
  public async close(): Promise<void> {
    if (this.cdpSession) {
      try {
        await this.cdpSession.send('Page.stopScreencast');
        await this.cdpSession.detach();
      } catch {
        // Ignore
      }
      this.cdpSession = null;
    }

    if (this.context) {
      await this.context.close();
      this.context = null;
    }
    this.activePage = null;
    this.isRunning = false;
    logger.info('[BrowserController] Browser closed.');
  }
}

export const browserController = new PersistentBrowserController();
