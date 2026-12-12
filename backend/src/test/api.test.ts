import fs from 'fs';
import os from 'os';
import path from 'path';

const testDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibe-api-test-'));
process.env.VIBE_DATA_DIR = testDataDir;
process.env.NODE_ENV = 'test';

import assert from 'assert';
import test from 'node:test';
import http from 'http';
import { inflateRawSync } from 'node:zlib';
import type { Express } from 'express';

let app: Express;
let shutdown: () => Promise<void>;
let serverInstance: http.Server;
let port: number;

test.before(async () => {
  const serverMod = await import('../server');
  app = serverMod.app;
  shutdown = serverMod.shutdown;

  await new Promise<void>((resolve) => {
    serverInstance = app.listen(0, () => {
      const addr = serverInstance.address();
      if (addr && typeof addr === 'object') {
        port = addr.port;
      }
      resolve();
    });
  });
});

test.after(async () => {
  if (serverInstance) {
    await new Promise<void>((resolve) => {
      serverInstance.close(() => resolve());
    });
  }
  if (shutdown) {
    await shutdown();
  }
  try {
    fs.rmSync(testDataDir, { recursive: true, force: true });
  } catch {}
});

interface HealthResponse {
  status: string;
  service: string;
  timestamp: string;
}

interface ContactsResponse {
  success: boolean;
  count: number;
  data: Array<{ id: string; name: string }>;
}

interface RulesResponse {
  success: boolean;
  count: number;
  data: Array<{ id: string; name: string }>;
}

interface IncomingMessageResponse {
  success: boolean;
  data: {
    message: { id: string; text: string; sender: string };
    suggestion: { id: string; options: Array<{ text: string }> };
    extractedFacts?: Array<{ id: string; fact: string }>;
  };
}

interface BrowserStatusResponse {
  success: boolean;
  data: {
    activePlatform: string | null;
    isWatching: boolean;
    emergencyStop: boolean;
  };
}

interface MemoryFactsResponse {
  success: boolean;
  data: Array<{ id: string; contactId: string; category: string; fact: string }>;
}

interface FactMutationResponse {
  success: boolean;
  data: { id: string; contactId: string; category: string; fact: string };
}

interface WatchToggleResponse {
  success: boolean;
  isWatching: boolean;
  message?: string;
}

test('GET /api/health returns 200 and healthy status', async () => {
  const res = await fetch(`http://127.0.0.1:${port}/api/health`);
  assert.strictEqual(res.status, 200);
  const body = (await res.json()) as HealthResponse;
  assert.strictEqual(body.status, 'ok');
  assert.ok(body.service.includes('Vibe Copilot'));
});

test('GET /api/contacts returns contacts list with initial seed', async () => {
  const res = await fetch(`http://127.0.0.1:${port}/api/contacts`);
  assert.strictEqual(res.status, 200);
  const body = (await res.json()) as ContactsResponse;
  assert.strictEqual(body.success, true);
  assert.ok(Array.isArray(body.data));
  assert.ok(body.data.length >= 1);
});

test('GET /api/rules returns heuristic rules list', async () => {
  const res = await fetch(`http://127.0.0.1:${port}/api/rules`);
  assert.strictEqual(res.status, 200);
  const body = (await res.json()) as RulesResponse;
  assert.strictEqual(body.success, true);
  assert.ok(Array.isArray(body.data));
  assert.ok(body.data.length >= 1);
});

test('POST /api/messages/incoming triggers suggestion generation and memory facts', async () => {
  const contactsRes = await fetch(`http://127.0.0.1:${port}/api/contacts`);
  const contactsBody = (await contactsRes.json()) as ContactsResponse;
  const contactId = contactsBody.data[0].id;

  const res = await fetch(`http://127.0.0.1:${port}/api/messages/incoming`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contactId,
      text: 'lol',
      platform: 'instagram',
    }),
  });

  assert.strictEqual(res.status, 201);
  const body = (await res.json()) as IncomingMessageResponse;
  assert.strictEqual(body.success, true);
  assert.ok(body.data.message);
  assert.ok(body.data.suggestion);
  assert.strictEqual(body.data.suggestion.options.length, 3);
});

test('GET /api/browser/status returns current browser state', async () => {
  const res = await fetch(`http://127.0.0.1:${port}/api/browser/status`);
  assert.strictEqual(res.status, 200);
  const body = (await res.json()) as BrowserStatusResponse;
  assert.strictEqual(body.success, true);
  assert.strictEqual(body.data.emergencyStop, false);
});

test('GET, POST, and DELETE /api/contacts/:id/facts manage memory facts', async () => {
  const contactsRes = await fetch(`http://127.0.0.1:${port}/api/contacts`);
  const contactsBody = (await contactsRes.json()) as ContactsResponse;
  const contactId = contactsBody.data[0].id;

  // 1. GET facts
  const getRes = await fetch(`http://127.0.0.1:${port}/api/contacts/${contactId}/facts`);
  assert.strictEqual(getRes.status, 200);
  const getBody = (await getRes.json()) as MemoryFactsResponse;
  assert.strictEqual(getBody.success, true);
  assert.ok(Array.isArray(getBody.data));
  const initialCount = getBody.data.length;

  // 2. POST new fact
  const postRes = await fetch(`http://127.0.0.1:${port}/api/contacts/${contactId}/facts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      category: 'preference',
      fact: 'Loves iced matcha with oat milk and extra foam',
    }),
  });
  assert.strictEqual(postRes.status, 201);
  const postBody = (await postRes.json()) as FactMutationResponse;
  assert.strictEqual(postBody.success, true);
  assert.strictEqual(postBody.data.category, 'preference');
  assert.ok(postBody.data.fact.includes('iced matcha'));
  const createdFactId = postBody.data.id;

  // 3. Verify fact exists in GET
  const verifyRes = await fetch(`http://127.0.0.1:${port}/api/contacts/${contactId}/facts`);
  const verifyBody = (await verifyRes.json()) as MemoryFactsResponse;
  assert.strictEqual(verifyBody.data.length, initialCount + 1);

  // 4. DELETE fact
  const deleteRes = await fetch(`http://127.0.0.1:${port}/api/contacts/${contactId}/facts/${createdFactId}`, {
    method: 'DELETE',
  });
  assert.strictEqual(deleteRes.status, 200);
  const deleteBody = (await deleteRes.json()) as { success: boolean };
  assert.strictEqual(deleteBody.success, true);

  // 5. Verify fact was deleted
  const finalRes = await fetch(`http://127.0.0.1:${port}/api/contacts/${contactId}/facts`);
  const finalBody = (await finalRes.json()) as MemoryFactsResponse;
  assert.strictEqual(finalBody.data.length, initialCount);
});

test('POST /api/browser/watch/start and /stop toggles incoming watcher', async () => {
  const contactsRes = await fetch(`http://127.0.0.1:${port}/api/contacts`);
  const contactsBody = (await contactsRes.json()) as ContactsResponse;
  const contactId = contactsBody.data[0].id;

  // Start watcher
  const startRes = await fetch(`http://127.0.0.1:${port}/api/browser/watch/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contactId,
      platform: 'instagram',
      intervalMs: 5000,
    }),
  });
  assert.strictEqual(startRes.status, 200);
  const startBody = (await startRes.json()) as WatchToggleResponse;
  assert.strictEqual(startBody.success, true);
  assert.strictEqual(startBody.isWatching, true);

  // Stop watcher
  const stopRes = await fetch(`http://127.0.0.1:${port}/api/browser/watch/stop`, {
    method: 'POST',
  });
  assert.strictEqual(stopRes.status, 200);
  const stopBody = (await stopRes.json()) as WatchToggleResponse;
  assert.strictEqual(stopBody.success, true);
  assert.strictEqual(stopBody.isWatching, false);
});

test('GET /api/export returns a valid ZIP archive excluding secrets', async () => {
  const res = await fetch(`http://127.0.0.1:${port}/api/export`);
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.headers.get('content-type'), 'application/zip');
  const buf = Buffer.from(await res.arrayBuffer());
  assert.ok(buf.length > 50, 'Export ZIP should not be empty');
  // PK\x03\x04 ZIP local file header magic bytes
  assert.strictEqual(buf[0], 0x50);
  assert.strictEqual(buf[1], 0x4b);
  assert.strictEqual(buf[2], 0x03);
  assert.strictEqual(buf[3], 0x04);
});

test('GET /api/system/status returns detailed authenticated telemetry', async () => {
  const res = await fetch(`http://127.0.0.1:${port}/api/system/status`);
  assert.strictEqual(res.status, 200);
  const body = (await res.json()) as { status: string; database: string; queue: { count: number } };
  assert.strictEqual(body.status, 'ok');
  assert.ok(body.database);
  assert.strictEqual(typeof body.queue.count, 'number');
});

test('settings responses and exported ZIP never include provider key bytes', async (context) => {
  const { secretBox } = await import('../utils/secretBox');
  const { db } = await import('../db');
  secretBox.setKeyRing({ apiTestKey: Buffer.alloc(32, 17) });
  context.after(async () => {
    try {
      await db.updateSettings({ openaiApiKey: '' });
    } finally {
      secretBox.initializeFromEnv();
    }
  });

  const credential = 'fixture-openai-opaque-credential';
  const url = `http://127.0.0.1:${port}/api`;
  const put = await fetch(url + '/settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ preferredProvider: 'openai', openaiApiKey: credential, openaiModel: 'gpt-4o-mini' }),
  });
  assert.equal(put.status, 200);
  assert.equal(put.headers.get('cache-control'), 'no-store');
  const response = await put.text();
  assert.ok(!response.includes(credential));
  assert.equal(JSON.parse(response).data.openaiApiKey, '••••••••');

  const get = await fetch(url + '/settings');
  assert.equal(get.headers.get('cache-control'), 'no-store');
  const settings = await get.json() as { data: { openaiConfigured: boolean } };
  assert.equal(settings.data.openaiConfigured, true);

  const [contact] = await db.getContacts();
  await db.addMessage({
    contactId: contact.id,
    platform: contact.platform,
    sender: 'me',
    text: `This synthetic message includes ${credential}`,
    timestamp: new Date().toISOString(),
    status: 'sent',
  });
  const exportResponse = await fetch(url + '/export');
  const zip = Buffer.from(await exportResponse.arrayBuffer());
  let csv: string | undefined;
  for (let offset = 0; offset + 30 <= zip.length && zip.readUInt32LE(offset) === 0x04034b50;) {
    const compressedSize = zip.readUInt32LE(offset + 18);
    const nameLength = zip.readUInt16LE(offset + 26);
    const extraLength = zip.readUInt16LE(offset + 28);
    const name = zip.toString('utf8', offset + 30, offset + 30 + nameLength);
    const dataOffset = offset + 30 + nameLength + extraLength;
    const content = inflateRawSync(zip.subarray(dataOffset, dataOffset + compressedSize)).toString('utf8');
    assert.ok(!content.includes(credential));
    if (name === 'messages.csv') csv = content;
    offset = dataOffset + compressedSize;
  }
  assert.match(csv ?? '', /This synthetic message includes \[REDACTED_SECRET\]/);
});

test('malformed credential JSON gets a constant error response and log', async (context) => {
  const { logger } = await import('../utils/logger');
  const logged = context.mock.method(logger, 'error', () => {});
  const response = await fetch(`http://127.0.0.1:${port}/api/settings`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: '{"openaiApiKey":fixture-malformed-credential}',
  });
  assert.equal(response.status, 400);
  assert.equal((await response.json() as { error: string }).error, 'Malformed JSON request body.');
  assert.doesNotMatch(JSON.stringify(logged.mock.calls.map((call) => call.arguments)), /fixture-malformed-credential/);
});
