import fs from 'fs';
import os from 'os';
import path from 'path';

const testDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibe-engine-test-'));
process.env.VIBE_DATA_DIR = testDataDir;
process.env.NODE_ENV = 'test';

import assert from 'assert';
import test from 'node:test';
import { heuristicsEngine } from '../heuristics/engine';
import { rateLimiter } from '../automation/rateLimiter';
import { memoryExtractor } from '../reports/memoryExtractor';
import { conversationAnalytics } from '../reports/analytics';
import { reportGenerator } from '../reports/reportGenerator';
import { Contact, HeuristicRule, MemoryFact, Message } from '../types';

test.after(() => {
  try {
    fs.rmSync(testDataDir, { recursive: true, force: true });
  } catch {}
});

const testContact: Contact = {
  id: 'test-contact-1',
  name: 'Sophia Miller',
  handle: '@sophia_m',
  platform: 'instagram',
  currentRelationship: 'talking_stage',
  desiredRelationship: 'dating',
  tone: {
    flirtiness: 75,
    friendliness: 80,
    humor: 85,
    formality: 10,
    messageLength: 'short',
    emojiUsage: 'moderate',
  },
  notes: 'Loves iced oat latte and indie music',
  automationMode: 'manual_review',
  autoReplyTimerSec: 180,
  isAutoReplyEnabled: true,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

const testRules: HeuristicRule[] = [
  {
    id: 'dry-1',
    name: 'One-word trap',
    pattern: '^(k|lol|ok|cool)$',
    isRegex: true,
    triggerContext: 'dry_recovery',
    applicableStages: ['talking_stage', 'dating'],
    responseTemplates: [
      "Careful {first_name}, don't type a whole novel all at once 💀",
      "Are you always this talkative or is today extra special? 😂",
      "Suspiciously brief reply... what trouble are you causing?"
    ],
    explanation: 'Teases one-word text with playful tension',
    priority: 100,
    enabled: true,
  },
];

const testFacts: MemoryFact[] = [
  {
    id: 'fact-1',
    contactId: 'test-contact-1',
    category: 'pet',
    fact: 'golden retriever named Mango',
    detectedAt: new Date().toISOString(),
  },
];

test('Heuristics Engine matches dry text and interpolates name', () => {
  const result = heuristicsEngine.evaluate('lol', testRules, testContact, testFacts);
  assert.ok(result !== null);
  assert.strictEqual(result?.options.length, 3);
  assert.ok(result?.options[0].text.includes('Sophia'));
  assert.strictEqual(result?.options[0].toneLabel, 'Playful & Teasing');
});

test('Rate Limiter calculates jittered delay within expected bounds', () => {
  const delay = rateLimiter.calculateDelay(240, {
    preferredProvider: 'gemini',
    filterExplicit: true,
    quietHoursStart: '23:30',
    quietHoursEnd: '08:30',
    minDelaySeconds: 120,
    maxDelaySeconds: 420,
  });
  assert.ok(delay >= 120 && delay <= 420);
});

test('Rate Limiter quiet hours evaluation', () => {
  // Midnight is inside 23:30 - 08:30
  const midnight = new Date();
  midnight.setHours(2, 0, 0, 0);
  assert.strictEqual(rateLimiter.isInQuietHours('23:30', '08:30', midnight), true);

  // 14:00 (2 PM) is outside
  const afternoon = new Date();
  afternoon.setHours(14, 0, 0, 0);
  assert.strictEqual(rateLimiter.isInQuietHours('23:30', '08:30', afternoon), false);
});

test('Memory Extractor extracts pets and preferences from message', () => {
  const msg: Message = {
    id: 'm1',
    contactId: 'test-contact-1',
    platform: 'instagram',
    sender: 'them',
    text: "I was taking my golden retriever Mango for a walk and I'm obsessed with iced matcha lattes!",
    timestamp: new Date().toISOString(),
    status: 'received',
  };

  const facts = memoryExtractor.extractFacts(msg);
  assert.ok(facts.length >= 1);
  const hasPet = facts.some((f) => f.category === 'pet');
  assert.ok(hasPet);
});

test('Analytics and Report Generator produce valid metrics and coaching', () => {
  const messages: Message[] = [
    {
      id: 'm1',
      contactId: 'test-contact-1',
      platform: 'instagram',
      sender: 'me',
      text: 'Have you tried that coffee spot on 4th street yet?',
      timestamp: new Date(Date.now() - 3600000).toISOString(),
      status: 'sent',
    },
    {
      id: 'm2',
      contactId: 'test-contact-1',
      platform: 'instagram',
      sender: 'them',
      text: 'Yes! It was actually amazing haha ☕',
      timestamp: new Date(Date.now() - 1800000).toISOString(),
      status: 'received',
    },
  ];

  const metrics = conversationAnalytics.calculateMetrics(messages);
  assert.strictEqual(metrics.totalMessagesIn, 1);
  assert.strictEqual(metrics.totalMessagesOut, 1);
  assert.ok(metrics.chemistryScore >= 60);

  const report = reportGenerator.generateReport(testContact, messages, 'daily');
  assert.strictEqual(report.contactId, testContact.id);
  assert.ok(report.coachingTips.length > 0);
});
