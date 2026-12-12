import { AISettings, Suggestion, SuggestionOption } from '../types';
import { SYSTEM_PROMPT } from './prompts';

type CloudProvider = 'gemini' | 'openrouter' | 'anthropic';

interface Completion {
  options: SuggestionOption[];
  rawText: string;
  fallback?: boolean;
}

export interface LLMResponse extends Completion {
  provider: Extract<Suggestion['generatedBy'], CloudProvider | 'ollama'>;
}

export function getOllamaConfiguration() {
  const model = process.env.OLLAMA_MODEL?.trim();
  if (!model) return undefined;

  const base = URL.parse(process.env.OLLAMA_BASE_URL?.trim() || 'http://127.0.0.1:11434');
  if (!base || !['http:', 'https:'].includes(base.protocol) ||
      base.username || base.password || base.pathname !== '/' || base.search || base.hash) {
    return undefined;
  }

  const timeoutMs = Number(process.env.OLLAMA_TIMEOUT_MS) || 45_000;
  return {
    model,
    endpoint: new URL('/api/chat', base).href,
    timeoutMs: Math.round(Math.min(90_000, Math.max(1000, timeoutMs))),
  };
}

export function getEffectiveAISettings(settings: AISettings): AISettings {
  return {
    ...settings,
    geminiApiKey: settings.geminiApiKey || process.env.GEMINI_API_KEY,
    openrouterApiKey: settings.openrouterApiKey || process.env.OPENROUTER_API_KEY,
    anthropicApiKey: settings.anthropicApiKey || process.env.ANTHROPIC_API_KEY,
  };
}

export function isAIProviderConfigured(settings: AISettings): boolean {
  if (settings.preferredProvider === 'ollama') return Boolean(getOllamaConfiguration());
  if (settings.preferredProvider === 'heuristics_only') return false;
  const keys = getEffectiveAISettings(settings);
  return Boolean(keys.geminiApiKey || keys.openrouterApiKey || keys.anthropicApiKey);
}

const DEFAULT_TIMEOUT_MS = 12000;
const MAX_RETRIES = 1;

/**
 * Redacts known API keys and common auth patterns from strings and Error instances.
 */
function redactApiKey(str: string, keysToRedact: Array<string | undefined> = []): string {
  let result = str;
  for (const k of keysToRedact) {
    if (k && typeof k === 'string' && k.trim().length >= 4) {
      result = result.split(k.trim()).join('••••[REDACTED]');
    }
  }
  // Generic pattern redaction for URL query parameters or bearer headers
  result = result.replace(/([?&]key=)[^&\s]+/gi, '$1••••[REDACTED]');
  result = result.replace(/(Bearer\s+)[a-zA-Z0-9_\-\.]+/gi, '$1••••[REDACTED]');
  result = result.replace(/(x-api-key['"]?\s*:\s*['"]?)[a-zA-Z0-9_\-]+/gi, '$1••••[REDACTED]');
  return result;
}

function redactError(err: unknown, keysToRedact: Array<string | undefined> = []): Error {
  const rawMsg = err instanceof Error ? err.message : String(err);
  const cleanMsg = redactApiKey(rawMsg, keysToRedact);
  const error = new Error(cleanMsg);
  if (err instanceof Error && err.stack) {
    error.stack = redactApiKey(err.stack, keysToRedact);
  }
  return error;
}

/**
 * Resilient fetch wrapper with AbortController timeout and 1-retry mechanism
 * for transient network or 5xx server errors.
 * Immediately throws AbortError timeouts without retrying blindly.
 */
async function fetchWithTimeoutAndRetry(
  url: string,
  options: RequestInit,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
  maxRetries: number = MAX_RETRIES
): Promise<Response> {
  let attempt = 0;
  while (true) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(url, {
        ...options,
        signal: controller.signal,
      });
      clearTimeout(timer);

      // Retry on 5xx server errors or 429 rate-limit responses
      if (((res.status >= 500 && res.status < 600) || res.status === 429) && attempt < maxRetries) {
        attempt++;
        const retryAfterSec = parseInt(res.headers.get('retry-after') || '', 10);
        const backoffMs =
          Number.isFinite(retryAfterSec) && retryAfterSec > 0 && retryAfterSec <= 5
            ? retryAfterSec * 1000
            : 600 * attempt;
        await new Promise((r) => setTimeout(r, backoffMs));
        continue;
      }

      return res;
    } catch (err: unknown) {
      clearTimeout(timer);
      // Do NOT retry AbortError twice blindly; fail immediately on timeout
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error(`AI Provider request timed out after ${timeoutMs}ms`);
      }
      if (attempt < maxRetries) {
        attempt++;
        await new Promise((r) => setTimeout(r, 600));
        continue;
      }
      throw err;
    }
  }
}

export class AIProvidersAdapter {
  /**
   * Universal completion dispatcher based on settings.
   */
  async generateSuggestions(
    prompt: string,
    settings: AISettings
  ): Promise<LLMResponse> {
    if (settings.preferredProvider === 'ollama') {
      return { ...await this.callOllama(prompt), provider: 'ollama' };
    }
    if (settings.preferredProvider === 'heuristics_only') {
      throw new Error('AI generation is disabled in heuristics-only mode.');
    }

    settings = getEffectiveAISettings(settings);
    const activeKeys = [settings.geminiApiKey, settings.openrouterApiKey, settings.anthropicApiKey];
    const allProviders: CloudProvider[] = ['gemini', 'openrouter', 'anthropic'];
    const orderedProviders = [
      settings.preferredProvider,
      ...allProviders.filter((p) => p !== settings.preferredProvider),
    ].filter((p): p is CloudProvider => {
      if (p === 'gemini') return Boolean(settings.geminiApiKey);
      if (p === 'openrouter') return Boolean(settings.openrouterApiKey);
      if (p === 'anthropic') return Boolean(settings.anthropicApiKey);
      return false;
    });

    if (orderedProviders.length === 0) {
      throw new Error('No AI provider API key configured.');
    }

    let lastErr: unknown = null;
    for (const provider of orderedProviders) {
      try {
        const result =
          provider === 'gemini'
            ? await this.callGemini(prompt, settings)
            : provider === 'openrouter'
              ? await this.callOpenRouter(prompt, settings)
              : await this.callAnthropic(prompt, settings);
        return { ...result, provider };
      } catch (err: unknown) {
        lastErr = err;
        const safeErr = redactError(err, activeKeys);
        console.warn(`[AIProvidersAdapter] Provider "${provider}" failed (${safeErr.message}); trying next fallback if available.`);
      }
    }

    throw redactError(lastErr, activeKeys);
  }

  private async callOllama(prompt: string): Promise<Completion> {
    const config = getOllamaConfiguration();
    if (!config) throw new Error('Ollama is not configured on the backend.');

    let data: { message?: { content?: unknown } };
    try {
      const response = await fetch(config.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(config.timeoutMs),
        body: JSON.stringify({
          model: config.model,
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: prompt },
          ],
          stream: false,
          think: false,
          format: {
            type: 'object',
            required: ['options'],
            properties: {
              options: {
                type: 'array',
                minItems: 3,
                maxItems: 3,
                items: {
                  type: 'object',
                  required: ['text', 'toneLabel', 'whyItWorks', 'antiDryTactics'],
                  properties: {
                    text: { type: 'string' },
                    toneLabel: { type: 'string' },
                    whyItWorks: { type: 'string' },
                    antiDryTactics: { type: 'array', items: { type: 'string' } },
                  },
                },
              },
            },
          },
          options: { num_ctx: 4096, num_predict: 768, temperature: 0.7 },
        }),
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error(`Ollama returned HTTP ${response.status}.`);
      }
      data = await response.json();
    } catch (error) {
      // Discard provider bodies and transport errors, which can include messages or endpoint details.
      if (error instanceof Error && error.message.startsWith('Ollama returned HTTP ')) throw error;
      if (error instanceof Error && error.name === 'TimeoutError') {
        throw new Error(`Ollama request timed out after ${config.timeoutMs}ms.`);
      }
      throw new Error('Ollama request failed.');
    }

    const rawText = data?.message?.content;
    if (typeof rawText === 'string') {
      try {
        const { options } = this.parseJsonOptions(rawText);
        if (options.length === 3) return { options, rawText };
      } catch {
        // Malformed model output should fall back to deterministic suggestions.
      }
    }
    throw new Error('Ollama did not return three valid reply options.');
  }

  // --- Google Gemini ---
  private async callGemini(prompt: string, settings: AISettings): Promise<Completion> {
    const apiKey = settings.geminiApiKey;
    const model = settings.geminiModel || 'gemini-1.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

    const body = {
      systemInstruction: {
        parts: [{ text: SYSTEM_PROMPT }],
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: prompt }],
        },
      ],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.85,
        maxOutputTokens: 1024,
      },
    };

    const res = await fetchWithTimeoutAndRetry(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw redactError(new Error(`Gemini API error [${res.status}]: ${errText}`), [apiKey]);
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const { options, fallback } = this.parseJsonOptions(text);

    return {
      options,
      rawText: text,
      ...(fallback ? { fallback: true } : {}),
    };
  }

  // --- OpenAI / OpenRouter / DeepSeek Compatible ---
  private async callOpenRouter(prompt: string, settings: AISettings): Promise<Completion> {
    const apiKey = settings.openrouterApiKey;
    const baseUrl = settings.openrouterBaseUrl || 'https://openrouter.ai/api/v1';
    const model = settings.openrouterModel || 'meta-llama/llama-3.3-70b-instruct:free';
    const url = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;

    const body = {
      model,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: prompt },
      ],
      temperature: 0.85,
      response_format: { type: 'json_object' },
    };

    const res = await fetchWithTimeoutAndRetry(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'HTTP-Referer': 'https://vibe-copilot.app',
        'X-Title': 'Vibe Copilot',
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw redactError(new Error(`OpenRouter API error [${res.status}]: ${errText}`), [apiKey]);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data?.choices?.[0]?.message?.content || '';
    const { options, fallback } = this.parseJsonOptions(text);

    return {
      options,
      rawText: text,
      ...(fallback ? { fallback: true } : {}),
    };
  }

  // --- Anthropic Claude ---
  private async callAnthropic(prompt: string, settings: AISettings): Promise<Completion> {
    const apiKey = settings.anthropicApiKey;
    const model = settings.anthropicModel || 'claude-3-5-haiku-latest';
    const url = 'https://api.anthropic.com/v1/messages';

    const body = {
      model,
      max_tokens: 1024,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.85,
    };

    const res = await fetchWithTimeoutAndRetry(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey || '',
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw redactError(new Error(`Anthropic API error [${res.status}]: ${errText}`), [apiKey]);
    }

    const data = (await res.json()) as {
      content?: Array<{ text?: string }>;
    };
    const text = data?.content?.[0]?.text || '';
    const { options, fallback } = this.parseJsonOptions(text);

    return {
      options,
      rawText: text,
      ...(fallback ? { fallback: true } : {}),
    };
  }

  /**
   * Safely unpacks JSON, stripping markdown code fences or conversational preamble if present.
   * Throws an explicit error if valid structured options cannot be extracted so the caller
   * can safely fall back to the deterministic diversity engine.
   */
  private parseJsonOptions(raw: string): { options: SuggestionOption[]; fallback?: boolean } {
    let clean = raw.trim();
    const fencedMatch = clean.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
    if (fencedMatch && fencedMatch[1]) {
      clean = fencedMatch[1].trim();
    }

    const jsonObjectMatch = clean.match(/\{[\s\S]*\}/);
    const candidateJson = jsonObjectMatch ? jsonObjectMatch[0] : clean;

    const parsed = JSON.parse(candidateJson);
    if (!Array.isArray(parsed.options) || parsed.options.length === 0) {
      throw new Error('LLM JSON response missing non-empty options array');
    }

    const validOptions = parsed.options
      .map((opt: Record<string, unknown>, i: number) => ({
        text: String(opt.text || '').trim(),
        toneLabel:
          typeof opt.toneLabel === 'string' && opt.toneLabel.trim()
            ? opt.toneLabel.trim()
            : i === 0
              ? 'Playful & Teasing'
              : i === 1
                ? 'Smooth & Chill'
                : 'Deep & Connecting',
        whyItWorks: String(opt.whyItWorks || 'Creates conversational hook and tension.'),
        antiDryTactics: Array.isArray(opt.antiDryTactics)
          ? (opt.antiDryTactics as string[]).map(String)
          : ['Hook & Ping-Pong structure'],
      }))
      .filter((opt: SuggestionOption) => opt.text.length > 0);

    if (validOptions.length === 0) {
      throw new Error('LLM JSON response contained only empty option texts');
    }

    return { options: validOptions };
  }
}

export const aiProviders = new AIProvidersAdapter();
