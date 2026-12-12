import { Request, Response, NextFunction } from 'express';
import { AI_PROVIDERS, CHAT_LIMITS } from '../../../shared/types';
import { isMaskedProviderKey, PROVIDER_MODEL_FIELDS, PROVIDER_SECRET_FIELDS } from '../utils/providerSettings';

export const ALLOWED_PLATFORMS = ['instagram', 'whatsapp', 'discord', 'telegram', 'custom'] as const;
export type AllowedPlatform = (typeof ALLOWED_PLATFORMS)[number];

export const ALLOWED_NAVIGATE_HOSTS = [
  'instagram.com',
  'www.instagram.com',
  'web.whatsapp.com',
  'discord.com',
  'app.discord.com',
  'web.telegram.org',
  'messenger.com',
  'www.messenger.com',
  'x.com',
  'twitter.com',
] as const;

export function isValidPlatform(val: unknown): val is AllowedPlatform {
  return typeof val === 'string' && (ALLOWED_PLATFORMS as readonly string[]).includes(val);
}

/**
 * Validates whether a hostname is a private, loopback, link-local, or local network address.
 * Hardened to catch 0.0.0.0, 127.*, 169.254.*, IPv6 loopback (::1, [::1]), IPv6 ULA (fc00::/7), etc.
 */
export function isPrivateOrLoopbackHost(host: string): boolean {
  if (!host) return true;
  let cleanHost = host.trim().toLowerCase();

  // Strip IPv6 brackets if present e.g. [::1] -> ::1
  if (cleanHost.startsWith('[') && cleanHost.endsWith(']')) {
    cleanHost = cleanHost.slice(1, -1).trim();
  }

  // Strip port if present in hostname (e.g. 127.0.0.1:8000)
  if (cleanHost.includes(':') && !cleanHost.includes('::') && /^[^:]+:\d+$/.test(cleanHost)) {
    cleanHost = cleanHost.split(':')[0];
  }

  // Exact names and loopbacks
  if (
    cleanHost === 'localhost' ||
    cleanHost === '0.0.0.0' ||
    cleanHost === '::' ||
    cleanHost === '::1' ||
    cleanHost === '0:0:0:0:0:0:0:1'
  ) {
    return true;
  }

  // IPv4 loopback & private ranges
  if (/^127\./.test(cleanHost)) return true; // 127.0.0.0/8
  if (/^169\.254\./.test(cleanHost)) return true; // 169.254.0.0/16 Link-local / Cloud metadata
  if (/^10\./.test(cleanHost)) return true; // 10.0.0.0/8
  if (/^192\.168\./.test(cleanHost)) return true; // 192.168.0.0/16
  if (/^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(cleanHost)) return true; // 172.16.0.0/12
  if (/^0\./.test(cleanHost)) return true; // 0.0.0.0/8

  // IPv6 Unique Local Addresses (ULA: fc00::/7 -> prefix fc or fd)
  if (/^(fc|fd)[0-9a-f]{2}:/i.test(cleanHost) || cleanHost.startsWith('fc') || cleanHost.startsWith('fd')) {
    if (cleanHost.includes(':')) return true;
  }

  // IPv6 Link-Local (fe80::/10 -> starts with fe8, fe9, fea, feb)
  if (/^fe[89ab][0-9a-f]:/i.test(cleanHost)) return true;

  // IPv4-mapped IPv6 (::ffff:x.x.x.x)
  if (cleanHost.startsWith('::ffff:')) {
    const v4 = cleanHost.slice(7);
    return isPrivateOrLoopbackHost(v4);
  }

  // Internal/local mDNS/DNS suffixes
  if (
    cleanHost.endsWith('.local') ||
    cleanHost.endsWith('.internal') ||
    cleanHost.endsWith('.lan') ||
    cleanHost.endsWith('.localdomain') ||
    cleanHost.endsWith('.home.arpa')
  ) {
    return true;
  }

  return false;
}

/**
 * ReDoS guard for regular expressions:
 * 1. Caps length at 200 characters.
 * 2. Rejects dangerous nested quantifier patterns like (a+)+, ([a-z]+)+, (a*)*, a++, etc.
 * 3. Tests compilation in try/catch.
 */
export function isSafeRegexPattern(pattern: string): { safe: boolean; error?: string } {
  if (typeof pattern !== 'string') {
    return { safe: false, error: 'Pattern must be a string' };
  }
  if (pattern.length > 200) {
    return { safe: false, error: 'Rule pattern exceeds maximum length of 200 characters' };
  }

  // Detect consecutive quantifiers (e.g. a++, a+*, a{1,2}+)
  const consecutiveQuantifiers = /([*+]\??|\{\d+,?\d*\})\s*([*+]|\{\d+,?\d*\})/;
  if (consecutiveQuantifiers.test(pattern)) {
    return { safe: false, error: 'Rule pattern contains dangerous consecutive quantifiers (ReDoS risk)' };
  }

  // Detect nested quantifier patterns (e.g. (a+)+, (a*)*, ([a-z]+)+, (a+){2,})
  const nestedGroupQuantifier = /\([^)]*([*+]|\{\d+,?\d*\})\s*\)\s*([*+]|\{\d+,?\d*\})/;
  if (nestedGroupQuantifier.test(pattern)) {
    return { safe: false, error: 'Rule pattern contains dangerous nested quantifiers (ReDoS risk)' };
  }

  // Detect overlapping alternation inside repeated groups (e.g. (a|a)+, (foo|foobar)*)
  const repeatedAlternation = /\([^)]*\|[^)]*\)\s*([*+]|\{\d+,?\d*\})/;
  if (repeatedAlternation.test(pattern)) {
    return { safe: false, error: 'Rule pattern contains alternation inside a repeated group (ReDoS risk)' };
  }

  // Test compilation with try/catch
  try {
    new RegExp(pattern, 'i');
  } catch (err: unknown) {
    return {
      safe: false,
      error: `Invalid regular expression pattern: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  return { safe: true };
}

/**
 * Validates platform parameter from body, query, or params
 */
export function validatePlatform(req: Request, res: Response, next: NextFunction): void {
  const platform = req.body?.platform || req.query?.platform || req.params?.platform;
  if (platform !== undefined && !isValidPlatform(platform)) {
    res.status(400).json({
      success: false,
      error: `Invalid platform '${platform}'. Allowed platforms: ${ALLOWED_PLATFORMS.join(', ')}`,
    });
    return;
  }
  next();
}

/**
 * Strict validator for browser navigate requests.
 * Enforces HTTPS and strict domain allowlist. Rejects private IPs and localhost.
 */
export function validateNavigateBody(req: Request, res: Response, next: NextFunction): void {
  if (!req.body || typeof req.body !== 'object') {
    res.status(400).json({ success: false, error: 'Request body must be a JSON object' });
    return;
  }

  const { platform, url } = req.body;

  if (!platform && !url) {
    res.status(400).json({
      success: false,
      error: `Provide platform ("${ALLOWED_PLATFORMS.join('" | "')}") or a valid https url`,
    });
    return;
  }

  if (platform) {
    if (!isValidPlatform(platform)) {
      res.status(400).json({
        success: false,
        error: `Invalid platform '${platform}'. Allowed: ${ALLOWED_PLATFORMS.join(', ')}`,
      });
      return;
    }
  }

  if (url) {
    if (typeof url !== 'string' || !url.trim()) {
      res.status(400).json({ success: false, error: 'URL must be a non-empty string' });
      return;
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(url.trim());
    } catch {
      res.status(400).json({ success: false, error: 'Malformed URL provided' });
      return;
    }

    if (parsedUrl.protocol !== 'https:') {
      res.status(400).json({
        success: false,
        error: `Invalid URL protocol "${parsedUrl.protocol}". Only "https:" is permitted.`,
      });
      return;
    }

    const host = parsedUrl.hostname.toLowerCase();

    // Check for loopback, link-local, private RFC 1918 IPs, or local addresses
    if (isPrivateOrLoopbackHost(host)) {
      res.status(400).json({
        success: false,
        error: 'Access to localhost and private network destinations is strictly prohibited.',
      });
      return;
    }

    const isAllowedHost = (ALLOWED_NAVIGATE_HOSTS as readonly string[]).includes(host as any);
    if (!isAllowedHost) {
      res.status(400).json({
        success: false,
        error: `Domain "${host}" is not on the allowed destination list. Allowed: ${ALLOWED_NAVIGATE_HOSTS.join(', ')}`,
      });
      return;
    }
  }

  next();
}

/**
 * Validates POST / PUT contact payloads.
 */
export function validateContactBody(req: Request, res: Response, next: NextFunction): void {
  if (!req.body || typeof req.body !== 'object') {
    res.status(400).json({ success: false, error: 'Request body must be a JSON object' });
    return;
  }

  // If POST, name is required
  if (req.method === 'POST') {
    if (typeof req.body.name !== 'string' || !req.body.name.trim()) {
      res.status(400).json({ success: false, error: 'Contact name is required and must be non-empty' });
      return;
    }
  }

  if (req.body.name !== undefined) {
    if (typeof req.body.name !== 'string' || !req.body.name.trim()) {
      res.status(400).json({ success: false, error: 'Contact name must be a non-empty string' });
      return;
    }
    if (req.body.name.length > 100) {
      res.status(400).json({ success: false, error: 'Contact name must not exceed 100 characters' });
      return;
    }
  }

  if (req.body.platform !== undefined && !isValidPlatform(req.body.platform)) {
    res.status(400).json({
      success: false,
      error: `Invalid platform '${req.body.platform}'. Allowed: ${ALLOWED_PLATFORMS.join(', ')}`,
    });
    return;
  }

  if (req.body.autoReplyTimerSec !== undefined) {
    const timer = Number(req.body.autoReplyTimerSec);
    if (!Number.isFinite(timer) || timer <= 0) {
      res.status(400).json({ success: false, error: 'autoReplyTimerSec must be a finite positive number greater than 0' });
      return;
    }
  }

  if (req.body.isAutoReplyEnabled !== undefined && typeof req.body.isAutoReplyEnabled !== 'boolean') {
    res.status(400).json({ success: false, error: 'isAutoReplyEnabled must be a boolean' });
    return;
  }

  if (req.body.tone !== undefined) {
    if (typeof req.body.tone !== 'object' || req.body.tone === null) {
      res.status(400).json({ success: false, error: 'tone must be an object' });
      return;
    }
    const { flirtiness, friendliness, humor, formality } = req.body.tone;
    for (const [key, val] of Object.entries({ flirtiness, friendliness, humor, formality })) {
      if (val !== undefined && (typeof val !== 'number' || val < 0 || val > 100)) {
        res.status(400).json({ success: false, error: `tone.${key} must be a number between 0 and 100` });
        return;
      }
    }
  }

  next();
}

/**
 * Validates incoming message payloads (/api/messages/incoming).
 */
export function validateIncomingMessageBody(req: Request, res: Response, next: NextFunction): void {
  if (!req.body || typeof req.body !== 'object') {
    res.status(400).json({ success: false, error: 'Request body must be a JSON object' });
    return;
  }

  const { contactId, text, platform } = req.body;

  if (typeof contactId !== 'string' || !contactId.trim()) {
    res.status(400).json({ success: false, error: 'contactId is required and must be a non-empty string' });
    return;
  }

  if (typeof text !== 'string' || !text.trim()) {
    res.status(400).json({ success: false, error: 'text is required and must be a non-empty string' });
    return;
  }

  if (text.length > 4000) {
    res.status(400).json({ success: false, error: 'text must not exceed 4000 characters' });
    return;
  }

  if (platform !== undefined && !isValidPlatform(platform)) {
    res.status(400).json({
      success: false,
      error: `Invalid platform '${platform}'. Allowed: ${ALLOWED_PLATFORMS.join(', ')}`,
    });
    return;
  }

  next();
}

/**
 * Validates outgoing message payloads (/api/messages/send).
 */
export function validateSendMessageBody(req: Request, res: Response, next: NextFunction): void {
  if (!req.body || typeof req.body !== 'object') {
    res.status(400).json({ success: false, error: 'Request body must be a JSON object' });
    return;
  }

  const { contactId, text, platform, deliveryId } = req.body;

  if (typeof contactId !== 'string' || !contactId.trim()) {
    res.status(400).json({ success: false, error: 'contactId is required' });
    return;
  }

  if (typeof text !== 'string' || !text.trim()) {
    res.status(400).json({ success: false, error: 'text is required' });
    return;
  }

  if (text.length > 4000) {
    res.status(400).json({ success: false, error: 'text must not exceed 4000 characters' });
    return;
  }

  if (platform !== undefined && !isValidPlatform(platform)) {
    res.status(400).json({
      success: false,
      error: `Invalid platform '${platform}'. Allowed: ${ALLOWED_PLATFORMS.join(', ')}`,
    });
    return;
  }

  if (deliveryId !== undefined &&
      (typeof deliveryId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(deliveryId))) {
    res.status(400).json({ success: false, error: 'deliveryId must be a version 4 UUID.' });
    return;
  }

  next();
}

/**
 * Validates suggest endpoints (choose, generate, playground, analyze-laya).
 */
export function validateSuggestBody(req: Request, res: Response, next: NextFunction): void {
  if (!req.body || typeof req.body !== 'object') {
    res.status(400).json({ success: false, error: 'Request body must be a JSON object' });
    return;
  }

  const path = req.path;

  if (path === '/choose') {
    const { suggestionId, sendMode, editedFinalText } = req.body;
    if (typeof suggestionId !== 'string' || !suggestionId.trim()) {
      res.status(400).json({ success: false, error: 'suggestionId is required' });
      return;
    }
    if (sendMode !== undefined && sendMode !== 'immediate' && sendMode !== 'delayed') {
      res.status(400).json({ success: false, error: 'sendMode must be "immediate" or "delayed"' });
      return;
    }
    if (editedFinalText !== undefined && (typeof editedFinalText !== 'string' || editedFinalText.length > 4000)) {
      res.status(400).json({ success: false, error: 'editedFinalText must not exceed 4000 characters' });
      return;
    }
  } else if (path === '/generate') {
    const { contactId } = req.body;
    if (typeof contactId !== 'string' || !contactId.trim()) {
      res.status(400).json({ success: false, error: 'contactId is required' });
      return;
    }
  } else if (path === '/playground') {
    const { incomingText, modeIds } = req.body;
    if (typeof incomingText !== 'string' || !incomingText.trim()) {
      res.status(400).json({ success: false, error: 'incomingText is required' });
      return;
    }
    if (incomingText.length > 4000) {
      res.status(400).json({ success: false, error: 'incomingText must not exceed 4000 characters' });
      return;
    }
    if (modeIds !== undefined && !Array.isArray(modeIds)) {
      res.status(400).json({ success: false, error: 'modeIds must be an array of preset strings' });
      return;
    }
  } else if (path === '/analyze-laya') {
    const { text } = req.body;
    if (typeof text !== 'string' || !text.trim()) {
      res.status(400).json({ success: false, error: 'text is required and must be non-empty' });
      return;
    }
    if (text.length > 4000) {
      res.status(400).json({ success: false, error: 'text must not exceed 4000 characters' });
      return;
    }
  }

  next();
}

/**
 * Validates heuristic rule creation/update payloads (/api/rules).
 */
export function validateRuleBody(req: Request, res: Response, next: NextFunction): void {
  if (!req.body || typeof req.body !== 'object') {
    res.status(400).json({ success: false, error: 'Request body must be a JSON object' });
    return;
  }

  if (req.method === 'POST') {
    const { name, pattern, responseTemplates } = req.body;
    if (typeof name !== 'string' || !name.trim()) {
      res.status(400).json({ success: false, error: 'Rule name is required' });
      return;
    }
    if (typeof pattern !== 'string' || !pattern.trim()) {
      res.status(400).json({ success: false, error: 'Rule pattern is required' });
      return;
    }
    if (!responseTemplates || (Array.isArray(responseTemplates) && responseTemplates.length === 0)) {
      res.status(400).json({ success: false, error: 'responseTemplates are required' });
      return;
    }
  }

  if (req.body.name !== undefined) {
    if (typeof req.body.name !== 'string' || !req.body.name.trim()) {
      res.status(400).json({ success: false, error: 'Rule name must be a non-empty string' });
      return;
    }
    if (req.body.name.length > 100) {
      res.status(400).json({ success: false, error: 'Rule name must not exceed 100 characters' });
      return;
    }
  }

  if (req.body.pattern !== undefined) {
    if (typeof req.body.pattern !== 'string' || !req.body.pattern.trim()) {
      res.status(400).json({ success: false, error: 'Rule pattern must be a non-empty string' });
      return;
    }
    if (req.body.pattern.length > 200) {
      res.status(400).json({ success: false, error: 'Rule pattern must not exceed 200 characters' });
      return;
    }
    const isRegex = req.body.isRegex ?? false;
    if (isRegex) {
      const redosCheck = isSafeRegexPattern(req.body.pattern);
      if (!redosCheck.safe) {
        res.status(400).json({ success: false, error: redosCheck.error });
        return;
      }
    }
  }

  if (req.body.priority !== undefined) {
    const p = Number(req.body.priority);
    if (!Number.isFinite(p)) {
      res.status(400).json({ success: false, error: 'priority must be a valid number' });
      return;
    }
  }

  if (req.body.enabled !== undefined && typeof req.body.enabled !== 'boolean') {
    res.status(400).json({ success: false, error: 'enabled must be a boolean' });
    return;
  }

  if (req.body.isRegex !== undefined && typeof req.body.isRegex !== 'boolean') {
    res.status(400).json({ success: false, error: 'isRegex must be a boolean' });
    return;
  }

  next();
}

/**
 * Validates settings update payloads (PUT /api/settings).
 */
export function validateSettingsBody(req: Request, res: Response, next: NextFunction): void {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    res.status(400).json({ success: false, error: 'Request body must be a JSON object' });
    return;
  }

  const { preferredProvider, filterExplicit, minDelaySeconds, maxDelaySeconds, emergencyStop, layaEndpointUrl } = req.body;

  if (preferredProvider !== undefined) {
    const validProviders = [...AI_PROVIDERS, 'heuristics_only'];
    if (!validProviders.includes(preferredProvider)) {
      res.status(400).json({
        success: false,
        error: `preferredProvider must be one of: ${validProviders.join(', ')}`,
      });
      return;
    }
  }

  for (const field of PROVIDER_SECRET_FIELDS) {
    const value: unknown = req.body[field];
    if (value === undefined) continue;
    if (typeof value !== 'string' || value.length > 1024 ||
        (!isMaskedProviderKey(value) && !/^[!-~]*$/.test(value.trim()))) {
      res.status(400).json({ success: false, error: `${field} must be a single-line API key or an empty string` });
      return;
    }
  }

  for (const field of PROVIDER_MODEL_FIELDS) {
    const value: unknown = req.body[field];
    if (value === undefined) continue;
    const model = typeof value === 'string' ? value.trim() : null;
    if (model === null || (model && (!/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,119}$/.test(model) ||
        model.split('/').includes('..')))) {
      res.status(400).json({ success: false, error: `${field} must be a valid model ID or an empty string` });
      return;
    }
  }

  const instructions: unknown = req.body.customInstructions;
  if (instructions !== undefined && (typeof instructions !== 'string' || instructions.length > CHAT_LIMITS.instructionsCharacters)) {
    res.status(400).json({ success: false, error: `customInstructions must be a string of at most ${CHAT_LIMITS.instructionsCharacters} characters` });
    return;
  }

  if (filterExplicit !== undefined && typeof filterExplicit !== 'boolean') {
    res.status(400).json({ success: false, error: 'filterExplicit must be a boolean' });
    return;
  }

  if (emergencyStop !== undefined && typeof emergencyStop !== 'boolean') {
    res.status(400).json({ success: false, error: 'emergencyStop must be a boolean' });
    return;
  }

  let min: number | undefined;
  let max: number | undefined;

  if (minDelaySeconds !== undefined) {
    min = Number(minDelaySeconds);
    if (!Number.isFinite(min) || min < 0) {
      res.status(400).json({ success: false, error: 'minDelaySeconds must be a non-negative finite number' });
      return;
    }
  }

  if (maxDelaySeconds !== undefined) {
    max = Number(maxDelaySeconds);
    if (!Number.isFinite(max) || max < 0) {
      res.status(400).json({ success: false, error: 'maxDelaySeconds must be a non-negative finite number' });
      return;
    }
  }

  if (min !== undefined && max !== undefined && min > max) {
    res.status(400).json({
      success: false,
      error: 'minDelaySeconds must be less than or equal to maxDelaySeconds',
    });
    return;
  }

  // SSRF guard for layaEndpointUrl in settings
  if (layaEndpointUrl !== undefined && layaEndpointUrl !== null && String(layaEndpointUrl).trim() !== '') {
    const rawUrl = String(layaEndpointUrl).trim();
    const envUrl = process.env.LAYA_SERVICE_URL?.trim();
    if (rawUrl !== envUrl) {
      try {
        const parsed = new URL(rawUrl);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          res.status(400).json({ success: false, error: 'layaEndpointUrl must use http: or https: protocol' });
          return;
        }
        if (isPrivateOrLoopbackHost(parsed.hostname)) {
          res.status(400).json({ success: false, error: 'layaEndpointUrl must not target private or loopback addresses' });
          return;
        }
      } catch {
        res.status(400).json({ success: false, error: 'layaEndpointUrl must be a valid URL' });
        return;
      }
    }
  }

  next();
}

/**
 * Validates custom personality preset creation (POST /api/personalities).
 */
export function validateCustomPresetBody(req: Request, res: Response, next: NextFunction): void {
  if (!req.body || typeof req.body !== 'object') {
    res.status(400).json({ success: false, error: 'Request body must be a JSON object' });
    return;
  }

  const { id, name, description, behavioralRules, exampleReplies, preferredStrategies } = req.body;

  if (typeof id !== 'string' || !id.trim()) {
    res.status(400).json({ success: false, error: 'Preset id is required' });
    return;
  }

  if (typeof name !== 'string' || !name.trim()) {
    res.status(400).json({ success: false, error: 'Preset name is required' });
    return;
  }

  if (name.length > 100) {
    res.status(400).json({ success: false, error: 'Preset name must not exceed 100 characters' });
    return;
  }

  if (typeof description !== 'string' || !description.trim()) {
    res.status(400).json({ success: false, error: 'Preset description is required' });
    return;
  }

  if (behavioralRules !== undefined && !Array.isArray(behavioralRules)) {
    res.status(400).json({ success: false, error: 'behavioralRules must be an array of strings' });
    return;
  }

  if (exampleReplies !== undefined && !Array.isArray(exampleReplies)) {
    res.status(400).json({ success: false, error: 'exampleReplies must be an array' });
    return;
  }

  if (preferredStrategies !== undefined && !Array.isArray(preferredStrategies)) {
    res.status(400).json({ success: false, error: 'preferredStrategies must be an array of strategy strings' });
    return;
  }

  next();
}
