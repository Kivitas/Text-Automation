import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { AI_PROVIDERS, CHAT_LIMITS } from '../../../shared/types';
import type { AIProvider, ChatMessage, ChatRequest } from '../types';
import { AIProviderError, aiProviders } from '../ai/providers';
import { db } from '../db';
import { asyncHandler } from '../middleware/errorHandler';

const router = Router();

const chatLimiter = rateLimit({
  windowMs: 60_000,
  max: 12,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many chat requests. Try again in a minute.' },
  skip: () => process.env.NODE_ENV === 'test',
});

function validateChatRequest(body: unknown): ChatRequest | string {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return 'A chat request body is required.';
  const { provider, messages, customInstructions } = body as Record<string, unknown>;
  if (provider !== undefined && !AI_PROVIDERS.some((candidate) => candidate === provider)) {
    return 'Choose a supported AI provider.';
  }
  if (customInstructions !== undefined &&
      (typeof customInstructions !== 'string' || customInstructions.length > CHAT_LIMITS.instructionsCharacters)) {
    return `Chat instructions may contain up to ${CHAT_LIMITS.instructionsCharacters} characters.`;
  }
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > CHAT_LIMITS.messages) {
    return `Send between 1 and ${CHAT_LIMITS.messages} chat messages.`;
  }

  const validated: ChatMessage[] = [];
  let totalCharacters = 0;
  for (const message of messages) {
    if (!message || typeof message !== 'object' || Array.isArray(message)) return 'Each message must be an object.';
    const { role, content } = message as Record<string, unknown>;
    if (role !== 'user' && role !== 'assistant') return 'Chat messages must have a user or assistant role.';
    if (typeof content !== 'string' || !content.trim() || content.length > CHAT_LIMITS.messageCharacters) {
      return `Each chat message needs up to ${CHAT_LIMITS.messageCharacters} characters of text.`;
    }
    totalCharacters += content.length;
    validated.push({ role, content });
  }
  if (totalCharacters > CHAT_LIMITS.historyCharacters) {
    return `Chat history may contain up to ${CHAT_LIMITS.historyCharacters} characters.`;
  }
  if (validated.at(-1)?.role !== 'user') return 'The latest chat message must come from the user.';

  // Some providers require an initial user message when a client trims older history.
  const firstUser = validated.findIndex((message) => message.role === 'user');
  return {
    provider: provider as AIProvider | undefined,
    messages: validated.slice(firstUser),
    customInstructions,
  };
}

router.post('/', chatLimiter, asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const request = validateChatRequest(req.body);
  if (typeof request === 'string') {
    res.status(400).json({ success: false, error: request });
    return;
  }

  const settings = await db.getSettings();
  const provider = request.provider ?? settings.preferredProvider;
  if (!AI_PROVIDERS.some((candidate) => candidate === provider) || provider === 'heuristics_only') {
    res.status(422).json({ success: false, error: 'Choose an AI provider in Settings to chat.' });
    return;
  }

  const controller = new AbortController();
  const cancel = () => controller.abort();
  res.once('close', cancel);
  try {
    if (res.destroyed) return;
    const reply = await aiProviders.chat(provider, request.messages, settings, request.customInstructions, controller.signal);
    if (!controller.signal.aborted) res.json({ success: true, data: reply });
  } catch (error) {
    if (controller.signal.aborted) return;
    if (!(error instanceof AIProviderError)) throw error;
    res.status(error.status).json({ success: false, error: error.message });
  } finally {
    res.off('close', cancel);
  }
}));

export default router;
