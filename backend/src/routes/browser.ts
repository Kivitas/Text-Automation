import { Router, Request, Response } from 'express';
import type { Page } from 'playwright-core';
import { BROWSER_VIEWPORT, browserController } from '../browser/controller';
import { platformAutomator } from '../browser/automator';
import { automationQueue } from '../automation/queue';
import { rateLimiter } from '../automation/rateLimiter';
import { wsServer } from '../websocket/wsServer';
import { db } from '../db';
import { validateNavigateBody, validatePlatform } from '../middleware/validation';
import { asyncHandler } from '../middleware/errorHandler';

const router = Router();
const MAX_SNAPSHOT_BYTES = 2 * 1024 * 1024;
const MAX_CONTROL_TEXT = 4000;
const CONTROL_KEYS = new Set([
  'Enter', 'Backspace', 'Delete', 'Tab', 'Escape', 'ArrowUp', 'ArrowDown', 'ArrowLeft',
  'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown',
]);
let snapshot: { page: Page; frame: Promise<Buffer> } | undefined;

function boundedNumber(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

// JPEG fallback for clients that cannot receive a WebSocket screencast.
router.get('/snapshot', asyncHandler(async (_req: Request, res: Response) => {
  res.set('Cache-Control', 'no-store');
  const page = browserController.getActivePage();
  if (!page) {
    res.sendStatus(204);
    return;
  }

  if (snapshot?.page !== page) {
    const frame = page.screenshot({ type: 'jpeg', quality: 58, timeout: 2000 }).finally(() => {
      if (snapshot?.frame === frame) snapshot = undefined;
    });
    snapshot = { page, frame };
  }
  const frame = await snapshot.frame.catch(() => null);
  if (page !== browserController.getActivePage() || !frame?.length || frame.length > MAX_SNAPSHOT_BYTES) {
    res.sendStatus(503);
    return;
  }

  res.type('image/jpeg').end(frame);
}));

// Manual controls use the same Chromium page as the WebSocket transport.
router.post('/control', asyncHandler(async (req: Request, res: Response) => {
  res.set('Cache-Control', 'no-store');
  if (!browserController.getActivePage()) {
    res.status(409).json({ success: false, error: 'Open the browser before sending controls.' });
    return;
  }

  const { action, x, y, deltaX, deltaY, text, key, submit } = req.body || {};
  const validPoint = boundedNumber(x, 0, BROWSER_VIEWPORT.width) && boundedNumber(y, 0, BROWSER_VIEWPORT.height);
  if (action === 'mouse_click' && validPoint) {
    await browserController.clickAt(x, y);
  } else if (action === 'mouse_wheel' && validPoint && boundedNumber(deltaX, -2000, 2000) && boundedNumber(deltaY, -2000, 2000)) {
    await browserController.scroll(deltaX, deltaY, x, y);
  } else if (action === 'type_text' && typeof text === 'string' && text.length > 0 && text.length <= MAX_CONTROL_TEXT &&
    (submit === undefined || typeof submit === 'boolean')) {
    await browserController.typeInput(text, 0);
    if (submit) await browserController.pressKey('Enter');
  } else if (action === 'key_press' && CONTROL_KEYS.has(key)) {
    await browserController.pressKey(key);
  } else if (action === 'go_back') {
    await browserController.goBack();
  } else if (action === 'go_forward') {
    await browserController.goForward();
  } else if (action === 'reload') {
    await browserController.reload();
  } else {
    res.status(400).json({ success: false, error: 'Invalid browser control.' });
    return;
  }

  res.sendStatus(204);
}));

// GET /api/browser/status
router.get(
  '/status',
  asyncHandler(async (_req: Request, res: Response) => {
    const status = browserController.getStatus();
    res.json({
      success: true,
      data: {
        ...status,
        emergencyStop: rateLimiter.isEmergencyStopped(),
        queueCount: automationQueue.getItems().length,
      },
    });
  })
);

// POST /api/browser/launch
router.post(
  '/launch',
  asyncHandler(async (req: Request, res: Response) => {
    const { headless } = req.body || {};
    await browserController.launch(headless);
    const status = browserController.getStatus();
    wsServer.broadcast({
      type: 'browser_status',
      payload: status,
      timestamp: new Date().toISOString(),
    });
    res.json({ success: true, data: status });
  })
);

// POST /api/browser/navigate
router.post(
  '/navigate',
  validateNavigateBody,
  asyncHandler(async (req: Request, res: Response) => {
    const { platform, url } = req.body;
    if (platform === 'instagram') {
      await platformAutomator.openInstagram();
    } else if (platform === 'whatsapp') {
      await platformAutomator.openWhatsApp();
    } else if (url) {
      await browserController.navigate(url, 'custom');
    } else {
      res.status(400).json({ success: false, error: 'Provide platform ("instagram" | "whatsapp") or url' });
      return;
    }

    const status = browserController.getStatus();
    wsServer.broadcast({
      type: 'browser_status',
      payload: status,
      timestamp: new Date().toISOString(),
    });

    res.json({ success: true, data: status });
  })
);

// POST /api/browser/close
router.post(
  '/close',
  asyncHandler(async (_req: Request, res: Response) => {
    await browserController.close();
    const status = browserController.getStatus();
    wsServer.broadcast({
      type: 'browser_status',
      payload: status,
      timestamp: new Date().toISOString(),
    });
    res.json({ success: true, data: status });
  })
);

// POST /api/browser/emergency-stop
router.post(
  '/emergency-stop',
  asyncHandler(async (_req: Request, res: Response) => {
    rateLimiter.setEmergencyStop(true);
    db.updateSettings({ emergencyStop: true }).catch(() => {});
    const count = automationQueue.cancelAll();

    wsServer.broadcast({
      type: 'anti_ban_warning',
      payload: { message: `Emergency Stop triggered. ${count} queued messages halted.`, active: true },
      timestamp: new Date().toISOString(),
    });

    res.json({ success: true, message: `Emergency stop active. ${count} queued items cancelled.` });
  })
);

// POST /api/browser/resume
router.post(
  '/resume',
  asyncHandler(async (_req: Request, res: Response) => {
    rateLimiter.setEmergencyStop(false);
    automationQueue.resume();
    db.updateSettings({ emergencyStop: false }).catch(() => {});

    wsServer.broadcast({
      type: 'anti_ban_warning',
      payload: { message: 'Emergency stop released. System resumed.', active: false },
      timestamp: new Date().toISOString(),
    });

    res.json({ success: true, message: 'System resumed.' });
  })
);

// GET /api/browser/queue
router.get(
  '/queue',
  asyncHandler(async (_req: Request, res: Response) => {
    res.json({ success: true, data: automationQueue.getItems() });
  })
);

// DELETE /api/browser/queue/:id
router.delete(
  '/queue/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const cancelled = automationQueue.cancel(req.params.id as string);
    if (!cancelled) {
      res.status(404).json({ success: false, error: 'Queue item not found' });
      return;
    }
    res.json({ success: true, message: 'Queue item cancelled' });
  })
);

// GET /api/browser/scrape-latest
router.get(
  '/scrape-latest',
  validatePlatform,
  asyncHandler(async (req: Request, res: Response) => {
    const platform = (req.query.platform as string) || 'instagram';
    const text = await platformAutomator.scrapeLatestIncomingMessage(platform as any);
    res.json({ success: true, platform, text });
  })
);

// POST /api/browser/watch/start
router.post(
  '/watch/start',
  validatePlatform,
  asyncHandler(async (req: Request, res: Response) => {
    const { contactId, platform, intervalMs } = req.body;
    if (!contactId || typeof contactId !== 'string') {
      res.status(400).json({ success: false, error: 'contactId is required' });
      return;
    }
    platformAutomator.startIncomingWatcher(contactId, platform || 'instagram', intervalMs || 4000);
    res.json({
      success: true,
      message: `Started incoming watcher for contact ${contactId}`,
      isWatching: platformAutomator.isWatcherRunning(),
    });
  })
);

// POST /api/browser/watch/stop
router.post(
  '/watch/stop',
  asyncHandler(async (_req: Request, res: Response) => {
    platformAutomator.stopIncomingWatcher();
    res.json({
      success: true,
      message: 'Stopped incoming watcher',
      isWatching: platformAutomator.isWatcherRunning(),
    });
  })
);

// POST /api/browser/disconnect
router.post(
  '/disconnect',
  validatePlatform,
  asyncHandler(async (req: Request, res: Response) => {
    const { platform } = req.body || {};
    await browserController.disconnectPlatform((platform || 'instagram') as any);
    const status = browserController.getStatus();
    wsServer.broadcast({
      type: 'browser_status',
      payload: status,
      timestamp: new Date().toISOString(),
    });
    res.json({
      success: true,
      message: `Disconnected session for ${platform || 'instagram'}`,
      data: status,
    });
  })
);

export default router;
