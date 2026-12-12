import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { Page } from 'playwright-core';
import type { Contact } from '../types';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibe-delivery-'));
process.env.VIBE_DATA_DIR = dataDir;
process.env.SIMULATE_SEND = 'false';

let db: typeof import('../db').db;
let browser: typeof import('../browser/controller').browserController;
let automator: typeof import('../browser/automator').platformAutomator;
let deliverMessage: typeof import('../automation/delivery').deliverMessage;
let rateLimiter: typeof import('../automation/rateLimiter').rateLimiter;
let contact: Contact;

test.before(async () => {
  ({ db } = await import('../db'));
  ({ browserController: browser } = await import('../browser/controller'));
  ({ platformAutomator: automator } = await import('../browser/automator'));
  ({ deliverMessage } = await import('../automation/delivery'));
  ({ rateLimiter } = await import('../automation/rateLimiter'));
  [contact] = await db.getContacts();
});

test.after(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});

function browserFixture(activeHandle: string, onFill = () => {}) {
  let text = '';
  let presses = 0;
  const header = {
    textContent: activeHandle,
    getAttribute: () => null,
    closest: () => null,
    querySelectorAll: () => [],
  };
  const page = {
    url: () => 'https://www.instagram.com/direct/t/synthetic',
    // A legacy page-title substring match would authorize the wrong thread.
    title: async () => contact.handle ?? contact.name,
    evaluate: async (fn: (arg: any) => boolean, arg: unknown) => {
      const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
      Object.defineProperty(globalThis, 'document', {
        configurable: true,
        value: { querySelectorAll: () => [header] },
      });
      try {
        return fn(arg);
      } finally {
        if (previous) Object.defineProperty(globalThis, 'document', previous);
        else Reflect.deleteProperty(globalThis, 'document');
      }
    },
    waitForSelector: async () => ({
      evaluate: async (_fn: unknown, cleanup?: string) => {
        if (cleanup === text) text = '';
        return text;
      },
      fill: async (newText: string) => {
        text = newText;
        onFill();
      },
      press: async () => { presses++; },
    }),
  } as unknown as Page;
  return { page, getPresses: () => presses, getDraft: () => text };
}

test('wrong active thread does not submit even when the page title matches', async (context) => {
  const fixture = browserFixture('@different_handle');
  context.mock.method(browser, 'getActivePage', () => fixture.page);
  const result = await deliverMessage(contact, 'Synthetic draft');
  assert.equal(result.status, 502);
  assert.equal(fixture.getPresses(), 0);
  assert.equal(fixture.getDraft(), '');
});

test('emergency stop and queue cancellation block the final browser keypress', async (context) => {
  const target = contact.handle || contact.name;
  const stopFixture = browserFixture(target, () => rateLimiter.setEmergencyStop(true));
  const activePage = context.mock.method(browser, 'getActivePage', () => stopFixture.page);
  try {
    assert.equal((await deliverMessage(contact, 'Synthetic draft')).status, 403);
    assert.equal(stopFixture.getPresses(), 0);
    assert.equal(stopFixture.getDraft(), '');
  } finally {
    rateLimiter.setEmergencyStop(false);
  }

  const abortController = new AbortController();
  const cancelFixture = browserFixture(target, () => abortController.abort());
  activePage.mock.mockImplementation(() => cancelFixture.page);
  assert.equal((await deliverMessage(contact, 'Cancelled draft', { signal: abortController.signal })).status, 403);
  assert.equal(cancelFixture.getPresses(), 0);
  assert.equal(cancelFixture.getDraft(), '');
});

test('concurrent requests with the same delivery ID submit once', async (context) => {
  const id = randomUUID();
  const send = context.mock.method(automator, 'sendMessage', async () => 'sent' as const);
  const attempts = await Promise.all([
    deliverMessage(contact, 'Synthetic double-click', { id }),
    deliverMessage(contact, 'Synthetic double-click', { id }),
  ]);
  assert.equal(send.mock.callCount(), 1);
  assert.deepEqual(attempts.map((attempt) => [attempt.status, attempt.message?.id]), [
    [200, id], [200, id],
  ]);
});

test('a lost status write preserves the attempt through reload and prevents another send', async (context) => {
  const id = randomUUID();
  const send = context.mock.method(automator, 'sendMessage', async () => 'sent' as const);
  context.mock.method(db, 'updateMessageStatus', async () => { throw new Error('synthetic crash'); });

  const first = await deliverMessage(contact, 'Synthetic interrupted delivery', { id });
  assert.equal(first.status, 409);
  const { LocalStore } = await import('../db/localStore');
  const reloaded = new LocalStore();
  const saved = await reloaded.getMessageById(id);
  assert.equal(saved?.status, 'delivery_uncertain');

  context.mock.method(db, 'getMessageById', reloaded.getMessageById.bind(reloaded));
  const retry = await deliverMessage(contact, 'Synthetic interrupted delivery', { id });
  assert.equal(retry.status, 409);
  assert.equal(retry.message?.status, 'delivery_uncertain');
  assert.equal(send.mock.callCount(), 1);
});
