import { CLOUD_AI_PROVIDERS } from '../../../shared/types';

// Common structured credential fields, including provider-specific API key fields
// and their legacy encrypted/database representations.
export function isCredentialField(field: string): boolean {
  const normalized = field.toLowerCase().replace(/[-_]/g, '');
  return /^(?:ticket|wsticket|token|key|secret|password|auth|authorization|cookie|setcookie|bearer|privatekey|encryptionkeyid|keyid)$/.test(normalized)
    || /apikey(?:ciphertext|deprecated)?$/.test(normalized);
}

const CREDENTIAL_PATTERN = /(?:\bsk-[A-Za-z0-9_-]{15,}|\bAIzaSy[A-Za-z0-9_-]{33}|\bBearer\s+[A-Za-z0-9._~+\/-]+=*|\bv1:[A-Za-z0-9_-]+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+)/gi;
const CREDENTIAL_ASSIGNMENT = /((?:[\w-]*api[_-]?key|authorization|password)['"]?\s*[=:]\s*['"]?)([^\s,'"&;}]+)/gi;

export function redactCredentialText(text: string, additionalKeys: (string | undefined)[] = []): string {
  let redacted = text;
  const environmentKeys = CLOUD_AI_PROVIDERS.map((provider) => process.env[`${provider.toUpperCase()}_API_KEY`]);
  const keys = [...additionalKeys, ...environmentKeys]
    .flatMap((value) => value?.trim() ? [value.trim()] : [])
    .filter((value) => value.length >= 4)
    .sort((a, b) => b.length - a.length);
  for (const key of keys) redacted = redacted.replaceAll(key, '[REDACTED_SECRET]');
  return redacted
    .replace(CREDENTIAL_PATTERN, '[REDACTED_SECRET]')
    .replace(CREDENTIAL_ASSIGNMENT, '$1[REDACTED_SECRET]');
}

export function redactCredentialData<T>(value: T, additionalKeys: (string | undefined)[]): T {
  if (typeof value === 'string') return redactCredentialText(value, additionalKeys) as T;
  if (Array.isArray(value)) return value.map((item) => redactCredentialData(item, additionalKeys)) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([field, entry]) => [
      field,
      isCredentialField(field) ? '[REDACTED_SECRET]' : redactCredentialData(entry, additionalKeys),
    ])) as T;
  }
  return value;
}
