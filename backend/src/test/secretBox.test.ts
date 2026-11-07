import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  SecretBox,
  SecretBoxError,
  secretBox,
  encryptSecret,
  decryptSecret,
  isSecretEncrypted,
  rotateSecret,
} from '../utils/secretBox';
import {
  getRetentionConfig,
  calculateRetentionCutoffs,
  calculateRetentionCutoffsIso,
  isExpired,
  filterExpiredMessages,
  filterExpiredAuditLogs,
  filterExpiredSuggestions,
  redactPii,
  redactPiiObject,
  createSanitizedAuditPreview,
  DEFAULT_RETENTION_DAYS,
} from '../utils/dataRetention';

// ============================================================================
// SECRETBOX TEST SUITE
// ============================================================================

test.describe('SecretBox AES-256-GCM Envelope Encryption', () => {
  const originalEnv = { ...process.env };

  const testKey1Raw = crypto.randomBytes(32);
  const testKey1B64 = testKey1Raw.toString('base64');

  const testKey2Raw = crypto.randomBytes(32);
  const testKey2B64 = testKey2Raw.toString('base64');

  test.beforeEach(() => {
    process.env.VIBE_DATA_KEY = testKey1B64;
    process.env.VIBE_DATA_KEY_ID = 'k1';
    delete process.env.VIBE_DATA_KEYS;
    secretBox.initializeFromEnv();
  });

  test.afterEach(() => {
    process.env = { ...originalEnv };
    secretBox.initializeFromEnv();
  });

  test('Roundtrip: Encrypt and decrypt returns original plaintext', () => {
    const sensitivePayload = 'sk-ant-api03-abcdef1234567890-test-key-payload';
    const encrypted = encryptSecret(sensitivePayload);

    assert.ok(isSecretEncrypted(encrypted), 'Result must match envelope structure');
    assert.notEqual(encrypted, sensitivePayload, 'Encrypted output must not equal plaintext');

    const decrypted = decryptSecret(encrypted);
    assert.equal(decrypted, sensitivePayload, 'Decrypted value must match original plaintext');
  });

  test('Envelope Structure: Validates v1:<keyId>:<iv>:<tag>:<ciphertext> with base64 components', () => {
    const text = 'test-secret';
    const encrypted = encryptSecret(text);

    const parts = encrypted.split(':');
    assert.equal(parts.length, 5, 'Envelope must contain exactly 5 colon-delimited components');
    assert.equal(parts[0], 'v1', 'Version must be v1');
    assert.equal(parts[1], 'k1', 'Key ID must be k1');

    const [, , ivB64, tagB64, ctB64] = parts;
    const iv = Buffer.from(ivB64, 'base64');
    const tag = Buffer.from(tagB64, 'base64');
    const ct = Buffer.from(ctB64, 'base64');

    assert.equal(iv.length, 12, 'IV must be 12 bytes (96 bits)');
    assert.equal(tag.length, 16, 'Tag must be 16 bytes (128 bits)');
    assert.ok(ct.length > 0, 'Ciphertext must be non-empty');
  });

  test('Non-deterministic IV: Two encryptions of same plaintext produce different ciphertexts', () => {
    const text = 'identical-secret';
    const enc1 = encryptSecret(text);
    const enc2 = encryptSecret(text);

    assert.notEqual(enc1, enc2, 'Two encryptions must have distinct IVs and ciphertexts');
    assert.equal(decryptSecret(enc1), text);
    assert.equal(decryptSecret(enc2), text);
  });

  test('Tamper Detection: Modified ciphertext fails authentication', () => {
    const encrypted = encryptSecret('super-secret-api-key');
    const parts = encrypted.split(':');

    // Tamper with ciphertext by altering base64 characters
    const ctBuffer = Buffer.from(parts[4], 'base64');
    ctBuffer[0] ^= 0xff; // Flip bits
    parts[4] = ctBuffer.toString('base64');
    const tampered = parts.join(':');

    assert.throws(
      () => decryptSecret(tampered),
      (err: any) => {
        assert.ok(err instanceof SecretBoxError);
        assert.equal(err.code, 'ERR_AUTHENTICATION_FAILED');
        return true;
      }
    );
  });

  test('Tamper Detection: Modified auth tag fails authentication', () => {
    const encrypted = encryptSecret('super-secret-api-key');
    const parts = encrypted.split(':');

    // Tamper with tag
    const tagBuffer = Buffer.from(parts[3], 'base64');
    tagBuffer[0] ^= 0x5a;
    parts[3] = tagBuffer.toString('base64');
    const tampered = parts.join(':');

    assert.throws(
      () => decryptSecret(tampered),
      (err: any) => {
        assert.ok(err instanceof SecretBoxError);
        assert.equal(err.code, 'ERR_AUTHENTICATION_FAILED');
        return true;
      }
    );
  });

  test('Tamper Detection: Tampering with AAD (keyId or version prefix) fails authentication', () => {
    const encrypted = encryptSecret('sensitive-data');
    const parts = encrypted.split(':');

    // Register a second dummy key 'k2' so the key lookup succeeds, but AAD verification fails
    secretBox.registerKey('k2', testKey2B64);

    // Swap keyId header to k2 without re-encrypting
    parts[1] = 'k2';
    const tampered = parts.join(':');

    assert.throws(
      () => decryptSecret(tampered),
      (err: any) => {
        assert.ok(err instanceof SecretBoxError);
        assert.equal(err.code, 'ERR_AUTHENTICATION_FAILED');
        return true;
      }
    );
  });

  test('Wrong Key: Decryption fails when key is unknown or different', () => {
    const encrypted = encryptSecret('payload');

    // Create a new isolated box with a completely different key
    const otherBox = new SecretBox();
    const wrongKey = crypto.randomBytes(32).toString('base64');
    otherBox.setKeyRing({ k1: wrongKey });

    assert.throws(
      () => otherBox.decrypt(encrypted),
      (err: any) => {
        assert.ok(err instanceof SecretBoxError);
        assert.equal(err.code, 'ERR_AUTHENTICATION_FAILED');
        return true;
      }
    );
  });

  test('Key Rotation: Decrypts with legacy key and re-encrypts under active key', () => {
    // Encrypt with k1
    const originalText = 'my-important-token';
    const encWithK1 = encryptSecret(originalText);
    assert.ok(encWithK1.startsWith('v1:k1:'));

    // Reconfigure keyring: k1 (historical), k2 (active)
    secretBox.setKeyRing(
      {
        k1: testKey1B64,
        k2: testKey2B64,
      },
      'k2'
    );

    assert.equal(secretBox.getActiveKeyId(), 'k2');

    // Decrypt must still succeed on k1 ciphertext
    assert.equal(decryptSecret(encWithK1), originalText);

    // Rotate the ciphertext to k2
    const rotated = rotateSecret(encWithK1, 'k2');
    assert.ok(rotated.startsWith('v1:k2:'));
    assert.notEqual(rotated, encWithK1);

    // Rotated ciphertext decrypts to original
    assert.equal(decryptSecret(rotated), originalText);

    // Rotating an already-rotated ciphertext is a no-op
    const reRotated = rotateSecret(rotated, 'k2');
    assert.equal(reRotated, rotated);
  });

  test('Legacy Plaintext Detection: Passthrough when fallback enabled, fails when disabled', () => {
    const rawPlaintextKey = 'sk-legacy-unencrypted-plain-text';

    assert.equal(isSecretEncrypted(rawPlaintextKey), false);

    // Passthrough enabled by default
    const resultFallback = decryptSecret(rawPlaintextKey, { allowPlaintextFallback: true });
    assert.equal(resultFallback, rawPlaintextKey);

    // Strict mode throws when non-encrypted input is provided
    assert.throws(
      () => decryptSecret(rawPlaintextKey, { allowPlaintextFallback: false }),
      (err: any) => {
        assert.ok(err instanceof SecretBoxError);
        assert.equal(err.code, 'ERR_NOT_ENCRYPTED');
        return true;
      }
    );

    // Rotating legacy plaintext encrypts it into a valid envelope
    const rotated = rotateSecret(rawPlaintextKey);
    assert.ok(isSecretEncrypted(rotated));
    assert.equal(decryptSecret(rotated), rawPlaintextKey);
  });

  test('Fails closed in production when key is missing', () => {
    const prodBox = new SecretBox();
    process.env.NODE_ENV = 'production';
    delete process.env.VIBE_DATA_KEY;
    delete process.env.VIBE_DATA_KEYS;

    assert.throws(
      () => prodBox.initializeFromEnv(),
      (err: any) => {
        assert.ok(err instanceof SecretBoxError);
        assert.equal(err.code, 'ERR_PRODUCTION_KEY_MISSING');
        return true;
      }
    );
  });

  test('Never leaks plaintext in error messages', () => {
    const superSecretKey = 'SUPER_SECRET_TOKEN_DO_NOT_LEAK_IN_LOGS';
    const encrypted = encryptSecret(superSecretKey);

    // Deliberately corrupt the ciphertext to trigger error
    const corrupted = encrypted.slice(0, -6) + 'XXXXXX';

    try {
      decryptSecret(corrupted);
      assert.fail('Should have thrown');
    } catch (err: any) {
      assert.ok(err instanceof SecretBoxError);
      assert.ok(!err.message.includes(superSecretKey), 'Error message must not leak plaintext');
      assert.ok(!JSON.stringify(err).includes(superSecretKey), 'Serialized error must not leak plaintext');
    }
  });

  test('Constant-time comparison evaluates string equality safely', () => {
    assert.equal(SecretBox.constantTimeCompare('secretToken123', 'secretToken123'), true);
    assert.equal(SecretBox.constantTimeCompare('secretToken123', 'secretToken124'), false);
    assert.equal(SecretBox.constantTimeCompare('short', 'longer-token-string'), false);
  });

  test('Key Generator creates valid 32-byte base64 keys', () => {
    const { keyId, base64Key, fullEnvValue } = SecretBox.generateKey('prod-k1');
    assert.equal(keyId, 'prod-k1');
    assert.ok(fullEnvValue.startsWith('prod-k1:'));

    const buffer = Buffer.from(base64Key, 'base64');
    assert.equal(buffer.length, 32);
  });
});

// ============================================================================
// DATA RETENTION & PII REDACTION TEST SUITE
// ============================================================================

test.describe('Data Retention & PII Redaction Engine', () => {
  test('Retention Config defaults: 180 days messages, 365 days audit, 30 days suggestions', () => {
    const config = getRetentionConfig({});
    assert.equal(config.messagesDays, DEFAULT_RETENTION_DAYS.messagesDays);
    assert.equal(config.auditLogsDays, DEFAULT_RETENTION_DAYS.auditLogsDays);
    assert.equal(config.suggestionsDays, DEFAULT_RETENTION_DAYS.suggestionsDays);
  });

  test('Retention Config parses environment overrides accurately', () => {
    const config = getRetentionConfig({
      RETENTION_DAYS_MESSAGES: '90',
      RETENTION_DAYS_AUDIT: '180',
      RETENTION_DAYS_SUGGESTIONS: '14',
    });
    assert.equal(config.messagesDays, 90);
    assert.equal(config.auditLogsDays, 180);
    assert.equal(config.suggestionsDays, 14);
  });

  test('Retention Config ignores negative or non-numeric values and falls back safely', () => {
    const config = getRetentionConfig({
      RETENTION_DAYS_MESSAGES: '-5',
      RETENTION_DAYS_AUDIT: 'not-a-number',
      RETENTION_DAYS_SUGGESTIONS: '0',
    });
    assert.equal(config.messagesDays, 180);
    assert.equal(config.auditLogsDays, 365);
    assert.equal(config.suggestionsDays, 30);
  });

  test('calculateRetentionCutoffs calculates accurate boundary dates', () => {
    const ref = new Date('2026-11-07T12:00:00Z');
    const cutoffs = calculateRetentionCutoffs(ref, {
      messagesDays: 10,
      auditLogsDays: 30,
      suggestionsDays: 5,
    });

    const expectedMessages = new Date('2026-10-28T12:00:00Z');
    const expectedAudit = new Date('2026-10-08T12:00:00Z');
    const expectedSuggestions = new Date('2026-11-02T12:00:00Z');

    assert.equal(cutoffs.messagesCutoff.toISOString(), expectedMessages.toISOString());
    assert.equal(cutoffs.auditLogsCutoff.toISOString(), expectedAudit.toISOString());
    assert.equal(cutoffs.suggestionsCutoff.toISOString(), expectedSuggestions.toISOString());

    const isoCutoffs = calculateRetentionCutoffsIso(ref, {
      messagesDays: 10,
      auditLogsDays: 30,
      suggestionsDays: 5,
    });
    assert.equal(isoCutoffs.messagesCutoffIso, expectedMessages.toISOString());
  });

  test('isExpired detects timestamps older than cutoff', () => {
    const cutoff = new Date('2026-06-01T00:00:00Z');

    assert.equal(isExpired('2026-05-31T23:59:59Z', cutoff), true);
    assert.equal(isExpired('2026-06-01T00:00:01Z', cutoff), false);
    assert.equal(isExpired(null, cutoff), false);
    assert.equal(isExpired('invalid-date', cutoff), false);
  });

  test('filterExpiredMessages partitions records correctly', () => {
    const cutoff = new Date('2026-05-11T12:00:00Z');
    const mockMessages = [
      { id: '1', text: 'old message', timestamp: '2026-01-01T00:00:00Z' },
      { id: '2', text: 'recent message', timestamp: '2026-06-01T00:00:00Z' },
      { id: '3', text: 'boundary message', timestamp: '2026-05-11T12:00:01Z' },
    ];

    const result = filterExpiredMessages(mockMessages, cutoff);
    assert.equal(result.expired.length, 1);
    assert.equal(result.expired[0].id, '1');
    assert.equal(result.retained.length, 2);
    assert.equal(result.retained[0].id, '2');
    assert.equal(result.retained[1].id, '3');
  });

  test('filterExpiredAuditLogs partitions records correctly', () => {
    const cutoff = new Date('2026-01-01T00:00:00Z');
    const logs = [
      { id: 'l1', action: 'message_sent', created_at: '2025-12-31T23:59:59Z' },
      { id: 'l2', action: 'message_queued', created_at: '2026-01-02T00:00:00Z' },
    ];

    const result = filterExpiredAuditLogs(logs, cutoff);
    assert.equal(result.expired.length, 1);
    assert.equal(result.expired[0].id, 'l1');
    assert.equal(result.retained.length, 1);
    assert.equal(result.retained[0].id, 'l2');
  });

  test('filterExpiredSuggestions partitions records correctly', () => {
    const cutoff = new Date('2026-10-08T00:00:00Z');
    const suggestions = [
      { id: 's1', options: [], created_at: '2026-09-01T00:00:00Z' },
      { id: 's2', options: [], created_at: '2026-11-01T00:00:00Z' },
    ];

    const result = filterExpiredSuggestions(suggestions, cutoff);
    assert.equal(result.expired.length, 1);
    assert.equal(result.expired[0].id, 's1');
    assert.equal(result.retained.length, 1);
    assert.equal(result.retained[0].id, 's2');
  });

  test('PII Redaction: Redacts phone numbers across international formats', () => {
    const inputs = [
      'Call me at +1 (555) 123-4567 later',
      'My number is +91 9876543210 please text',
      'Contact desk on (555) 000-1111 immediately',
      'Call 123-456-7890 anytime',
    ];

    for (const input of inputs) {
      const redacted = redactPii(input);
      assert.ok(redacted.includes('[REDACTED_PHONE]'), `Expected phone redaction in '${input}'`);
      assert.ok(!redacted.includes('9876543210'));
      assert.ok(!redacted.includes('123-456-7890'));
    }
  });

  test('PII Redaction: Preserves normal numbers that are not phone numbers', () => {
    const text = 'Year 2026 has 365 days and 12 months with 100 items';
    const redacted = redactPii(text);
    assert.equal(redacted, text, 'Normal numbers must not be redacted as phones');
  });

  test('PII Redaction: Redacts email addresses', () => {
    const text = 'Send reports to maya.vibe+test@domain.co.uk or admin@vibe.ai';
    const redacted = redactPii(text);

    assert.ok(!redacted.includes('maya.vibe'));
    assert.ok(!redacted.includes('admin@vibe.ai'));
    assert.equal(redacted, 'Send reports to [REDACTED_EMAIL] or [REDACTED_EMAIL]');
  });

  test('PII Redaction: Redacts social handles and profile links', () => {
    const text = 'Ping me at @maya_vibe or visit instagram.com/maya_vibe or t.me/sam_bestie';
    const redacted = redactPii(text);

    assert.ok(!redacted.includes('@maya_vibe'));
    assert.ok(!redacted.includes('instagram.com/maya_vibe'));
    assert.ok(!redacted.includes('t.me/sam_bestie'));
    assert.ok(redacted.includes('@[REDACTED_HANDLE]'));
    assert.ok(redacted.includes('[REDACTED_LINK]'));
  });

  test('PII Redaction: Redacts API keys and bearer tokens', () => {
    const text = 'Header: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9 and sk-ant-api03-abcdef1234567890abcdef123';
    const redacted = redactPii(text);

    assert.ok(!redacted.includes('sk-ant-api03'));
    assert.ok(!redacted.includes('eyJhbGciOiJIUzI1Ni'));
    assert.ok(redacted.includes('[REDACTED_SECRET]'));
  });

  test('redactPiiObject sanitizes nested structures and sensitive keys', () => {
    const input = {
      user: {
        name: 'Maya',
        contact: '+1 555-987-6543',
        email: 'maya@example.com',
        social: '@maya_vibe',
      },
      apiKey: 'secret-token-12345',
      tags: ['friend', 'phone: 9876543210'],
    };

    const sanitized = redactPiiObject(input) as any;
    assert.equal(sanitized.user.name, 'Maya');
    assert.equal(sanitized.user.contact, '[REDACTED_PHONE]');
    assert.equal(sanitized.user.email, '[REDACTED_EMAIL]');
    assert.equal(sanitized.user.social, '@[REDACTED_HANDLE]');
    assert.equal(sanitized.apiKey, '[REDACTED_SECRET]');
    assert.ok(sanitized.tags[1].includes('[REDACTED_PHONE]'));
  });

  test('createSanitizedAuditPreview redacts and truncates cleanly', () => {
    const preview = createSanitizedAuditPreview('Hey @maya_vibe call me on +1 555-123-4567 about the plans tonight for dinner', 40);
    assert.ok(preview.length <= 40);
    assert.ok(preview.endsWith('...'));
    assert.ok(!preview.includes('555-123-4567'));
    assert.ok(!preview.includes('@maya_vibe'));
  });
});
