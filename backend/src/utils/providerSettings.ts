import { CLOUD_AI_PROVIDERS } from '../../../shared/types';
import type { AISettings } from '../types';

export const PROVIDER_SECRET_FIELDS = CLOUD_AI_PROVIDERS.map((name) => `${name}ApiKey` as const);
export const PROVIDER_MODEL_FIELDS = CLOUD_AI_PROVIDERS.map((name) => `${name}Model` as const);

export const SETTINGS_FIELDS = [
  'preferredProvider',
  ...PROVIDER_SECRET_FIELDS,
  ...PROVIDER_MODEL_FIELDS,
  'customInstructions',
  'layaEndpointUrl',
  'filterExplicit',
  'quietHoursStart',
  'quietHoursEnd',
  'minDelaySeconds',
  'maxDelaySeconds',
  'timezone',
  'dailyCapPerContact',
  'dailyCapPerPlatform',
  'requireApprovalForAll',
  'emergencyStop',
] as const satisfies readonly (keyof AISettings)[];

export function isMaskedProviderKey(value: string): boolean {
  return /^(?:•+|\*+)/.test(value.trim());
}
