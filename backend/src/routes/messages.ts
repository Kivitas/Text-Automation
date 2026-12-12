import { Router, Request, Response } from 'express';
import { db } from '../db';
import { orchestrator } from '../automation/orchestrator';
import { deliverMessage } from '../automation/delivery';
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
    const { contactId, text, platform, deliveryId } = req.body;
    const contact = await db.getContactById(contactId);
    if (!contact) {
      res.status(404).json({ success: false, error: 'Contact not found' });
      return;
    }
    if (platform && platform !== contact.platform) {
      res.status(400).json({ success: false, error: 'Platform does not match the contact.' });
      return;
    }

    const result = await deliverMessage(contact, text, { id: deliveryId?.toLowerCase() });
    res.status(result.status).json({
      success: result.status === 200,
      data: result.message,
      error: result.error,
    });
  })
);

export default router;
