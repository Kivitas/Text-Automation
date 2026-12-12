import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

test('creates a contact, drafts a reply, and approves a simulated send', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'vibe-smoke-'));
  const apiKey = randomUUID();
  process.env.NODE_ENV = 'test';
  process.env.VIBE_DATA_DIR = dataDir;
  process.env.VIBE_API_KEY = apiKey;
  process.env.SIMULATE_SEND = 'true';
  process.env.ALLOWED_ORIGINS = 'https://vibe-frontend.example.workers.dev';
  delete process.env.SUPABASE_URL;
  delete process.env.LAYA_SERVICE_URL;

  let listener: Server | undefined;
  let shutdown: (() => Promise<void>) | undefined;
  try {
    const backend = await import('../server');
    shutdown = backend.shutdown;
    listener = await new Promise<Server>((resolve, reject) => {
      const server = backend.app.listen(0, '127.0.0.1', () => resolve(server));
      server.once('error', reject);
    });
    const address = listener.address();
    assert(address && typeof address === 'object');
    const base = `http://127.0.0.1:${address.port}/api`;

    const allowedOrigin = 'https://vibe-frontend.example.workers.dev';
    const allowedResponse = await fetch(`${base}/health`, { headers: { Origin: allowedOrigin } });
    assert.equal(allowedResponse.headers.get('access-control-allow-origin'), allowedOrigin);
    const rejectedResponse = await fetch(`${base}/health`, {
      headers: { Origin: 'https://unrelated.example.workers.dev' },
    });
    assert.equal(rejectedResponse.headers.get('access-control-allow-origin'), null);

    async function request(endpoint: string, status: number, body?: object) {
      const response = await fetch(base + endpoint, {
        method: body ? 'POST' : 'GET',
        headers: { 'Content-Type': 'application/json', 'X-Vibe-Api-Key': apiKey },
        body: body ? JSON.stringify(body) : undefined,
      });
      const payload = await response.json();
      assert.equal(response.status, status, JSON.stringify(payload));
      assert.equal(payload.success, true);
      return payload.data;
    }

    const contact = await request('/contacts', 201, {
      name: 'Smoke Test Contact',
      handle: 'smoke_test_contact',
      platform: 'instagram',
      automationMode: 'manual_review',
      isAutoReplyEnabled: false,
    });
    const { suggestion } = await request('/messages/incoming', 201, {
      contactId: contact.id,
      platform: 'instagram',
      text: 'lol',
    });
    assert.equal(suggestion.options.length, 3);
    assert(suggestion.options[0].text);

    await request('/suggest/choose', 200, {
      suggestionId: suggestion.id,
      chosenOptionIndex: 0,
      sendMode: 'immediate',
    });

    const messages = await request(`/messages/${contact.id}`, 200);
    const outgoing = messages.filter((message: { sender: string }) => message.sender === 'me');
    assert.equal(outgoing.length, 1);
    assert.equal(outgoing[0].status, 'sent');
    assert.equal(outgoing[0].text, suggestion.options[0].text);
  } finally {
    if (listener) {
      const server = listener;
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    await shutdown?.();
    await rm(dataDir, { recursive: true, force: true });
  }
});
