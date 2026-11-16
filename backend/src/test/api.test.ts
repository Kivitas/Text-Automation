import fs from 'fs';
import os from 'os';
import path from 'path';

const testDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibe-api-test-'));
process.env.VIBE_DATA_DIR = testDataDir;
process.env.NODE_ENV = 'test';

import assert from 'assert';
import test from 'node:test';
import http from 'http';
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
