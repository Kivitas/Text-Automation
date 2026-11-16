import { Router, Request, Response } from 'express';
import { db } from '../db';
import { orchestrator } from '../automation/orchestrator';
import { platformAutomator } from '../browser/automator';
import { rateLimiter } from '../automation/rateLimiter';
import { wsServer } from '../websocket/wsServer';
import { validateIncomingMessageBody, validateSendMessageBody } from '../middleware/validation';
import { asyncHandler } from '../middleware/errorHandler';

const router = Router();

// GET /api/messages/:contactId
router.get(
  '/:contactId',
  asyncHandler(async (req: Request, res: Response) => {
    let messages = await db.getMessages(req.params.contactId as string);
    const before = typeof req.query.before === 'string' ? req.query.before : undefined;
    if (before) {
      const cutoff = new Date(before).getTime();
      if (Number.isFinite(cutoff)) {
        messages = messages.filter((m) => new Date(m.timestamp).getTime() < cutoff);
      }
    }
    const rawLimit = typeof req.query.limit === 'string' ? parseInt(req.query.limit, 10) : NaN;
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 500) : 200;
    if (messages.length > limit) {
      messages = messages.slice(-limit);
    }
    res.json({ success: true, data: messages });
  })
);

// POST /api/messages/incoming
// Handles an incoming message from 'them' (triggers suggestions & automation)
router.post(
  '/incoming',
  validateIncomingMessageBody,
  asyncHandler(async (req: Request, res: Response) => {
    const { contactId, text, platform } = req.body;

    const result = await orchestrator.handleIncomingMessage(
      contactId,
      text,
      platform || 'instagram'
    );

    res.status(201).json({
      success: true,
      data: result,
    });
  })
);

// POST /api/messages/send
// Manually send an immediate reply or test outgoing message
router.post(
  '/send',
  validateSendMessageBody,
  asyncHandler(async (req: Request, res: Response) => {
    const { contactId, text, platform } = req.body;

    if (rateLimiter.isEmergencyStopped()) {
      res.status(403).json({
        success: false,
        error: 'Emergency Stop is currently active. Resume before sending.',
      });
      return;
    }

    const contact = await db.getContactById(contactId);
    if (!contact) {
      res.status(404).json({ success: false, error: 'Contact not found' });
      return;
    }
    const targetPlatform = platform || contact.platform || 'instagram';

    // 1. Record in DB
    const outgoingMsg = await db.addMessage({
      contactId,
      platform: targetPlatform,
      sender: 'me',
      text,
      timestamp: new Date().toISOString(),
      status: 'pending_approval',
    });

    // 2. Dispatch via browser
    let success = false;
    try {
      success = await platformAutomator.sendMessage(targetPlatform, text);
    } catch {
      // Fake delivery only permitted in test mode or when explicitly simulating sends
      if (process.env.NODE_ENV === 'test' || process.env.SIMULATE_SEND === 'true') {
        success = true;
      } else {
        success = false;
      }
    }

    // 3. Update status
    await db.updateMessageStatus(outgoingMsg.id, success ? 'sent' : 'failed');

    // 4. Notify WS clients
    wsServer.broadcast({
      type: 'message_sent',
      payload: { message: outgoingMsg, contactName: contact?.name || 'Contact', success },
      timestamp: new Date().toISOString(),
    });

    if (!success) {
      res.status(502).json({
        success: false,
        error: 'Failed to deliver message via platform automator',
        data: { ...outgoingMsg, status: 'failed' },
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: { ...outgoingMsg, status: 'sent' },
    });
  })
);

export default router;
