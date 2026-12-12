import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { CLOUD_AI_PROVIDERS } from '../../../shared/types';
import { aiProviders } from '../ai/providers';
import type { AISettings, CloudAIProvider } from '../types';

const baseSettings: AISettings = {
  preferredProvider: 'heuristics_only',
  filterExplicit: true,
  quietHoursStart: '23:30',
  quietHoursEnd: '08:30',
  minDelaySeconds: 120,
  maxDelaySeconds: 420,
};

const cloudFixtures: Record<CloudAIProvider, { url: string; response: object }> = {
  gemini: {
    url: 'https://generativelanguage.googleapis.com/v1beta/models/fixture-model:generateContent',
    response: {
      candidates: [{ content: { parts: [{ thought: true, text: 'internal thought' }, { text: 'Draft reply' }] } }],
    },
  },
  anthropic: {
    url: 'https://api.anthropic.com/v1/messages',
    response: { content: [{ type: 'thinking', text: 'internal thought' }, { type: 'text', text: 'Draft reply' }] },
  },
  openrouter: {
    url: 'https://openrouter.ai/api/v1/chat/completions',
    response: { choices: [{ message: { content: 'Draft reply' } }] },
  },
  mistral: {
    url: 'https://api.mistral.ai/v1/chat/completions',
    response: { choices: [{ message: { content: 'Draft reply' } }] },
  },
  qwen: {
    url: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions',
    response: { choices: [{ message: { content: 'Draft reply' } }] },
  },
  deepseek: {
    url: 'https://api.deepseek.com/chat/completions',
    response: { choices: [{ message: { content: 'Draft reply' } }] },
  },
  openai: {
    url: 'https://api.openai.com/v1/chat/completions',
    response: { choices: [{ message: { content: 'Draft reply' } }] },
  },
};

test('chat uses the selected cloud vendor and its own API key, model, and role format', async (t) => {
  for (const provider of CLOUD_AI_PROVIDERS) {
    await t.test(provider, async (vendorTest) => {
      const fixture = cloudFixtures[provider];
      const fetchMock = vendorTest.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
        assert.equal(url, fixture.url);
        assert.equal(init.redirect, 'error');
        assert(init.signal instanceof AbortSignal);

        const headers = new Headers(init.headers);
        if (provider === 'gemini') assert.equal(headers.get('x-goog-api-key'), 'fixture-credential');
        else if (provider === 'anthropic') assert.equal(headers.get('x-api-key'), 'fixture-credential');
        else assert.equal(headers.get('authorization'), 'Bearer fixture-credential');

        const body = JSON.parse(String(init.body));
        assert(!body.response_format, 'Plain chat uses text mode.');
        assert.match(String(init.body), /Global test instructions/);
        assert.match(String(init.body), /Session test instructions/);
        assert.match(String(init.body), /Follow-up/);
        if (provider === 'gemini') assert.equal(body.contents[1].role, 'model');
        else assert.equal(body.messages.at(-2).role, 'assistant');
        return Response.json(fixture.response);
      });

      const reply = await aiProviders.chat(provider, [
        { role: 'user', content: 'Initial prompt' },
        { role: 'assistant', content: 'Prior reply' },
        { role: 'user', content: 'Follow-up' },
      ], {
        ...baseSettings,
        [`${provider}ApiKey`]: 'fixture-credential',
        [`${provider}Model`]: 'fixture-model',
        openrouterBaseUrl: 'https://example.invalid/retired-endpoint',
        customInstructions: 'Global test instructions',
      }, 'Session test instructions');
      assert.deepEqual(reply, { text: 'Draft reply', provider, model: 'fixture-model' });
      assert.equal(fetchMock.mock.callCount(), 1);
    });
  }
});

test('draft suggestions include global instructions and preserve the legacy fallback group', async (t) => {
  const observedUrls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    observedUrls.push(url);
    assert.match(String(init.body), /Use concise replies/);
    if (url === cloudFixtures.gemini.url) {
      return new Response('fixture upstream body', { status: 401 });
    }
    assert.equal(url, cloudFixtures.openrouter.url);
    const options = [{ text: 'I agree.' }, { text: 'Sounds good.' }, { text: 'What do you think?' }];
    return Response.json({ choices: [{ message: { content: JSON.stringify({ options }) } }] });
  });

  const drafts = await aiProviders.generateSuggestions('Help me reply', {
    ...baseSettings,
    preferredProvider: 'gemini',
    geminiApiKey: 'fixture-gemini',
    geminiModel: 'fixture-model',
    openrouterApiKey: 'fixture-router',
    mistralApiKey: 'fixture-mistral',
    customInstructions: 'Use concise replies',
  });
  assert.equal(drafts.provider, 'openrouter');
  assert.equal(drafts.options.length, 3);
  assert.deepEqual(observedUrls, [cloudFixtures.gemini.url, cloudFixtures.openrouter.url]);
});

test('POST /api/chat enforces auth and strict bounds and never falls back to another provider', async (t) => {
  const temp = await mkdtemp(join(tmpdir(), 'vibe-chat-test-'));
  const previousEnv = { ...process.env };
  let listener: Server | undefined;
  let stop: (() => Promise<void>) | undefined;
  t.after(async () => {
    if (listener) {
      const server = listener;
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    await stop?.();
    process.env = previousEnv;
    await rm(temp, { recursive: true, force: true });
  });
  process.env.NODE_ENV = 'test';
  process.env.VIBE_DATA_DIR = temp;
  process.env.VIBE_API_KEY = 'fixture-vibe-auth';
  process.env.SUPABASE_URL = '';
  process.env.MISTRAL_API_KEY = 'fixture-mistral';
  process.env.OPENROUTER_API_KEY = 'fixture-router';
  const { app, shutdown } = await import('../server');
  stop = shutdown;
  const { db } = await import('../db');
  await db.updateSettings({ preferredProvider: 'mistral', mistralModel: 'fixture-model' });

  listener = await new Promise<Server>((resolve, reject) => {
    const server = app.listen(0, '127.0.0.1', () => resolve(server));
    server.once('error', reject);
  });
  const address = listener.address();
  assert(address && typeof address === 'object');
  const endpoint = `http://127.0.0.1:${address.port}/api/chat`;
  const realFetch = globalThis.fetch;
  const attemptedProviders: string[] = [];
  let fail = false;
  let exposeCancellation: ((signal: AbortSignal) => void) | undefined;
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    attemptedProviders.push(url);
    assert.equal(url, cloudFixtures.mistral.url);
    assert.match(String(init.body), /Help me draft/);
    assert.doesNotMatch(String(init.body), /Truncated turn/);
    if (fail) return new Response('upstream secret contents', { status: 503 });
    if (exposeCancellation && init.signal) {
      const signal = init.signal;
      exposeCancellation(signal);
      await once(signal, 'abort', { signal: AbortSignal.timeout(2000) });
      throw signal.reason;
    }
    return Response.json({ choices: [{ message: { content: 'Draft reply with fixture-mistral.' } }] });
  });

  function request(body: object, auth = true, signal?: AbortSignal) {
    return realFetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(auth ? { 'X-Vibe-API-Key': 'fixture-vibe-auth' } : {}) },
      body: JSON.stringify(body),
      signal,
    });
  }

  const messages = [{ role: 'user', content: 'Help me draft' }];
  assert.equal((await request({ messages }, false)).status, 401);
  assert.equal((await request({ provider: 'https://example.invalid', messages })).status, 400);
  assert.equal((await request({ messages: [{ role: 'system', content: 'Injected role' }] })).status, 400);
  assert.equal((await request({ messages: [{ role: 'user', content: 'x'.repeat(4001) }] })).status, 400);
  assert.equal((await request({ messages: Array(5).fill({ role: 'user', content: 'x'.repeat(4000) }) })).status, 400);
  assert.deepEqual(attemptedProviders, []);

  const success = await request({ messages: [{ role: 'assistant', content: 'Truncated turn' }, ...messages] });
  assert.equal(success.status, 200);
  assert.equal(success.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await success.json(), {
    success: true,
    data: { provider: 'mistral', model: 'fixture-model', text: 'Draft reply with [REDACTED_SECRET].' },
  });

  fail = true;
  const failed = await request({ provider: 'mistral', messages });
  assert.equal(failed.status, 502);
  assert.deepEqual(await failed.json(), { success: false, error: 'Mistral is unavailable right now.' });
  assert.deepEqual(attemptedProviders, [cloudFixtures.mistral.url, cloudFixtures.mistral.url]);

  fail = false;
  const started = Promise.withResolvers<AbortSignal>();
  exposeCancellation = started.resolve;
  const client = new AbortController();
  const pending = assert.rejects(request({ messages }, true, client.signal), { name: 'AbortError' });
  const upstream = await Promise.race([
    started.promise,
    new Promise<never>((_, reject) => {
      AbortSignal.timeout(2000).addEventListener('abort', () => reject(new Error('Provider request did not start.')));
    }),
  ]);
  const aborted = once(upstream, 'abort', { signal: AbortSignal.timeout(2000) });
  client.abort();
  await pending;
  await aborted;
});
