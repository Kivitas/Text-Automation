import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { IncomingMessage } from 'http';
import { logger } from '../utils/logger';
import { wsTicketManager } from '../utils/wsTicket';

/**
 * Constant-time string comparison using crypto.timingSafeEqual.
 * Mitigates timing side-channel attacks during API key verification.
 */
export function timingSafeCompare(candidate: string, expected: string): boolean {
  const candidateBuf = Buffer.from(candidate);
  const expectedBuf = Buffer.from(expected);

  if (candidateBuf.length !== expectedBuf.length) {
    // Perform dummy comparison to keep constant-time characteristics
    crypto.timingSafeEqual(expectedBuf, expectedBuf);
    return false;
  }
  return crypto.timingSafeEqual(candidateBuf, expectedBuf);
}

/**
 * Extracts bearer token or api key from headers.
 */
export function extractTokenFromHeaders(
  headers: Record<string, string | string[] | undefined>
): string | null {
  const xApiKey = headers['x-vibe-api-key'];
  if (typeof xApiKey === 'string' && xApiKey.trim()) {
    return xApiKey.trim();
  }
  if (Array.isArray(xApiKey) && xApiKey[0]?.trim()) {
    return xApiKey[0].trim();
  }

  const authHeader = headers['authorization'];
  const authStr = Array.isArray(authHeader) ? authHeader[0] : authHeader;
  if (typeof authStr === 'string' && authStr.trim()) {
    if (authStr.toLowerCase().startsWith('bearer ')) {
      return authStr.slice(7).trim();
    }
    return authStr.trim();
  }

  return null;
}

/**
 * Enforces API key check in production at startup.
 * If NODE_ENV === 'production' and VIBE_API_KEY is unset, logs and terminates process.
 */
export function assertAuthConfig(): void {
  const isProduction = process.env.NODE_ENV === 'production';
  const apiKey = process.env.VIBE_API_KEY?.trim();

  if (isProduction && !apiKey) {
    logger.error('[Auth] Fatal: NODE_ENV is production but VIBE_API_KEY is not set. Refusing to start (fail-closed).');
    process.exit(1);
  }
}

/**
 * Evaluates whether an origin is allowed based on ALLOWED_ORIGINS and defaults.
 * Protects against Cross-Site WebSocket Hijacking (CSWSH) and unauthorized browser requests.
 */
export function isAllowedOrigin(origin?: string): boolean {
  if (!origin || typeof origin !== 'string') return false;

  const normalized = origin.trim().replace(/\/$/, '');

  const defaultAllowedOrigins = [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:3000',
    'http://127.0.0.1:3000',
  ];

  const envAllowed = process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean)
    : [];

  const allowedOrigins = [...new Set([...defaultAllowedOrigins, ...envAllowed])];

  if (allowedOrigins.includes(normalized)) {
    return true;
  }

  // Allow Cloudflare Pages deployments strictly for the configured project (or dev/test if unset)
  const cfProject = process.env.CF_PAGES_PROJECT_NAME?.trim();
  if (cfProject) {
    const escaped = cfProject.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const projectRegex = new RegExp(`^https:\\/\\/([a-zA-Z0-9-]+\\.)?${escaped}\\.pages\\.dev$`);
    if (projectRegex.test(normalized)) {
      return true;
    }
  } else if (process.env.NODE_ENV !== 'production') {
    if (/^https:\/\/[a-zA-Z0-9-]+\.pages\.dev$/.test(normalized)) {
      return true;
    }
  }

  return false;
}

/**
 * Express Authentication Middleware.
 * Enforces VIBE_API_KEY when configured. Fail-closed in production if key is missing.
 * Exempts GET /api/health.
 */
export function authMiddleware(req: Request, res: Response, next: NextFunction): void {
  const isProduction = process.env.NODE_ENV === 'production';
  const apiKey = process.env.VIBE_API_KEY?.trim();

  // If in production and API key is missing, fail-closed
  if (isProduction && !apiKey) {
    res.status(500).json({
      success: false,
      error: 'Server misconfiguration: VIBE_API_KEY must be set in production mode',
    });
    return;
  }

  // If no API key configured and in dev/test, run in open mode
  if (!apiKey) {
    return next();
  }

  // Exempt GET /api/health
  const normalizedPath = req.originalUrl ? req.originalUrl.split('?')[0] : req.path;
  if (req.method === 'GET' && (normalizedPath === '/api/health' || req.path === '/health')) {
    return next();
  }

  // TODO: Cloudflare Access JWT Assertion verification (Cf-Access-Jwt-Assertion).
  // If env CF_ACCESS_AUD and CF_ACCESS_TEAM_DOMAIN are set, verify the JWT assertion
  // against https://<team-domain>.cloudflareaccess.com/cdn-cgi/access/certs using 'jose'
  // once the 'jose' dependency is approved and added to backend/package.json.

  const providedKey = extractTokenFromHeaders(req.headers);

  if (!providedKey || !timingSafeCompare(providedKey, apiKey)) {
    res.status(401).json({
      success: false,
      error: 'Unauthorized: Valid API key required',
    });
    return;
  }

  next();
}

/**
 * Validates WebSocket connection handshake requests.
 * 1. CSWSH Protection: Enforces Origin check against ALLOWED_ORIGINS.
 *    No-origin is allowed ONLY for non-browser clients when authenticated.
 * 2. Ephemeral Single-Use Ticket: Consumes ?ticket=<ticket> (deleted on first verification).
 * 3. Legacy Token/Header Gating: ?token=<key> and headers are ONLY allowed when
 *    WS_ALLOW_LEGACY_TOKEN === 'true' or NODE_ENV !== 'production' (logs deprecation warning).
 * 4. Fail-closed if NODE_ENV === 'production' and VIBE_API_KEY is unset.
 */
export function verifyWsAuth(req: IncomingMessage): boolean {
  const isProduction = process.env.NODE_ENV === 'production';
  const apiKey = process.env.VIBE_API_KEY?.trim();

  // 1. Origin Check (Cross-Site WebSocket Hijacking Protection)
  const originHeader = req.headers['origin'];
  const origin = Array.isArray(originHeader) ? originHeader[0] : originHeader;

  if (origin) {
    if (!isAllowedOrigin(origin)) {
      logger.warn(`[WS Auth] Rejected WebSocket connection: Unauthorized origin "${logger.sanitizeUrl(origin)}"`);
      return false;
    }
  }
  // Note: If no origin header is present, it is a non-browser client. Allowed ONLY when authenticated below.

  // 2. Fail-closed in production if VIBE_API_KEY is unset
  if (isProduction && !apiKey) {
    logger.warn('[WS Auth] Rejected WebSocket connection: VIBE_API_KEY is unset in production');
    return false;
  }

  // 3. Extract query parameters from URL
  let ticketParam: string | null = null;
  let tokenParam: string | null = null;

  if (req.url) {
    try {
      const parsedUrl = new URL(req.url, 'http://localhost');
      ticketParam = parsedUrl.searchParams.get('ticket');
      tokenParam = parsedUrl.searchParams.get('token');
    } catch {
      const ticketMatch = req.url.match(/[?&]ticket=([^&]+)/);
      if (ticketMatch) {
        ticketParam = decodeURIComponent(ticketMatch[1]);
      }
      const tokenMatch = req.url.match(/[?&]token=([^&]+)/);
      if (tokenMatch) {
        tokenParam = decodeURIComponent(tokenMatch[1]);
      }
    }
  }

  // 4. Validate and consume ephemeral single-use ticket (?ticket=<ticket>)
  if (ticketParam) {
    const forwardedFor = req.headers['x-forwarded-for'];
    const forwardedIp = typeof forwardedFor === 'string' ? forwardedFor.split(',')[0].trim() : undefined;
    const clientIp = forwardedIp || req.socket?.remoteAddress;
    const isValid = wsTicketManager.consumeTicket(ticketParam.trim(), clientIp);
    if (isValid) {
      return true;
    }
    logger.warn('[WS Auth] Rejected WebSocket connection: Invalid, IP-mismatched, or expired ticket');
    return false;
  }

  // 5. Legacy Token / Header Auth Gating
  const allowLegacy = process.env.WS_ALLOW_LEGACY_TOKEN === 'true' || !isProduction;
  const headerToken = extractTokenFromHeaders(req.headers);

  // If in production and legacy token is disabled, reject any attempt to use token param or headers
  if (!allowLegacy && (tokenParam || headerToken)) {
    logger.warn(
      `[WS Auth] Rejected WebSocket connection: Legacy token/header authentication is disabled in production. Use POST /api/auth/ws-ticket and ?ticket=<ticket>`
    );
    return false;
  }

  // If legacy auth is allowed and apiKey is configured, check token query param or headers
  if (allowLegacy && apiKey) {
    if (tokenParam && timingSafeCompare(tokenParam.trim(), apiKey)) {
      logger.warn(
        '[WS Auth] Deprecated: Authenticating WebSocket via ?token= query parameter is deprecated. Migrate to ephemeral tickets (?ticket=).'
      );
      return true;
    }

    if (headerToken && timingSafeCompare(headerToken, apiKey)) {
      logger.warn(
        '[WS Auth] Deprecated: Authenticating WebSocket via headers is deprecated. Migrate to ephemeral tickets (?ticket=).'
      );
      return true;
    }
  }

  // 6. Open mode in dev/test when no API key is configured
  if (!apiKey && !isProduction) {
    return true;
  }

  // TODO: Cloudflare Access JWT Assertion verification (Cf-Access-Jwt-Assertion).
  // When 'jose' dependency is approved and added to package.json, verify JWT signature
  // using CF_ACCESS_AUD and CF_ACCESS_TEAM_DOMAIN.

  return false;
}
