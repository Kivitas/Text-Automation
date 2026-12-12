import 'dotenv/config';
import crypto from 'node:crypto';

/**
 * SecretBox: AES-256-GCM Envelope Encryption Utility
 *
 * Provides authenticated envelope encryption for sensitive application secrets
 * (such as third-party AI provider API keys, session secrets, and credentials).
 *
 * Envelope Format:
 *   v1:<keyId>:<ivBase64>:<tagBase64>:<ciphertextBase64>
 *
 * Security Characteristics:
 * - Cipher: AES-256-GCM (Galois/Counter Mode)
 * - Key Length: 256 bits (32 bytes)
 * - Nonce/IV: 96 bits (12 bytes) cryptographically random per encryption
 * - Auth Tag: 128 bits (16 bytes) authentication tag verifying integrity + authenticity
 * - AAD: Authenticated Additional Data binds version and keyId ('v1:<keyId>')
 * - Fail-closed: Throws in production when key is missing or invalid
 * - Key Rotation: Multi-key keyring allows decrypting old keys while encrypting with active key
 * - Zero plaintext leakage: Sanitized errors prevent accidental key/plaintext exposure in logs
 */

export class SecretBoxError extends Error {
  public readonly code: string;

  constructor(message: string, code: string = 'ERR_SECRETBOX') {
    super(message);
    this.name = 'SecretBoxError';
    this.code = code;
    Object.setPrototypeOf(this, SecretBoxError.prototype);
  }
}

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH_BYTES = 12; // 96 bits recommended for GCM
const TAG_LENGTH_BYTES = 16; // 128 bits authentication tag
const KEY_LENGTH_BYTES = 32; // 256 bits key
const VERSION = 'v1';

// Base64 regex for IV, tag, and ciphertext validation
const BASE64_REGEX = /^[A-Za-z0-9+/=]+$/;
const ENVELOPE_REGEX = /^v1:([a-zA-Z0-9_-]+):([A-Za-z0-9+/=]+):([A-Za-z0-9+/=]+):([A-Za-z0-9+/=]+)$/;

export interface SecretBoxOptions {
  keyId?: string;
}

export interface DecryptOptions {
  /**
   * If true, strings not matching the secretBox envelope format are returned as-is.
   * Useful for seamless zero-downtime database migrations from plaintext keys.
   * Default: true.
   */
  allowPlaintextFallback?: boolean;
}

export interface KeyRingEntry {
  keyId: string;
  keyBuffer: Buffer;
}

class SecretBox {
  private activeKeyId: string = 'k1';
  private keyRing: Map<string, Buffer> = new Map();
  private isConfigured: boolean = false;

  constructor() {
    this.initializeFromEnv();
  }

  /**
   * Initialize or refresh keys from environment variables.
   * - VIBE_DATA_KEY: Primary 32-byte base64 encoded key (optional "keyid:base64" prefix)
   * - VIBE_DATA_KEY_ID: Default key identifier (defaults to "k1")
   * - VIBE_DATA_KEYS: Optional keyring for rotation (JSON or "k1:base64,k2:base64")
   */
  public initializeFromEnv(): void {
    this.keyRing.clear();
    this.activeKeyId = process.env.VIBE_DATA_KEY_ID?.trim() || 'k1';
    this.isConfigured = false;

    // 1. Load secondary/historical keys from VIBE_DATA_KEYS if present
    const envKeyring = process.env.VIBE_DATA_KEYS?.trim();
    if (envKeyring) {
      if (envKeyring.startsWith('{')) {
        try {
          const parsed = JSON.parse(envKeyring);
          for (const [kid, keyVal] of Object.entries(parsed)) {
            if (typeof keyVal === 'string') {
              this.registerKey(kid, keyVal);
            }
          }
        } catch {
          // Fall through if JSON parse fails
        }
      } else {
        const parts = envKeyring.split(',');
        for (const item of parts) {
          const [kid, keyVal] = item.split(':').map((s) => s.trim());
          if (kid && keyVal) {
            this.registerKey(kid, keyVal);
          }
        }
      }
    }

    // 2. Load primary key from VIBE_DATA_KEY
    const primaryKeyRaw = process.env.VIBE_DATA_KEY?.trim();
    if (primaryKeyRaw) {
      let keyId = this.activeKeyId;
      let keyVal = primaryKeyRaw;

      // Format could be "k2:<base64>"
      if (primaryKeyRaw.includes(':') && !primaryKeyRaw.startsWith('v1:')) {
        const colonIdx = primaryKeyRaw.indexOf(':');
        keyId = primaryKeyRaw.slice(0, colonIdx).trim();
        keyVal = primaryKeyRaw.slice(colonIdx + 1).trim();
        this.activeKeyId = keyId;
      }

      this.registerKey(keyId, keyVal);
      this.activeKeyId = keyId;
      this.isConfigured = true;
    }

    // 3. In production, fail closed immediately if no valid keys are present
    if (process.env.NODE_ENV === 'production' && !this.isConfigured) {
      throw new SecretBoxError(
        'SecretBox initialization failed: VIBE_DATA_KEY is missing or invalid in production.',
        'ERR_PRODUCTION_KEY_MISSING'
      );
    }
  }

  /**
   * Register a key in the internal keyring.
   */
  public registerKey(keyId: string, base64OrRawKey: string | Buffer): void {
    let keyBuffer: Buffer;

    if (Buffer.isBuffer(base64OrRawKey)) {
      keyBuffer = base64OrRawKey;
    } else {
      const cleanKey = base64OrRawKey.trim();
      // Try base64 decoding
      const decoded = Buffer.from(cleanKey, 'base64');
      if (decoded.length === KEY_LENGTH_BYTES) {
        keyBuffer = decoded;
      } else if (cleanKey.length === 64 && /^[0-9a-fA-F]+$/.test(cleanKey)) {
        // Hex representation fallback
        keyBuffer = Buffer.from(cleanKey, 'hex');
      } else {
        throw new SecretBoxError(
          `SecretBox key '${keyId}' must decode to exactly 32 bytes (got ${decoded.length} bytes).`,
          'ERR_INVALID_KEY_LENGTH'
        );
      }
    }

    if (keyBuffer.length !== KEY_LENGTH_BYTES) {
      throw new SecretBoxError(
        `SecretBox key '${keyId}' must be exactly 32 bytes (got ${keyBuffer.length} bytes).`,
        'ERR_INVALID_KEY_LENGTH'
      );
    }

    this.keyRing.set(keyId, keyBuffer);
    this.isConfigured = true;
  }

  /**
   * Set custom keyring programmatically (useful for tests and key rotation scripts).
   */
  public setKeyRing(keys: Record<string, string | Buffer>, activeKeyId?: string): void {
    this.keyRing.clear();
    for (const [id, key] of Object.entries(keys)) {
      this.registerKey(id, key);
    }
    if (activeKeyId) {
      if (!this.keyRing.has(activeKeyId)) {
        throw new SecretBoxError(
          `Active key ID '${activeKeyId}' not found in provided keyring.`,
          'ERR_ACTIVE_KEY_NOT_FOUND'
        );
      }
      this.activeKeyId = activeKeyId;
    } else if (Object.keys(keys).length > 0) {
      this.activeKeyId = Object.keys(keys)[0];
    }
  }

  /**
   * Reset internal keys and state.
   */
  public reset(): void {
    this.keyRing.clear();
    this.activeKeyId = 'k1';
    this.isConfigured = false;
  }

  /**
   * Check if a given string is formatted as an encrypted SecretBox envelope.
   */
  public isEncrypted(value: unknown): boolean {
    if (typeof value !== 'string') return false;
    if (!value.startsWith(`${VERSION}:`)) return false;
    return ENVELOPE_REGEX.test(value);
  }

  /**
   * Encrypt a plaintext string using AES-256-GCM.
   *
   * @param plaintext - The plaintext string to encrypt.
   * @param options - Encryption options (e.g., custom keyId).
   * @returns Formatted ciphertext envelope: v1:<keyId>:<iv>:<tag>:<ciphertext>
   */
  public encrypt(plaintext: string, options: SecretBoxOptions = {}): string {
    if (typeof plaintext !== 'string') {
      throw new SecretBoxError('Input plaintext must be a string.', 'ERR_INVALID_INPUT');
    }

    const keyId = options.keyId || this.activeKeyId;
    const key = this.keyRing.get(keyId);

    if (!key) {
      if (process.env.NODE_ENV === 'production') {
        throw new SecretBoxError(
          `Encryption failed: key '${keyId}' not found in production keyring.`,
          'ERR_KEY_NOT_FOUND'
        );
      }
      throw new SecretBoxError(
        `Encryption key '${keyId}' is not configured in SecretBox. Set VIBE_DATA_KEY.`,
        'ERR_KEY_NOT_FOUND'
      );
    }

    // Generate fresh random 96-bit (12-byte) initialization vector
    const iv = crypto.randomBytes(IV_LENGTH_BYTES);
    const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

    // Cryptographically bind version and keyId via Authenticated Additional Data (AAD)
    const aad = Buffer.from(`${VERSION}:${keyId}`, 'utf8');
    cipher.setAAD(aad);

    const plaintextBuffer = Buffer.from(plaintext, 'utf8');
    const ciphertext = Buffer.concat([cipher.update(plaintextBuffer), cipher.final()]);
    const tag = cipher.getAuthTag();

    const ivB64 = iv.toString('base64');
    const tagB64 = tag.toString('base64');
    const ciphertextB64 = ciphertext.toString('base64');

    return `${VERSION}:${keyId}:${ivB64}:${tagB64}:${ciphertextB64}`;
  }

  /**
   * Decrypt an encrypted envelope string.
   *
   * @param ciphertext - The encrypted envelope or legacy plaintext string.
   * @param options - Decryption options including plaintext fallback behavior.
   * @returns Decrypted plaintext string.
   */
  public decrypt(ciphertext: string, options: DecryptOptions = { allowPlaintextFallback: true }): string {
    if (typeof ciphertext !== 'string') {
      throw new SecretBoxError('Input ciphertext must be a string.', 'ERR_INVALID_INPUT');
    }

    // Check if input is an encrypted envelope
    if (!this.isEncrypted(ciphertext)) {
      if (options.allowPlaintextFallback ?? true) {
        return ciphertext;
      }
      throw new SecretBoxError(
        'Provided value is not a valid SecretBox envelope.',
        'ERR_NOT_ENCRYPTED'
      );
    }

    const match = ciphertext.match(ENVELOPE_REGEX);
    if (!match) {
      throw new SecretBoxError('Corrupted SecretBox envelope structure.', 'ERR_CORRUPT_ENVELOPE');
    }

    const [, keyId, ivB64, tagB64, ctB64] = match;
    const key = this.keyRing.get(keyId);

    if (!key) {
      throw new SecretBoxError(
        `Decryption failed: Unknown key identifier '${keyId}'. Key may need to be added to VIBE_DATA_KEYS.`,
        'ERR_KEY_NOT_FOUND'
      );
    }

    let iv: Buffer;
    let tag: Buffer;
    let ct: Buffer;

    try {
      iv = Buffer.from(ivB64, 'base64');
      tag = Buffer.from(tagB64, 'base64');
      ct = Buffer.from(ctB64, 'base64');
    } catch {
      throw new SecretBoxError('Failed to parse envelope base64 components.', 'ERR_BASE64_DECODE');
    }

    if (iv.length !== IV_LENGTH_BYTES || tag.length !== TAG_LENGTH_BYTES) {
      throw new SecretBoxError('Invalid IV or auth tag length in envelope.', 'ERR_INVALID_HEADER_LENGTH');
    }

    try {
      const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
      const aad = Buffer.from(`${VERSION}:${keyId}`, 'utf8');
      decipher.setAAD(aad);
      decipher.setAuthTag(tag);

      const decrypted = Buffer.concat([decipher.update(ct), decipher.final()]);
      return decrypted.toString('utf8');
    } catch (err: any) {
      // Never log plaintext or decipher details in error
      throw new SecretBoxError(
        'Decryption authentication failed: Data has been tampered with or incorrect key was used.',
        'ERR_AUTHENTICATION_FAILED'
      );
    }
  }

  /**
   * Re-encrypts an existing ciphertext envelope using a new active key.
   * If the input is already encrypted with the target key, it returns it unchanged.
   * If the input is legacy plaintext, it encrypts it with the target key.
   */
  public rotate(ciphertext: string, targetKeyId?: string): string {
    const targetId = targetKeyId || this.activeKeyId;

    if (this.isEncrypted(ciphertext)) {
      const match = ciphertext.match(ENVELOPE_REGEX);
      if (match && match[1] === targetId) {
        // Already encrypted under target key
        return ciphertext;
      }
    }

    // Decrypt (or passthrough legacy plaintext)
    const plaintext = this.decrypt(ciphertext, { allowPlaintextFallback: true });
    // Re-encrypt under target key
    return this.encrypt(plaintext, { keyId: targetId });
  }

  /**
   * Helper to generate a cryptographically strong 32-byte key formatted for VIBE_DATA_KEY.
   */
  public static generateKey(keyId: string = 'k1'): { keyId: string; base64Key: string; fullEnvValue: string } {
    const rawBytes = crypto.randomBytes(KEY_LENGTH_BYTES);
    const base64Key = rawBytes.toString('base64');
    return {
      keyId,
      base64Key,
      fullEnvValue: `${keyId}:${base64Key}`,
    };
  }

  /**
   * Constant-time string equality check to prevent timing attacks.
   */
  public static constantTimeCompare(a: string, b: string): boolean {
    const bufA = Buffer.from(a, 'utf8');
    const bufB = Buffer.from(b, 'utf8');
    if (bufA.length !== bufB.length) {
      return false;
    }
    return crypto.timingSafeEqual(bufA, bufB);
  }

  /**
   * Return the currently active key identifier.
   */
  public getActiveKeyId(): string {
    return this.activeKeyId;
  }

  /**
   * Returns list of configured key identifiers.
   */
  public getConfiguredKeyIds(): string[] {
    return Array.from(this.keyRing.keys());
  }
}

// Export singleton instance and utility methods
export const secretBox = new SecretBox();

export const encryptSecret = (plaintext: string, options?: SecretBoxOptions): string =>
  secretBox.encrypt(plaintext, options);

export const decryptSecret = (ciphertext: string, options?: DecryptOptions): string =>
  secretBox.decrypt(ciphertext, options);

export const isSecretEncrypted = (value: unknown): boolean =>
  secretBox.isEncrypted(value);

export const rotateSecret = (ciphertext: string, targetKeyId?: string): string =>
  secretBox.rotate(ciphertext, targetKeyId);

export { SecretBox };
