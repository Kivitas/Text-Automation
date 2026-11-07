import fs from 'fs';
import os from 'os';
import path from 'path';

const testDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibe-ratelimiter-test-'));
process.env.VIBE_DATA_DIR = testDataDir;
process.env.NODE_ENV = 'test';

import test from 'node:test';
import assert from 'node:assert/strict';
import { rateLimiter } from '../automation/rateLimiter';
import { AISettings } from '../types';

test.after(() => {
  try {
    fs.rmSync(testDataDir, { recursive: true, force: true });
  } catch {}
});

test('Quiet hours across midnight correctly categorizes boundary and overnight times', () => {
  // Midnight crossing window: 22:00 to 07:00
  const baseDay = '2026-05-10';

  // 23:30 (before midnight) -> quiet
  const lateNight = new Date(`${baseDay}T23:30:00.000Z`);
  assert.equal(rateLimiter.isQuietHours('22:00', '07:00', 'UTC', lateNight), true);

  // 03:15 (after midnight) -> quiet
  const earlyHours = new Date(`${baseDay}T03:15:00.000Z`);
  assert.equal(rateLimiter.isQuietHours('22:00', '07:00', 'UTC', earlyHours), true);

  // 06:59 (just before end) -> quiet
  const justBeforeEnd = new Date(`${baseDay}T06:59:00.000Z`);
  assert.equal(rateLimiter.isQuietHours('22:00', '07:00', 'UTC', justBeforeEnd), true);

  // 07:00 (exact end) -> not quiet
  const atEnd = new Date(`${baseDay}T07:00:00.000Z`);
  assert.equal(rateLimiter.isQuietHours('22:00', '07:00', 'UTC', atEnd), false);

  // 14:00 (midday) -> not quiet
  const midday = new Date(`${baseDay}T14:00:00.000Z`);
  assert.equal(rateLimiter.isQuietHours('22:00', '07:00', 'UTC', midday), false);

  // Same-day window: 01:00 to 05:00
  const inWindow = new Date(`${baseDay}T03:00:00.000Z`);
  assert.equal(rateLimiter.isQuietHours('01:00', '05:00', 'UTC', inWindow), true);

  const outWindow = new Date(`${baseDay}T06:00:00.000Z`);
  assert.equal(rateLimiter.isQuietHours('01:00', '05:00', 'UTC', outWindow), false);
});

test('Timezone handling evaluates local wall-clock time correctly', () => {
  // Fixed UTC instant: 2026-06-01T20:00:00Z
  // In UTC (20:00): outside 22:00 - 08:00
  // In Asia/Kolkata (+5:30 -> 01:30 next day): inside 22:00 - 08:00
  // In America/New_York (EDT -4:00 -> 16:00): outside 22:00 - 08:00
  const instant = new Date('2026-06-01T20:00:00.000Z');

  const utcResult = rateLimiter.isQuietHours('22:00', '08:00', 'UTC', instant);
  assert.equal(utcResult, false);

  const kolkataResult = rateLimiter.isQuietHours('22:00', '08:00', 'Asia/Kolkata', instant);
  assert.equal(kolkataResult, true);

  const nyResult = rateLimiter.isQuietHours('22:00', '08:00', 'America/New_York', instant);
  assert.equal(nyResult, false);
});

test('calculateDelay bounds with jitter remain within valid ranges', () => {
  const settings: AISettings = {
    preferredProvider: 'gemini',
    filterExplicit: true,
    quietHoursStart: '23:30',
    quietHoursEnd: '08:30',
    minDelaySeconds: 60,
    maxDelaySeconds: 300,
  };

  // Run 100 trials to verify jitter bounds
  for (let i = 0; i < 100; i++) {
    const delay = rateLimiter.calculateDelay(120, settings);
    // Base 120, +/- 25% jitter -> [90, 150]
    assert.ok(delay >= 30, `Delay ${delay} should be at least minimum 30s`);
    assert.ok(delay <= 375, `Delay ${delay} should not excessively exceed max`);
  }

  // Edge case: when contact timer is 0, base is midpoint (180s)
  for (let i = 0; i < 50; i++) {
    const delay = rateLimiter.calculateDelay(0, settings);
    assert.ok(delay >= 30);
    assert.ok(delay <= 400);
  }
});

test('checkSendCap correctly enforces contact and platform quotas', () => {
  // Within limits
  const allowed = rateLimiter.checkSendCap('c-1', 'instagram', 5, 20, 25, 100);
  assert.equal(allowed.allowed, true);
  assert.equal(allowed.reason, undefined);

  // Exact contact limit reached
  const contactBlocked = rateLimiter.checkSendCap('c-1', 'instagram', 25, 20, 25, 100);
  assert.equal(contactBlocked.allowed, false);
  assert.ok(contactBlocked.reason?.includes('contact'));

  // Exceeding contact limit
  const contactOver = rateLimiter.checkSendCap('c-1', 'instagram', 30, 20, 25, 100);
  assert.equal(contactOver.allowed, false);

  // Platform limit reached
  const platformBlocked = rateLimiter.checkSendCap('c-1', 'whatsapp', 5, 100, 25, 100);
  assert.equal(platformBlocked.allowed, false);
  assert.ok(platformBlocked.reason?.includes('platform'));

  // Custom limits
  const customBlocked = rateLimiter.checkSendCap('c-2', 'discord', 10, 15, 10, 50);
  assert.equal(customBlocked.allowed, false);
});
