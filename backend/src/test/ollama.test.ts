import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { AIProviderError, aiProviders, isAIProviderConfigured } from '../ai/providers';
import type { AISettings, Contact, Message } from '../types';

const settings: AISettings = {
  preferredProvider: 'ollama',
  geminiApiKey: 'test-fixture',
  filterExplicit: true,
  quietHoursStart: '23:30',
  quietHoursEnd: '08:30',
  minDelaySeconds: 120,
  maxDelaySeconds: 420,
};

test('Ollama supplies drafts and falls back to built-in suggestions without calling cloud providers', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'vibe-ollama-test-'));
  const previousEnv = { ...process.env };
  t.after(async () => {
    process.env = previousEnv;
    await rm(dir, { recursive: true, force: true });
  });
  process.env.VIBE_DATA_DIR = dir;
  process.env.SUPABASE_URL = '';
  process.env.LAYA_SERVICE_URL = '';
  process.env.OLLAMA_MODEL = 'qwen3.5:4b';

  const options = ['I picked the trail by the river.', 'I always pack a snack.', 'Which hike would you do again?']
    .map((text) => ({
      text,
      toneLabel: 'Conversational',
      whyItWorks: 'Gives them an opening to share.',
      antiDryTactics: ['Share a detail'],
    }));

  let payload: unknown;
  let fail = false;
  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk);
    payload = JSON.parse(Buffer.concat(chunks).toString());
    response.writeHead(fail ? 503 : 200, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({
      message: { content: JSON.stringify({ options }) },
    }));
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  t.after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  const address = server.address();
  assert(address && typeof address === 'object');
  const origin = `http://127.0.0.1:${address.port}`;
  process.env.OLLAMA_BASE_URL = origin;
  const realFetch = globalThis.fetch;
  const requestedUrls: string[] = [];
  t.mock.method(globalThis, 'fetch', (url: string, init?: RequestInit) => {
    requestedUrls.push(url);
    assert.equal(url, origin + '/api/chat');
    return realFetch(url, init);
  });

  const { suggestionEngine } = await import('../ai/engine');
  const contact: Contact = {
    id: 'contact-1',
    name: 'Example Contact',
    platform: 'custom',
    currentRelationship: 'talking_stage',
    desiredRelationship: 'talking_stage',
    notes: '',
    automationMode: 'manual_review',
    autoReplyTimerSec: 180,
    isAutoReplyEnabled: false,
    tone: {
      friendliness: 70,
      formality: 20,
      humor: 50,
      flirtiness: 0,
      messageLength: 'short',
      emojiUsage: 'low',
    },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const message: Message = {
    id: 'incoming-1',
    contactId: contact.id,
    platform: contact.platform,
    sender: 'them',
    text: 'I hiked along the river yesterday.',
    timestamp: new Date().toISOString(),
    status: 'received',
  };

  assert.equal(isAIProviderConfigured(settings), true);
  const draft = await suggestionEngine.generate(message, [], contact, [], [], settings, true);
  assert.equal(draft.generatedBy, 'ollama');
  assert.deepEqual(draft.options, options);
  assert(payload && typeof payload === 'object' && 'model' in payload);
  assert.equal(payload.model, 'qwen3.5:4b');

  const chat = await aiProviders.chat('ollama', [{ role: 'user', content: 'Draft a reply.' }], settings);
  assert.equal(chat.provider, 'ollama');
  assert.equal(chat.model, 'qwen3.5:4b');
  assert(payload && typeof payload === 'object' && !('format' in payload));

  fail = true;
  const fallback = await suggestionEngine.generate(message, [], contact, [], [], settings, true);
  assert.equal(fallback.generatedBy, 'heuristics');
  assert.equal(fallback.options.length, 3);

  delete process.env.OLLAMA_MODEL;
  assert.equal(isAIProviderConfigured(settings), false);
  await assert.rejects(
    aiProviders.generateSuggestions('Draft a reply.', settings),
    (error) => error instanceof AIProviderError && error.status === 422,
  );
  assert.deepEqual(requestedUrls, Array(3).fill(origin + '/api/chat'));
});
