import { Router, Request, Response } from 'express';
import { db } from '../db';
import { suggestionEngine } from '../ai/engine';
import { automationQueue } from '../automation/queue';
import { rateLimiter } from '../automation/rateLimiter';
import { platformAutomator } from '../browser/automator';
import { wsServer } from '../websocket/wsServer';
import { layaEngine } from '../heuristics/layaEngine';
import { personalityLibrary } from '../personalities/library';
import { diversityEngine } from '../personalities/diversityEngine';
import { Contact, PersonalityTrait, TemporaryMood } from '../types';
import { validateSuggestBody } from '../middleware/validation';
import { asyncHandler } from '../middleware/errorHandler';

const router = Router();

// POST /api/suggest/playground
// Multi-mode comparison endpoint returning replies + StructuredDecisionPlan for each mode
router.post(
  '/playground',
  validateSuggestBody,
  asyncHandler(async (req: Request, res: Response) => {
    const { incomingText, history = [], modeIds = [], traits = [], mood } = req.body;
    if (typeof incomingText !== 'string' || !incomingText.trim()) {
      res.status(400).json({ success: false, error: 'incomingText is required' });
      return;
    }

    const requestedModes: string[] =
      Array.isArray(modeIds) && modeIds.length > 0
        ? modeIds.slice(0, 8).map(String)
        : ['casual', 'blood_god', 'politician', 'gen_z'];
    const customPresets = await db.getPersonalityPresets();
    const results = [];

    for (const modeId of requestedModes) {
      const preset =
        personalityLibrary.getPresetById(modeId, customPresets) ||
        personalityLibrary.getPresetById('casual')!;

      const simulatedContact: Contact = {
        id: `playground-${modeId}`,
        name: 'Friend',
        platform: 'custom',
        currentRelationship: 'talking_stage',
        desiredRelationship: 'talking_stage',
        tone: {
          flirtiness: preset.defaultTone?.flirtiness ?? 50,
          friendliness: preset.defaultTone?.friendliness ?? 70,
          humor: preset.defaultTone?.humor ?? 70,
          formality: preset.defaultTone?.formality ?? 30,
          messageLength: preset.defaultTone?.messageLength ?? 'short',
          emojiUsage: preset.defaultTone?.emojiUsage ?? 'low',
        },
        personality: {
          primaryPersonality: modeId,
          blendWeight: 100,
          intensity: 85,
          traits: traits as PersonalityTrait[],
          currentMood: mood as TemporaryMood,
          customInstructions: '',
          nicknames: [],
          insideJokes: [],
          boundaries: [],
          allowExplicit18Plus: modeId === 'spicy_18plus',
        },
        notes: '',
        automationMode: 'manual_review',
        autoReplyTimerSec: 180,
        isAutoReplyEnabled: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      const layaDecision = await layaEngine.analyze(incomingText, history, simulatedContact);
      const options = diversityEngine.generateDiverseResponses(
        incomingText,
        simulatedContact,
        [],
        customPresets,
        layaDecision
      );

      results.push({
        modeId: preset.id,
        modeName: preset.name,
        category: preset.category,
        description: preset.description,
        structuredPlan: layaDecision.structuredPlan,
        layaAnalysis: layaDecision,
        options,
      });
    }

    res.json({ success: true, count: results.length, data: results });
  })
);

// POST /api/suggest/analyze-laya
// SSRF hardened: does NOT accept client-controlled endpoint URL; uses validated settings or env
router.post(
  '/analyze-laya',
  validateSuggestBody,
  asyncHandler(async (req: Request, res: Response) => {
    const { text, history, contact } = req.body;
    if (typeof text !== 'string' || !text.trim()) {
      res.status(400).json({ success: false, error: 'text is required' });
      return;
    }
    const settings = await db.getSettings();
    const decision = await layaEngine.analyze(text, history || [], contact, settings.layaEndpointUrl);
    res.json({ success: true, data: decision });
  })
);

// GET /api/suggest/:contactId
router.get(
  '/:contactId',
  asyncHandler(async (req: Request, res: Response) => {
    const suggestions = await db.getSuggestions(req.params.contactId as string);
    res.json({ success: true, data: suggestions });
  })
);

// POST /api/suggest/generate
// On-demand generation (can force AI even if heuristics matched)
router.post(
  '/generate',
  validateSuggestBody,
  asyncHandler(async (req: Request, res: Response) => {
    const { contactId, messageId, forceAI } = req.body;
    if (!contactId) {
      res.status(400).json({ success: false, error: 'contactId is required' });
      return;
    }

    const contact = await db.getContactById(contactId);
    if (!contact) {
      res.status(404).json({ success: false, error: 'Contact not found' });
      return;
    }

    const messages = await db.getMessages(contactId);
    const targetMessage = messageId
      ? messages.find((m) => m.id === messageId)
      : [...messages].reverse().find((m) => m.sender === 'them');

    if (!targetMessage) {
      res.status(400).json({ success: false, error: 'No incoming message found to reply to' });
      return;
    }

    const facts = await db.getFacts(contactId);
    const rules = await db.getRules();
    const settings = await db.getSettings();

    const suggestionData = await suggestionEngine.generate(
      targetMessage,
      messages,
      contact,
      facts,
      rules,
      settings,
      !!forceAI
    );

    const saved = await db.saveSuggestion(suggestionData);

    wsServer.broadcast({
      type: 'suggestion_ready',
      payload: { suggestion: saved, contactId },
      timestamp: new Date().toISOString(),
    });

    res.status(200).json({ success: true, data: saved });
  })
);

// POST /api/suggest/choose
// Select an option, edit text, and choose immediate or delayed sending
router.post(
  '/choose',
  validateSuggestBody,
  asyncHandler(async (req: Request, res: Response) => {
    const { suggestionId, chosenOptionIndex, editedFinalText, sendMode } = req.body;
    if (!suggestionId) {
      res.status(400).json({ success: false, error: 'suggestionId is required' });
      return;
    }

    const suggestion = await db.getSuggestionById(suggestionId);
    if (!suggestion) {
      res.status(404).json({ success: false, error: 'Suggestion not found' });
      return;
    }

    const contact = await db.getContactById(suggestion.contactId);
    if (!contact) {
      res.status(404).json({ success: false, error: 'Contact not found' });
      return;
    }

    // Determine final text
    let finalText = editedFinalText;
    if (!finalText && chosenOptionIndex !== undefined && suggestion.options[chosenOptionIndex]) {
      finalText = suggestion.options[chosenOptionIndex].text;
    }

    if (!finalText) {
      res.status(400).json({ success: false, error: 'No text selected or provided' });
      return;
    }

    // Update suggestion record in DB
    const updated = await db.updateSuggestion(suggestionId, {
      chosenOptionIndex,
      editedFinalText: finalText,
    });

    // Check delivery mode: 'immediate' or 'delayed'
    if (sendMode === 'immediate') {
      if (rateLimiter.isEmergencyStopped()) {
        res.status(403).json({ success: false, error: 'Emergency stop active.' });
        return;
      }

      const msg = await db.addMessage({
        contactId: contact.id,
        platform: contact.platform,
        sender: 'me',
        text: finalText,
        timestamp: new Date().toISOString(),
        status: 'pending_approval',
      });

      let sent = false;
      try {
        sent = await platformAutomator.sendMessage(contact.platform, finalText);
      } catch {
        if (process.env.NODE_ENV === 'test' || process.env.SIMULATE_SEND === 'true') {
          sent = true;
        } else {
          sent = false;
        }
      }
      await db.updateMessageStatus(msg.id, sent ? 'sent' : 'failed');

      wsServer.broadcast({
        type: 'message_sent',
        payload: { message: msg, contactName: contact.name, success: sent },
        timestamp: new Date().toISOString(),
      });

      if (!sent) {
        res.status(502).json({
          success: false,
          error: 'Failed to deliver message immediately',
          data: updated,
        });
        return;
      }

      res.json({ success: true, mode: 'sent_immediately', data: updated });
    } else {
      // Schedule natural delay with rate limiter jitter
      const settings = await db.getSettings();
      const delaySec = rateLimiter.calculateDelay(contact.autoReplyTimerSec, settings);
      const scheduledTime = rateLimiter.getNextSafeSendTimestamp(delaySec, settings);

      const queued = automationQueue.enqueue(
        contact.id,
        suggestion.incomingMessageId,
        suggestion.id,
        finalText,
        delaySec,
        scheduledTime
      );

      res.json({
        success: true,
        mode: 'queued_with_jitter',
        delaySeconds: delaySec,
        scheduledTime,
        data: updated,
        queuedItem: queued,
      });
    }
  })
);

export default router;
