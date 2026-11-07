/**
 * Data Retention & PII Sanitization Engine
 *
 * Provides pure, decoupled business logic for:
 * 1. Computing data retention cutoffs and identifying expired records for
 *    messages, audit logs, and AI suggestions.
 * 2. Scrubbing and redacting Personally Identifiable Information (PII)
 *    such as phone numbers, emails, social handles, and sensitive secrets
 *    prior to writing to audit logs or telemetry.
 */

export interface RetentionConfig {
  messagesDays: number;
  auditLogsDays: number;
  suggestionsDays: number;
}

export interface RetentionCutoffs {
  messagesCutoff: Date;
  auditLogsCutoff: Date;
  suggestionsCutoff: Date;
}

export interface RetentionCutoffsIso {
  messagesCutoffIso: string;
  auditLogsCutoffIso: string;
  suggestionsCutoffIso: string;
}

export interface PartitionResult<T> {
  retained: T[];
  expired: T[];
}

export const DEFAULT_RETENTION_DAYS: RetentionConfig = {
  messagesDays: 180, // 6 months
  auditLogsDays: 365, // 1 year
  suggestionsDays: 30, // 1 month
};

/**
 * Reads retention policy window configuration from environment variables
 * with safe fallbacks.
 */
export function getRetentionConfig(env: NodeJS.ProcessEnv = process.env): RetentionConfig {
  const parseDays = (val: string | undefined, defaultVal: number): number => {
    if (!val) return defaultVal;
    const num = parseInt(val, 10);
    return Number.isFinite(num) && num > 0 ? num : defaultVal;
  };

  return {
    messagesDays: parseDays(env.RETENTION_DAYS_MESSAGES, DEFAULT_RETENTION_DAYS.messagesDays),
    auditLogsDays: parseDays(env.RETENTION_DAYS_AUDIT, DEFAULT_RETENTION_DAYS.auditLogsDays),
    suggestionsDays: parseDays(env.RETENTION_DAYS_SUGGESTIONS, DEFAULT_RETENTION_DAYS.suggestionsDays),
  };
}

/**
 * Calculates cutoff Date objects based on a reference time (default: current time).
 * Any record strictly older than (less than) the cutoff Date is considered expired.
 */
export function calculateRetentionCutoffs(
  referenceDate: Date = new Date(),
  config: Partial<RetentionConfig> = {}
): RetentionCutoffs {
  const finalConfig: RetentionConfig = {
    ...getRetentionConfig(),
    ...config,
  };

  const computeCutoff = (days: number): Date => {
    const cutoff = new Date(referenceDate.getTime());
    cutoff.setUTCDate(cutoff.getUTCDate() - days);
    return cutoff;
  };

  return {
    messagesCutoff: computeCutoff(finalConfig.messagesDays),
    auditLogsCutoff: computeCutoff(finalConfig.auditLogsDays),
    suggestionsCutoff: computeCutoff(finalConfig.suggestionsDays),
  };
}

/**
 * Calculates retention cutoffs formatted as ISO 8601 strings for SQL or database queries.
 */
export function calculateRetentionCutoffsIso(
  referenceDate: Date = new Date(),
  config: Partial<RetentionConfig> = {}
): RetentionCutoffsIso {
  const cutoffs = calculateRetentionCutoffs(referenceDate, config);
  return {
    messagesCutoffIso: cutoffs.messagesCutoff.toISOString(),
    auditLogsCutoffIso: cutoffs.auditLogsCutoff.toISOString(),
    suggestionsCutoffIso: cutoffs.suggestionsCutoff.toISOString(),
  };
}

/**
 * Checks if a given timestamp is strictly older than the specified cutoff.
 */
export function isExpired(
  timestamp: string | Date | number | undefined | null,
  cutoff: Date | string | number
): boolean {
  if (!timestamp) return false;
  const timeMs = new Date(timestamp).getTime();
  const cutoffMs = new Date(cutoff).getTime();

  if (Number.isNaN(timeMs) || Number.isNaN(cutoffMs)) {
    return false;
  }

  return timeMs < cutoffMs;
}

/**
 * Resolves an item's date timestamp from common field names.
 */
function extractRecordDate(record: any): string | Date | number | null {
  if (!record || typeof record !== 'object') return null;
  return record.timestamp || record.created_at || record.createdAt || record.detected_at || record.detectedAt || null;
}

/**
 * Generic pure partitioner separating records into retained vs expired buckets.
 */
export function partitionRecordsByCutoff<T>(
  records: T[],
  cutoff: Date | string | number,
  timestampExtractor: (item: T) => string | Date | number | null = extractRecordDate
): PartitionResult<T> {
  const retained: T[] = [];
  const expired: T[] = [];

  for (const record of records) {
    const ts = timestampExtractor(record);
    if (ts && isExpired(ts, cutoff)) {
      expired.push(record);
    } else {
      retained.push(record);
    }
  }

  return { retained, expired };
}

/**
 * Filters message records against the messages retention window.
 */
export function filterExpiredMessages<T extends { timestamp?: string; created_at?: string; createdAt?: string }>(
  messages: T[],
  cutoffDate?: Date
): PartitionResult<T> {
  const cutoff = cutoffDate || calculateRetentionCutoffs().messagesCutoff;
  return partitionRecordsByCutoff(messages, cutoff);
}

/**
 * Filters audit log entries against the audit retention window.
 */
export function filterExpiredAuditLogs<T extends { timestamp?: string; created_at?: string; createdAt?: string }>(
  logs: T[],
  cutoffDate?: Date
): PartitionResult<T> {
  const cutoff = cutoffDate || calculateRetentionCutoffs().auditLogsCutoff;
  return partitionRecordsByCutoff(logs, cutoff);
}

/**
 * Filters AI suggestions against the suggestions retention window.
 */
export function filterExpiredSuggestions<T extends { created_at?: string; createdAt?: string }>(
  suggestions: T[],
  cutoffDate?: Date
): PartitionResult<T> {
  const cutoff = cutoffDate || calculateRetentionCutoffs().suggestionsCutoff;
  return partitionRecordsByCutoff(suggestions, cutoff);
}

// ============================================================================
// PII REDACTION ENGINE
// ============================================================================

/**
 * Regular expressions for detecting sensitive third-party PII.
 */
// International / domestic phone numbers (with country codes, parentheses, dashes, spaces)
const PHONE_REGEX = /(?:(?:\+|00)\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?)?\d{3,5}[\s.-]?\d{3,5}\b/g;

// Standard email address RFC 5322 compatible
const EMAIL_REGEX = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;

// Social handles (e.g., @maya_vibe, @john.doe, @user123)
const HANDLE_REGEX = /(?<=^|[\s,;:(])@[a-zA-Z0-9_]{2,30}\b/g;

// Web links to profiles (instagram.com, t.me, wa.me, etc.)
const PROFILE_URL_REGEX = /\b(?:https?:\/\/)?(?:www\.)?(?:instagram\.com\/|t\.me\/|wa\.me\/|twitter\.com\/|x\.com\/)[a-zA-Z0-9_.]+\b/gi;

// Sensitive tokens & API keys (e.g., Bearer tokens, OpenAI/Anthropic/Gemini keys)
const TOKEN_REGEX = /\b(?:sk-[a-zA-Z0-9_-]{15,}|AIzaSy[a-zA-Z0-9_-]{33}|Bearer\s+[a-zA-Z0-9._-]{20,})\b/gi;

/**
 * Redacts Personally Identifiable Information (phone numbers, emails, handles, tokens)
 * from a raw text string, replacing matches with sanitized placeholders.
 */
export function redactPii(text: string): string {
  if (!text || typeof text !== 'string') {
    return text;
  }

  return text
    .replace(TOKEN_REGEX, '[REDACTED_SECRET]')
    .replace(EMAIL_REGEX, '[REDACTED_EMAIL]')
    .replace(PROFILE_URL_REGEX, '[REDACTED_LINK]')
    .replace(HANDLE_REGEX, '@[REDACTED_HANDLE]')
    .replace(PHONE_REGEX, (match) => {
      // Avoid false positive on simple short digits (e.g., "in 2026", "page 12", "id 100")
      const digitsOnly = match.replace(/\D/g, '');
      if (digitsOnly.length >= 7 && digitsOnly.length <= 15) {
        return '[REDACTED_PHONE]';
      }
      return match;
    });
}

/**
 * Recursively redacts PII across structured JSON objects and arrays.
 * Commonly used when logging audit event metadata.
 */
export function redactPiiObject<T>(input: T): T {
  if (input === null || input === undefined) {
    return input;
  }

  if (typeof input === 'string') {
    return redactPii(input) as unknown as T;
  }

  if (Array.isArray(input)) {
    return input.map((item) => redactPiiObject(item)) as unknown as T;
  }

  if (typeof input === 'object') {
    const sanitized: Record<string, any> = {};
    for (const [key, value] of Object.entries(input)) {
      // Redact completely if key itself indicates an auth secret or credential
      if (/^(password|secret|token|api_?key|auth|bearer|cookie|private_?key)$/i.test(key)) {
        sanitized[key] = '[REDACTED_SECRET]';
      } else {
        sanitized[key] = redactPiiObject(value);
      }
    }
    return sanitized as T;
  }

  return input;
}

/**
 * Creates a safe, truncated, and PII-sanitized preview of a message for audit logs.
 */
export function createSanitizedAuditPreview(text: string, maxLength: number = 80): string {
  if (!text || typeof text !== 'string') return '';
  const sanitized = redactPii(text.trim());
  if (sanitized.length <= maxLength) {
    return sanitized;
  }
  return `${sanitized.slice(0, maxLength - 3)}...`;
}
