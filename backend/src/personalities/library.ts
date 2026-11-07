import { Contact, PersonalityCategory, PersonalityPreset } from '../types';
import rawPresets from './presetsData.json';

export const BUILT_IN_PRESETS: PersonalityPreset[] = rawPresets as PersonalityPreset[];
export const BUILTIN_PERSONALITY_PRESETS = BUILT_IN_PRESETS;

/**
 * Retrieves a preset by ID, checking built-ins first then custom presets.
 */
export function getPresetById(id: string, customFromDb: PersonalityPreset[] = []): PersonalityPreset | null {
  const builtin = BUILT_IN_PRESETS.find((p) => p.id === id);
  if (builtin) return builtin;
  const custom = customFromDb.find((p) => p.id === id);
  if (custom) return { ...custom, isCustom: true };
  return null;
}

/**
 * Filters presets by category.
 */
export function getPresetsByCategory(
  category: PersonalityCategory,
  customFromDb: PersonalityPreset[] = []
): PersonalityPreset[] {
  const all = [...BUILT_IN_PRESETS, ...customFromDb.map((c) => ({ ...c, isCustom: true }))];
  return all.filter((p) => p.category === category);
}

/**
 * Builds a tailored system prompt for a specific contact given their personality configuration.
 */
export function buildSystemPromptForContact(
  contact: Contact,
  customPresets: PersonalityPreset[] = []
): string {
  const primaryId = contact.personality?.primaryPersonality || 'casual';
  const primary = getPresetById(primaryId, customPresets) || getPresetById('casual')!;
  const secondaryId = contact.personality?.secondaryPersonality;
  const secondary = secondaryId ? getPresetById(secondaryId, customPresets) : null;

  const rules = [...primary.behavioralRules];
  if (secondary) {
    rules.push(`[Secondary Influence (${secondary.name})]: ${secondary.description}`);
    rules.push(...secondary.behavioralRules.map((r) => `(Secondary): ${r}`));
  }

  if (contact.personality?.traits && contact.personality.traits.length > 0) {
    rules.push(`[Active Traits]: ${contact.personality.traits.join(', ')}`);
  }
  if (contact.personality?.currentMood) {
    rules.push(`[Current Mood]: ${contact.personality.currentMood}`);
  }
  if (contact.personality?.customInstructions) {
    rules.push(`[Custom Instructions]: ${contact.personality.customInstructions}`);
  }
  if (contact.personality?.boundaries && contact.personality.boundaries.length > 0) {
    rules.push(`[Strict Boundaries - NEVER SAY]: ${contact.personality.boundaries.join(', ')}`);
  }

  return `You are texting as a persona configured with:
Mode: ${primary.name} (${primary.category})
Description: ${primary.description}

Behavioral Guidelines:
${rules.map((r, i) => `${i + 1}. ${r}`).join('\n')}

Preferred response strategies: ${primary.preferredStrategies.join(', ')}`;
}

export class PersonalityLibrary {
  public getAllPresets(customFromDb: PersonalityPreset[] = []): PersonalityPreset[] {
    const map = new Map<string, PersonalityPreset>();
    for (const p of BUILT_IN_PRESETS) {
      map.set(p.id, p);
    }
    for (const c of customFromDb) {
      map.set(c.id, { ...c, isCustom: true });
    }
    return Array.from(map.values());
  }

  public getPresetById(id: string, customFromDb: PersonalityPreset[] = []): PersonalityPreset | null {
    return getPresetById(id, customFromDb);
  }

  public getPresetsByCategory(category: PersonalityCategory, customFromDb: PersonalityPreset[] = []): PersonalityPreset[] {
    return getPresetsByCategory(category, customFromDb);
  }

  public buildSystemPromptForContact(contact: Contact, customPresets: PersonalityPreset[] = []): string {
    return buildSystemPromptForContact(contact, customPresets);
  }
}

export const personalityLibrary = new PersonalityLibrary();
