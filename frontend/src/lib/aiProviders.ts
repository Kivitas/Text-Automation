import type { AIProvider } from '../types';

export const HOSTED_PROVIDERS = [
  { id: 'gemini', keyField: 'geminiApiKey', modelField: 'geminiModel' },
  { id: 'openrouter', keyField: 'openrouterApiKey', modelField: 'openrouterModel' },
  { id: 'anthropic', keyField: 'anthropicApiKey', modelField: 'anthropicModel' },
  { id: 'mistral', keyField: 'mistralApiKey', modelField: 'mistralModel' },
  { id: 'qwen', keyField: 'qwenApiKey', modelField: 'qwenModel' },
  { id: 'deepseek', keyField: 'deepseekApiKey', modelField: 'deepseekModel' },
  { id: 'openai', keyField: 'openaiApiKey', modelField: 'openaiModel' },
] as const;

export type ProviderKeyField = (typeof HOSTED_PROVIDERS)[number]['keyField'];

export const PROVIDER_LABELS: Record<AIProvider, string> = {
  gemini: 'Google Gemini',
  openrouter: 'OpenRouter',
  anthropic: 'Anthropic',
  mistral: 'Mistral',
  qwen: 'Qwen',
  deepseek: 'DeepSeek',
  openai: 'OpenAI',
  ollama: 'Ollama',
};
