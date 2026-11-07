/**
 * Structured Redacting Logger (Pino-compatible JSON format)
 * Automatically sanitizes query parameters, auth headers, and sensitive tokens
 * to ensure zero secret leakage in logs.
 */

const SENSITIVE_PARAM_REGEX = /([?&](?:ticket|token|apiKey|api_key|key|secret|auth|authorization|password|bearer|access_token|refresh_token)=)([^&]*)/gi;
const SENSITIVE_KEY_REGEX = /^(ticket|ws_ticket|wsticket|token|apikey|api_key|key|secret|password|authorization|x-vibe-api-key|cookie|set-cookie|bearer|private_key|privatekey)$/i;

/**
 * Strips sensitive query parameter values from URLs or path strings.
 */
export function sanitizeUrl(urlStr: string): string {
  if (!urlStr || typeof urlStr !== 'string') return urlStr;
  return urlStr.replace(SENSITIVE_PARAM_REGEX, '$1[REDACTED]');
}

/**
 * Redacts sensitive HTTP header values.
 */
export function sanitizeHeaders(headers: Record<string, unknown>): Record<string, unknown> {
  const sanitized: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(headers)) {
    if (SENSITIVE_KEY_REGEX.test(key)) {
      sanitized[key] = '[REDACTED]';
    } else {
      sanitized[key] = val;
    }
  }
  return sanitized;
}

/**
 * Recursively redacts sensitive keys from objects and arrays.
 */
export function sanitizeData(data: unknown): unknown {
  if (data === null || data === undefined) return data;
  if (typeof data === 'string') {
    return sanitizeUrl(data);
  }
  if (Array.isArray(data)) {
    return data.map((item) => sanitizeData(item));
  }
  if (typeof data === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(data as Record<string, unknown>)) {
      if (SENSITIVE_KEY_REGEX.test(k)) {
        out[k] = '[REDACTED]';
      } else if (typeof v === 'string') {
        out[k] = sanitizeUrl(v);
      } else if (typeof v === 'object' && v !== null) {
        out[k] = sanitizeData(v);
      } else {
        out[k] = v;
      }
    }
    return out;
  }
  return data;
}

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_WEIGHTS: Record<LogLevel, number> = {
  debug: 20,
  info: 30,
  warn: 40,
  error: 50,
};

class StructuredLogger {
  private minLevel: LogLevel;

  constructor() {
    const envLevel = (process.env.LOG_LEVEL || 'info').toLowerCase() as LogLevel;
    this.minLevel = LEVEL_WEIGHTS[envLevel] !== undefined ? envLevel : 'info';
  }

  private emit(level: LogLevel, msg: string, context?: Record<string, unknown>): void {
    if (LEVEL_WEIGHTS[level] < LEVEL_WEIGHTS[this.minLevel]) {
      return;
    }

    const sanitizedMsg = sanitizeUrl(msg);
    const sanitizedContext = context ? (sanitizeData(context) as Record<string, unknown>) : undefined;

    const entry: Record<string, unknown> = {
      level,
      levelValue: LEVEL_WEIGHTS[level],
      time: new Date().toISOString(),
      msg: sanitizedMsg,
    };

    if (sanitizedContext && Object.keys(sanitizedContext).length > 0) {
      entry.context = sanitizedContext;
    }

    const json = JSON.stringify(entry);

    if (level === 'error') {
      console.error(json);
    } else if (level === 'warn') {
      console.warn(json);
    } else {
      console.log(json);
    }
  }

  public debug(msg: string, context?: Record<string, unknown>): void {
    this.emit('debug', msg, context);
  }

  public info(msg: string, context?: Record<string, unknown>): void {
    this.emit('info', msg, context);
  }

  public warn(msg: string, context?: Record<string, unknown>): void {
    this.emit('warn', msg, context);
  }

  public error(msg: string, context?: Record<string, unknown>): void {
    this.emit('error', msg, context);
  }

  public sanitizeUrl(urlStr: string): string {
    return sanitizeUrl(urlStr);
  }

  public sanitizeHeaders(headers: Record<string, unknown>): Record<string, unknown> {
    return sanitizeHeaders(headers);
  }

  public sanitizeData(data: unknown): unknown {
    return sanitizeData(data);
  }
}

export const logger = new StructuredLogger();
