import { Router, Request, Response } from 'express';
import { browserController } from '../browser/controller';
import { platformAutomator } from '../browser/automator';
import { automationQueue } from '../automation/queue';
import { rateLimiter } from '../automation/rateLimiter';
import { wsServer } from '../websocket/wsServer';
import { db } from '../db';
import { validateNavigateBody, validatePlatform } from '../middleware/validation';
import { asyncHandler } from '../middleware/errorHandler';

const router = Router();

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
    const count = automationQueue.cancelAll();
    db.updateSettings({ emergencyStop: true }).catch(() => {});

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
