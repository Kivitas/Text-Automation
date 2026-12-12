import { setTimeout as delay } from 'node:timers/promises';
import { CHAT_LIMITS, CLOUD_AI_PROVIDERS } from '../../../shared/types';
import type { AIProvider, AISettings, ChatMessage, ChatResponse, CloudAIProvider, SuggestionOption } from '../types';
import { CHAT_SYSTEM_PROMPT, SYSTEM_PROMPT } from './prompts';
import { redactCredentialData, redactCredentialText } from '../utils/credentialRedaction';

const CLOUD_PROVIDERS = {
  gemini: {
    name: 'Gemini',
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/models/',
    defaultModel: 'gemini-3.1-flash-lite',
  },
  openrouter: {
    name: 'OpenRouter',
    endpoint: 'https://openrouter.ai/api/v1/chat/completions',
    defaultModel: 'meta-llama/llama-3.3-70b-instruct:free',
  },
  anthropic: {
    name: 'Anthropic',
    endpoint: 'https://api.anthropic.com/v1/messages',
    defaultModel: 'claude-haiku-4-5',
  },
  mistral: {
    name: 'Mistral',
    endpoint: 'https://api.mistral.ai/v1/chat/completions',
    defaultModel: 'mistral-small-latest',
  },
  qwen: {
    name: 'Qwen',
    endpoint: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions',
    defaultModel: 'qwen-plus',
  },
  deepseek: {
    name: 'DeepSeek',
    endpoint: 'https://api.deepseek.com/chat/completions',
    defaultModel: 'deepseek-flash',
  },
  openai: {
    name: 'OpenAI',
    endpoint: 'https://api.openai.com/v1/chat/completions',
    defaultModel: 'gpt-4o-mini',
  },
} satisfies Record<CloudAIProvider, { name: string; endpoint: string; defaultModel: string }>;

const LEGACY_CLOUD_FALLBACKS = ['gemini', 'openrouter', 'anthropic'] as const;
const MODEL_NAME = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,119}$/;
const CLOUD_TIMEOUT_MS = 30_000;
const MAX_OUTPUT_TOKENS = 1024;

const SUGGESTION_SCHEMA = {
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
};

export class AIProviderError extends Error {
  constructor(public readonly status: 422 | 429 | 502 | 504, message: string) {
    super(message);
  }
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

export function getCloudProviderApiKey(settings: AISettings, provider: CloudAIProvider): string | undefined {
  const storedKey = settings[`${provider}ApiKey`]?.trim();
  return storedKey || process.env[`${provider.toUpperCase()}_API_KEY`]?.trim();
}

function getSuggestedProviders(preferred: AISettings['preferredProvider']): AIProvider[] {
  switch (preferred) {
    case 'heuristics_only':
      return [];
    case 'gemini':
    case 'openrouter':
    case 'anthropic':
      return [preferred, ...LEGACY_CLOUD_FALLBACKS.filter((provider) => provider !== preferred)];
    default:
      return [preferred];
  }
}

function isConfigured(settings: AISettings, provider: AIProvider): boolean {
  if (provider === 'ollama') return Boolean(getOllamaConfiguration());
  return Object.hasOwn(CLOUD_PROVIDERS, provider) && Boolean(getCloudProviderApiKey(settings, provider));
}

export function isAIProviderConfigured(settings: AISettings): boolean {
  return getSuggestedProviders(settings.preferredProvider).some((provider) => isConfigured(settings, provider));
}

function getCloudModel(settings: AISettings, provider: CloudAIProvider): string {
  const model = settings[`${provider}Model`]?.trim() ||
    process.env[`${provider.toUpperCase()}_MODEL`]?.trim() || CLOUD_PROVIDERS[provider].defaultModel;
  if (!MODEL_NAME.test(model) || model.split('/').includes('..')) {
    throw new AIProviderError(422, `Set a valid model ID for ${CLOUD_PROVIDERS[provider].name} in Settings.`);
  }
  return model;
}

function buildSystemPrompt(base: string, ...instructions: (string | undefined)[]): string {
  const preferences = [...new Set(instructions.map((item) => item?.trim().slice(0, CHAT_LIMITS.instructionsCharacters)).filter(Boolean))];
  return preferences.length
    ? `${base}\n\nFollow these user preferences when consistent with the preceding requirements:\n${preferences.join('\n\n')}`
    : base;
}

function handleUpstreamStatus(name: string, status: number): AIProviderError {
  if (status === 429) return new AIProviderError(429, `${name} is rate limiting requests. Try again later.`);
  if (status === 401 || status === 403) return new AIProviderError(502, `${name} rejected the configured credentials or model access.`);
  if (status === 400 || status === 404) return new AIProviderError(502, `${name} rejected the request. Check its model in Settings.`);
  return new AIProviderError(502, `${name} is unavailable right now.`);
}

async function requestJson<T>(
  name: string,
  endpoint: string,
  headers: Record<string, string>,
  body: object,
  timeoutMs: number,
  retry: boolean,
  cancellation?: AbortSignal,
): Promise<T> {
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = cancellation ? AbortSignal.any([timeout, cancellation]) : timeout;
  const request: RequestInit = {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    redirect: 'error',
    signal,
  };
  try {
    const response = await fetch(endpoint, request);
    if (response.ok) return await response.json() as T;

    // Provider bodies can include message text, keys, and request details.
    await response.body?.cancel();
    if (retry && (response.status === 429 || response.status >= 500)) {
      const retryAfter = Number(response.headers.get('retry-after'));
      await delay(retryAfter > 0 && retryAfter <= 5 ? retryAfter * 1000 : 600, undefined, { signal });
      const retried = await fetch(endpoint, request);
      if (retried.ok) return await retried.json() as T;
      await retried.body?.cancel();
      throw handleUpstreamStatus(name, retried.status);
    }
    throw handleUpstreamStatus(name, response.status);
  } catch (error) {
    if (timeout.aborted) throw new AIProviderError(504, `${name} took too long to reply.`);
    if (error instanceof AIProviderError) throw error;
    throw new AIProviderError(502, `${name} did not return a usable response.`);
  }
}

type CompletionRequest = {
  messages: ChatMessage[];
  system: string;
  json: boolean;
  cancellation?: AbortSignal;
};

async function complete(
  provider: AIProvider,
  settings: AISettings,
  { messages, system, json, cancellation }: CompletionRequest,
): Promise<ChatResponse> {
  const systemMessages = [{ role: 'system', content: system }, ...messages];
  let model: string;
  let text: unknown;
  if (provider === 'ollama') {
    const config = getOllamaConfiguration();
    if (!config) throw new AIProviderError(422, 'Set OLLAMA_MODEL on the VPS to use Ollama.');
    model = config.model;
    const response = await requestJson<{ message?: { content?: string } }>('Ollama', config.endpoint, {}, {
      model,
      messages: systemMessages,
      stream: false,
      think: false,
      ...(json ? { format: SUGGESTION_SCHEMA } : {}),
      options: { num_ctx: 4096, num_predict: json ? 768 : MAX_OUTPUT_TOKENS, temperature: 0.7 },
    }, config.timeoutMs, false, cancellation);
    text = response?.message?.content;
  } else {
    const { name, endpoint } = CLOUD_PROVIDERS[provider];
    const apiKey = getCloudProviderApiKey(settings, provider);
    if (!apiKey) throw new AIProviderError(422, `Configure a ${name} API key in Settings.`);
    model = getCloudModel(settings, provider);
    if (provider === 'gemini') {
      const modelPath = encodeURIComponent(model.replace(/^models\//, ''));
      const response = await requestJson<{
        candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
      }>(name, `${endpoint}${modelPath}:generateContent`, { 'x-goog-api-key': apiKey }, {
        systemInstruction: { parts: [{ text: system }] },
        contents: messages.map(({ role, content }) => ({
          role: role === 'assistant' ? 'model' : 'user',
          parts: [{ text: content }],
        })),
        generationConfig: {
          maxOutputTokens: MAX_OUTPUT_TOKENS,
          ...(json ? { responseMimeType: 'application/json' } : {}),
        },
      }, CLOUD_TIMEOUT_MS, json, cancellation);
      const parts = response?.candidates?.[0]?.content?.parts;
      if (Array.isArray(parts)) {
        text = parts
          .filter((part) => part && !part.thought && typeof part.text === 'string')
          .map((part) => part.text)
          .join('');
      }
    } else if (provider === 'anthropic') {
      const response = await requestJson<{ content?: Array<{ type: string; text?: string }> }>(
        name, endpoint, { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' }, {
          model,
          system,
          messages,
          max_tokens: MAX_OUTPUT_TOKENS,
        }, CLOUD_TIMEOUT_MS, json, cancellation);
      if (Array.isArray(response?.content)) {
        text = response.content
          .filter((part) => part?.type === 'text' && typeof part.text === 'string')
          .map((part) => part.text)
          .join('');
      }
    } else {
      const headers: Record<string, string> = { Authorization: `Bearer ${apiKey}` };
      if (provider === 'openrouter') {
        headers['HTTP-Referer'] = 'https://vibe-copilot.app';
        headers['X-Title'] = 'Vibe Copilot';
      }
      const response = await requestJson<{ choices?: Array<{ message?: { content?: string } }> }>(name, endpoint, headers, {
        model,
        messages: systemMessages,
        ...(provider === 'openai' ? { max_completion_tokens: MAX_OUTPUT_TOKENS } : { max_tokens: MAX_OUTPUT_TOKENS }),
        ...(provider === 'qwen' ? { enable_thinking: false } : {}),
        ...(provider === 'deepseek' ? { thinking: { type: 'disabled' } } : {}),
        ...(json ? { response_format: { type: 'json_object' } } : {}),
      }, CLOUD_TIMEOUT_MS, json, cancellation);
      text = response?.choices?.[0]?.message?.content;
    }
  }

  if (typeof text !== 'string' || !text.trim()) throw new AIProviderError(502, 'The AI provider returned an empty reply.');
  return { text: text.trim(), provider, model };
}

function getOutputRedactionKeys(settings: AISettings): (string | undefined)[] {
  return [...CLOUD_AI_PROVIDERS.map((provider) => settings[`${provider}ApiKey`]), process.env.VIBE_API_KEY];
}

function parseJsonOptions(text: string): SuggestionOption[] {
  try {
    const fenced = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i)?.[1];
    const clean = fenced?.trim() ?? text;
    const parsed = JSON.parse(clean.match(/\{[\s\S]*\}/)?.[0] ?? clean);
    if (!Array.isArray(parsed?.options)) return [];
    return parsed.options.flatMap((option: unknown, index: number) => {
      if (!option || typeof option !== 'object') return [];
      const { text, toneLabel, whyItWorks, antiDryTactics } = option as Partial<SuggestionOption>;
      if (typeof text !== 'string' || !text.trim()) return [];
      return [{
        text: text.trim(),
        toneLabel: typeof toneLabel === 'string' && toneLabel.trim() ? toneLabel.trim() :
          ['Playful & Teasing', 'Smooth & Chill', 'Deep & Connecting'][Math.min(index, 2)],
        whyItWorks: typeof whyItWorks === 'string' ? whyItWorks : 'Creates conversational hook and tension.',
        antiDryTactics: Array.isArray(antiDryTactics) ? antiDryTactics.filter((tactic) => typeof tactic === 'string') : ['Hook & Ping-Pong structure'],
      }];
    });
  } catch {
    return [];
  }
}

export class AIProvidersAdapter {
  async generateSuggestions(
    prompt: string,
    settings: AISettings,
  ): Promise<{ options: SuggestionOption[]; provider: AIProvider }> {
    const providers = getSuggestedProviders(settings.preferredProvider).filter((provider) => isConfigured(settings, provider));
    let lastError = new AIProviderError(422, 'No AI provider is configured for suggestions.');
    const system = buildSystemPrompt(SYSTEM_PROMPT, settings.customInstructions);

    for (const provider of providers) {
      try {
        const reply = await complete(provider, settings, { messages: [{ role: 'user', content: prompt }], system, json: true });
        const options = parseJsonOptions(reply.text);
        if (!options.length || (provider === 'ollama' && options.length !== 3)) {
          throw new AIProviderError(502, 'The AI provider did not return valid draft options.');
        }
        return { options: redactCredentialData(options, getOutputRedactionKeys(settings)), provider };
      } catch (error) {
        // Only report errors created from sanitized provider status, never response text.
        lastError = error instanceof AIProviderError ? error : new AIProviderError(502, 'The AI provider did not return usable drafts.');
      }
    }
    throw lastError;
  }

  async chat(
    provider: AIProvider,
    messages: ChatMessage[],
    settings: AISettings,
    customInstructions?: string,
    cancellation?: AbortSignal,
  ): Promise<ChatResponse> {
    const reply = await complete(provider, settings, {
      messages,
      system: buildSystemPrompt(CHAT_SYSTEM_PROMPT, settings.customInstructions, customInstructions),
      json: false,
      cancellation,
    });
    return { ...reply, text: redactCredentialText(reply.text, getOutputRedactionKeys(settings)) };
  }
}

export const aiProviders = new AIProvidersAdapter();
