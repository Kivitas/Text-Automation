import { Contact, HeuristicRule, LayaDecisionMatrix, MemoryFact, SuggestionOption } from '../types';
import { isSafeRegexPattern } from '../middleware/validation';

export interface HeuristicMatchResult {
  matchedRule: HeuristicRule;
  options: SuggestionOption[];
  confidence: number;
}

export class HeuristicsEngine {
  private regexCache: Map<string, RegExp> = new Map();

  private getCachedRegex(pattern: string): RegExp {
    let compiled = this.regexCache.get(pattern);
    if (!compiled) {
      if (this.regexCache.size >= 200) {
        const oldestKey = this.regexCache.keys().next().value;
        if (oldestKey !== undefined) this.regexCache.delete(oldestKey);
      }
      compiled = new RegExp(pattern, 'i');
      this.regexCache.set(pattern, compiled);
    }
    return compiled;
  }

  /**
   * Evaluates an incoming message against enabled rules, contact stage, and Laya intent.
   * Interpolates variables like {name}, {first_name}, {fact}, {pet}, etc.
   */
  evaluate(
    incomingText: string,
    rules: HeuristicRule[],
    contact: Contact,
    facts: MemoryFact[] = [],
    layaDecision?: LayaDecisionMatrix
  ): HeuristicMatchResult | null {
    const cleanedText = incomingText.trim();
    if (!cleanedText) return null;

    // Filter enabled rules applicable to current relationship stage
    const candidateRules = rules
      .filter((r) => r.enabled)
      .filter((r) => {
        if (!r.applicableStages || r.applicableStages.length === 0) return true;
        return r.applicableStages.includes(contact.currentRelationship);
      })
      .sort((a, b) => {
        // Boost priority if rule explicitly matches Laya's classified intent
        const aIntentBoost = layaDecision && a.targetIntent === layaDecision.intent.choice ? 50 : 0;
        const bIntentBoost = layaDecision && b.targetIntent === layaDecision.intent.choice ? 50 : 0;
        return (b.priority + bIntentBoost) - (a.priority + aIntentBoost);
      });

    for (const rule of candidateRules) {
      const isMatch = this.matchesRule(cleanedText, rule, layaDecision);
      if (isMatch) {
        const renderedOptions = this.renderTemplates(rule, contact, facts, layaDecision);
        return {
          matchedRule: rule,
          options: renderedOptions,
          confidence: Math.min(1.0, (rule.priority + (layaDecision?.intent.confidence ? layaDecision.intent.confidence * 20 : 0)) / 100),
        };
      }
    }

    return null;
  }

  /**
   * Matches regex or case-insensitive substring or Laya intent target
   */
  private matchesRule(text: string, rule: HeuristicRule, layaDecision?: LayaDecisionMatrix): boolean {
    try {
      // ReDoS mitigation: cap input length to 1000 before executing regex
      const inputToTest = text.length > 1000 ? text.slice(0, 1000) : text;

      if (rule.isRegex) {
        // Guard rule pattern against ReDoS (length cap 200 and nested quantifier patterns)
        const check = isSafeRegexPattern(rule.pattern);
        if (!check.safe) {
          console.warn(`[HeuristicsEngine] Unsafe regex pattern rejected in rule ${rule.id}: ${check.error}`);
          return false;
        }

        const regex = this.getCachedRegex(rule.pattern);
        if (regex.test(inputToTest)) return true;
      } else {
        if (inputToTest.toLowerCase().includes(rule.pattern.toLowerCase())) return true;
      }

      // If Laya strongly matched this intent with high confidence (>0.85), allow intent-based match
      if (layaDecision && rule.targetIntent && layaDecision.intent.choice === rule.targetIntent && layaDecision.intent.confidence > 0.85) {
        return true;
      }

      return false;
    } catch (err) {
      console.warn(`[HeuristicsEngine] Regex error in rule ${rule.id} ("${rule.pattern}"):`, err);
      return false;
    }
  }

  /**
   * Interpolates template tags and builds SuggestionOption items
   */
  private renderTemplates(
    rule: HeuristicRule,
    contact: Contact,
    facts: MemoryFact[],
    layaDecision?: LayaDecisionMatrix
  ): SuggestionOption[] {
    const firstName = contact.name.split(' ')[0] || contact.name;
    const petFact = facts.find((f) => f.category === 'pet')?.fact;
    const preferenceFact = facts.find((f) => f.category === 'preference')?.fact;
    const jokeFact = facts.find((f) => f.category === 'inside_joke')?.fact;

    const toneLabels: SuggestionOption['toneLabel'][] = [
      'Playful & Teasing',
      'Smooth & Chill',
      'Deep & Connecting',
      'Heuristic Instant',
    ];

    const strategy = layaDecision?.recommendedStrategy.choice || 'playful_teasing';

    return rule.responseTemplates.map((template, idx) => {
      let rendered = template
        .replace(/{name}/gi, contact.name)
        .replace(/{first_name}/gi, firstName)
        .replace(/{handle}/gi, contact.handle || firstName);

      if (petFact) {
        rendered = rendered.replace(/{pet}/gi, petFact);
      }
      if (preferenceFact) {
        rendered = rendered.replace(/{preference}/gi, preferenceFact);
      }
      if (jokeFact) {
        rendered = rendered.replace(/{joke}/gi, jokeFact);
      }

      // Clean up any un-interpolated optional tags gracefully
      rendered = rendered.replace(/{[a-zA-Z0-9_]+}/g, '');

      return {
        text: rendered,
        toneLabel: toneLabels[idx % toneLabels.length],
        whyItWorks: rule.explanation,
        antiDryTactics: [
          'Immediate pattern interruption',
          'Flips conversational burden with low friction',
          'Enforces playful push-pull dynamic',
        ],
        strategyUsed: strategy,
      };
    });
  }
}

export const heuristicsEngine = new HeuristicsEngine();
