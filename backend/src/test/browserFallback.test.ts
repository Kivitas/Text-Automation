import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import type { Page } from 'playwright-core';

test('browser fallback protects snapshots and accepts bounded manual controls', async (t) => {
  const dataDir = await mkdtemp(join(tmpdir(), 'vibe-browser-fallback-'));
  const apiKey = randomUUID();
  process.env.NODE_ENV = 'test';
  process.env.VIBE_DATA_DIR = dataDir;
  process.env.VIBE_API_KEY = apiKey;
  delete process.env.SUPABASE_URL;

  const { app, shutdown } = await import('../server');
  const { browserController } = await import('../browser/controller');
  const listener = await new Promise<Server>((resolve, reject) => {
    const server = app.listen(0, '127.0.0.1', () => resolve(server));
    server.once('error', reject);
  });
  t.after(async () => {
    await new Promise<void>((resolve) => listener.close(() => resolve()));
    await shutdown();
    await rm(dataDir, { recursive: true, force: true });
  });
  const address = listener.address();
  assert(address && typeof address === 'object');
  const base = `http://127.0.0.1:${address.port}/api/browser`;
  const headers = { 'X-Vibe-Api-Key': apiKey, 'Content-Type': 'application/json' };

  assert.equal((await fetch(base + '/snapshot')).status, 401);
  assert.equal((await fetch(base + '/snapshot', { headers })).status, 204);

  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  const screenshot = t.mock.fn(async (_options: Parameters<Page["screenshot"]>[0]) => jpeg);
  const page = { screenshot } as unknown as Page;
  t.mock.method(browserController, 'getActivePage', () => page);
  const type = t.mock.method(browserController, 'typeInput', async () => {});
  const key = t.mock.method(browserController, 'pressKey', async () => {});

  const snapshot = await fetch(base + '/snapshot', { headers });
  assert.equal(snapshot.status, 200);
  assert.equal(snapshot.headers.get('content-type'), 'image/jpeg');
  assert.equal(snapshot.headers.get('cache-control'), 'no-store');
  assert.deepEqual(Buffer.from(await snapshot.arrayBuffer()), jpeg);
  assert.deepEqual(screenshot.mock.calls[0].arguments, [{ type: 'jpeg', quality: 58, timeout: 2000 }]);

  const control = (body: object, authorized = true) => fetch(base + '/control', {
    method: 'POST',
    headers: authorized ? headers : { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  assert.equal((await control({ action: 'key_press', key: 'Enter' }, false)).status, 401);
  assert.equal((await control({ action: 'mouse_click', x: -1, y: 400 })).status, 400);
  assert.equal((await control({ action: 'key_press', key: 'Control+x' })).status, 400);
  assert.equal((await control({ action: 'type_text', text: 'fixture', submit: true })).status, 204);
  assert.deepEqual(type.mock.calls[0].arguments, ['fixture', 0]);
  assert.deepEqual(key.mock.calls[0].arguments, ['Enter']);
});
