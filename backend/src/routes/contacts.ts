import { Router, Request, Response } from 'express';
import { db } from '../db';
import { automationQueue } from '../automation/queue';
import { validateContactBody } from '../middleware/validation';
import { asyncHandler } from '../middleware/errorHandler';

const router = Router();

// GET /api/contacts
router.get(
  '/',
  asyncHandler(async (_req: Request, res: Response) => {
    const contacts = await db.getContacts();
    res.json({ success: true, data: contacts });
  })
);

// GET /api/contacts/:id
router.get(
  '/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const contactId = req.params.id as string;
    const contact = await db.getContactById(contactId);
    if (!contact) {
      res.status(404).json({ success: false, error: 'Contact not found' });
      return;
    }
    const facts = await db.getFacts(contact.id);
    res.json({ success: true, data: { ...contact, facts } });
  })
);

// POST /api/contacts
router.post(
  '/',
  validateContactBody,
  asyncHandler(async (req: Request, res: Response) => {
    const {
      name,
      handle,
      avatarUrl,
      platform,
      currentRelationship,
      desiredRelationship,
      tone,
      notes,
      automationMode,
      autoReplyTimerSec,
      isAutoReplyEnabled,
    } = req.body;

    if (!name) {
      res.status(400).json({ success: false, error: 'Name is required' });
      return;
    }

    const defaultTone = {
      flirtiness: 65,
      friendliness: 80,
      humor: 75,
      formality: 20,
      messageLength: 'short' as const,
      emojiUsage: 'moderate' as const,
    };

    const newContact = await db.createContact({
      name,
      handle: handle || '',
      avatarUrl: avatarUrl || '',
      platform: platform || 'instagram',
      currentRelationship: currentRelationship || 'talking_stage',
      desiredRelationship: desiredRelationship || 'dating',
      tone: tone || defaultTone,
      notes: notes || '',
      automationMode: automationMode || 'manual_review',
      autoReplyTimerSec: autoReplyTimerSec || 240,
      isAutoReplyEnabled: isAutoReplyEnabled ?? false,
    });

    res.status(201).json({ success: true, data: newContact });
  })
);

// PUT /api/contacts/:id
router.put(
  '/:id',
  validateContactBody,
  asyncHandler(async (req: Request, res: Response) => {
    const updated = await db.updateContact(req.params.id as string, req.body);
    if (!updated) {
      res.status(404).json({ success: false, error: 'Contact not found' });
      return;
    }
    res.json({ success: true, data: updated });
  })
);

// DELETE /api/contacts/:id
router.delete(
  '/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const contactId = req.params.id as string;
    const deleted = await db.deleteContact(contactId);
    if (!deleted) {
      res.status(404).json({ success: false, error: 'Contact not found' });
      return;
    }
    automationQueue.cancelContact(contactId);
    res.json({ success: true, message: 'Contact deleted successfully' });
  })
);

// --- Facts sub-routes: /api/contacts/:id/facts ---

// GET /api/contacts/:id/facts
router.get(
  '/:id/facts',
  asyncHandler(async (req: Request, res: Response) => {
    const contactId = req.params.id as string;
    const facts = await db.getFacts(contactId);
    res.json({ success: true, data: facts });
  })
);

// POST /api/contacts/:id/facts
router.post(
  '/:id/facts',
  asyncHandler(async (req: Request, res: Response) => {
    const contactId = req.params.id as string;
    const { category, fact } = req.body;
    if (!fact || typeof fact !== 'string' || !fact.trim()) {
      res.status(400).json({ success: false, error: 'Fact text is required' });
      return;
    }

    const createdFact = await db.addFact({
      contactId,
      category: category || 'preference',
      fact: fact.trim(),
    });
    res.status(201).json({ success: true, data: createdFact });
  })
);

// DELETE /api/contacts/:id/facts/:factId
router.delete(
  '/:id/facts/:factId',
  asyncHandler(async (req: Request, res: Response) => {
    const contactId = req.params.id as string;
    const factId = req.params.factId as string;
    const facts = await db.getFacts(contactId);
    if (!facts.some((f) => f.id === factId)) {
      res.status(404).json({ success: false, error: 'Fact not found for this contact' });
      return;
    }
    const deleted = await db.deleteFact(factId);
    if (!deleted) {
      res.status(404).json({ success: false, error: 'Fact not found' });
      return;
    }
    res.json({ success: true, message: 'Fact deleted successfully' });
  })
);

// DELETE /api/contacts/:id/facts (with factId query or body)
router.delete(
  '/:id/facts',
  asyncHandler(async (req: Request, res: Response) => {
    const contactId = req.params.id as string;
    const factId = (req.query.factId || req.body?.factId) as string;
    if (!factId) {
      res.status(400).json({ success: false, error: 'factId is required' });
      return;
    }
    const facts = await db.getFacts(contactId);
    if (!facts.some((f) => f.id === factId)) {
      res.status(404).json({ success: false, error: 'Fact not found for this contact' });
      return;
    }
    const deleted = await db.deleteFact(factId);
    if (!deleted) {
      res.status(404).json({ success: false, error: 'Fact not found' });
      return;
    }
    res.json({ success: true, message: 'Fact deleted successfully' });
  })
);

export default router;
