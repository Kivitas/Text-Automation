import {
  Contact,
  Message,
  MemoryFact,
  Suggestion,
  SuggestionOption,
  AISettings,
  HeuristicRule,
} from '../types';
import { heuristicsEngine } from '../heuristics/engine';
import { layaEngine } from '../heuristics/layaEngine';
import { aiProviders } from './providers';
import { buildUserPrompt } from './prompts';
import { diversityEngine } from '../personalities/diversityEngine';
import { db } from '../db';

export class SuggestionEngine {
  /**
   * Generates 3 anti-dry suggestions using Laya System-1 Decision Router,
   * Personality Mode, Heuristics, AI, and Non-Repetitive Diversity.
   */
  async generate(
    incomingMessage: Message,
    recentHistory: Message[],
    contact: Contact,
    facts: MemoryFact[],
    rules: HeuristicRule[],
    settings: AISettings,
    forceAI: boolean = false
  ): Promise<Omit<Suggestion, 'id' | 'createdAt'>> {
    const recentOutgoing = recentHistory
      .filter((m) => m.sender === 'me')
      .slice(-6)
      .map((m) => m.text);

    const customPresets = await db.getPersonalityPresets();

    // 1. Run Laya System-1 Decision Engine (Contextual Classification & Primitives)
    const layaDecision = await layaEngine.analyze(
      incomingMessage.text,
      recentHistory,
      contact,
      settings.layaEndpointUrl
    );

    const isSerious =
      layaDecision.intent.choice === 'serious_distress' ||
      diversityEngine.detectSeriousEmotionalContext(incomingMessage.text).isSerious;

    const allowExplicit =
      contact.personality?.allowExplicit18Plus === true || settings.filterExplicit === false;

    // 2. If Serious Emotional Context is detected:
    // Override humor/banter and provide supportive, empathetic care.
    if (isSerious) {
      const supportiveOptions = diversityEngine.generateDiverseResponses(
        incomingMessage.text,
        contact,
        recentOutgoing,
        customPresets,
        layaDecision
      );
      return {
        contactId: contact.id,
        incomingMessageId: incomingMessage.id,
        options: supportiveOptions,
        layaAnalysis: layaDecision,
        generatedBy: 'heuristics',
      };
    }

    // 3. Try Heuristics first if not forced AI, contact doesn't have a specialized non-standard persona, and not repetitive
    const hasSpecialPersona =
      contact.personality?.primaryPersonality &&
      !['casual', 'crush', 'talking_stage'].includes(contact.personality.primaryPersonality);

    if (!forceAI && !hasSpecialPersona && settings.preferredProvider !== 'heuristics_only') {
      const heuristicMatch = heuristicsEngine.evaluate(
        incomingMessage.text,
        rules,
        contact,
        facts,
        layaDecision
      );

      if (heuristicMatch && heuristicMatch.options.length >= 3) {
        // Verify heuristic templates don't repeat recent outgoing messages
        const nonRepetitiveHeuristics = heuristicMatch.options.filter(
          (opt) => !diversityEngine.isRepetitive(opt.text, recentOutgoing).isRepetitive
        );

        if (nonRepetitiveHeuristics.length >= 3) {
          return {
            contactId: contact.id,
            incomingMessageId: incomingMessage.id,
            options: nonRepetitiveHeuristics.slice(0, 3),
            layaAnalysis: layaDecision,
            generatedBy: 'heuristics',
          };
        }
      }
    }

    // 4. Try configured AI provider
    const hasAnyKey =
      settings.geminiApiKey ||
      settings.openrouterApiKey ||
      settings.anthropicApiKey ||
      process.env.GEMINI_API_KEY ||
      process.env.OPENROUTER_API_KEY ||
      process.env.ANTHROPIC_API_KEY;

    if (hasAnyKey) {
      try {
        const effectiveSettings: AISettings = {
          ...settings,
          geminiApiKey: settings.geminiApiKey || process.env.GEMINI_API_KEY,
          openrouterApiKey: settings.openrouterApiKey || process.env.OPENROUTER_API_KEY,
          anthropicApiKey: settings.anthropicApiKey || process.env.ANTHROPIC_API_KEY,
        };

        const targetStrategies = [
          layaDecision.recommendedStrategy.choice,
          'unexpected_observation',
          'clever_comeback',
        ] as any;

        const prompt = buildUserPrompt(
          incomingMessage,
          recentHistory,
          contact,
          facts,
          targetStrategies,
          customPresets,
          isSerious
        );

        const result = await aiProviders.generateSuggestions(prompt, effectiveSettings);

        let providerName: Suggestion['generatedBy'] = result.provider || 'gemini';
        if (!result.provider) {
          if (effectiveSettings.preferredProvider === 'openrouter') providerName = 'openrouter';
          if (effectiveSettings.preferredProvider === 'anthropic') providerName = 'anthropic';
        }

        const rawOptions = result.options.slice(0, 3);
        const safeOptions = !allowExplicit
          ? this.sanitizeExplicitContent(rawOptions, incomingMessage.text, contact, recentOutgoing, customPresets, layaDecision)
          : rawOptions;

        return {
          contactId: contact.id,
          incomingMessageId: incomingMessage.id,
          options: safeOptions,
          layaAnalysis: layaDecision,
          generatedBy: providerName,
        };
      } catch (err) {
        console.warn('[SuggestionEngine] AI generation failed, falling back to dynamic diversity engine:', (err as Error).message);
      }
    }

    // 5. Fallback: Dynamic Non-Repetitive Personality & Diversity Engine
    const diverseOptions = diversityEngine.generateDiverseResponses(
      incomingMessage.text,
      contact,
      recentOutgoing,
      customPresets,
      layaDecision
    );

    return {
      contactId: contact.id,
      incomingMessageId: incomingMessage.id,
      options: diverseOptions,
      layaAnalysis: layaDecision,
      generatedBy: 'heuristics',
    };
  }

  /**
   * Runtime post-generation filter ensuring explicit content is blocked only when explicit mode is disabled.
   */
  private sanitizeExplicitContent(
    options: SuggestionOption[],
    incomingText: string,
    contact: Contact,
    recentOutgoing: string[],
    customPresets: any[],
    layaDecision?: any
  ): SuggestionOption[] {
    const explicitRegex = /\b(nsfw|nude|nudes|sex|naked|hookup|horny|fuck|explicit)\b/i;
    const fallbacks = diversityEngine.generateDiverseResponses(
      incomingText,
      contact,
      recentOutgoing,
      customPresets,
      layaDecision
    );

    return options.map((opt, idx) => {
      if (explicitRegex.test(opt.text)) {
        return fallbacks[idx] || fallbacks[0];
      }
      return opt;
    });
  }
}

export const suggestionEngine = new SuggestionEngine();
