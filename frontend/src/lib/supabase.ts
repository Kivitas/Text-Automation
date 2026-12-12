import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { 
  Contact, 
  Message, 
  Suggestion, 
  HeuristicRule, 
  MemoryFact, 
  ContactReport, 
  AIProvider,
  AISettings,
  ChatMessage,
  ChatResponse,
  CHAT_LIMITS,
  AI_PROVIDERS,
  SuggestionOption 
} from '../types';
import { generateDynamicPersonalityReplies } from './personalities';
import { analyzeLayaDecisionMatrix } from './layaEngine';
import { HOSTED_PROVIDERS, type ProviderKeyField } from './aiProviders';

// Config storage keys
const STORAGE_KEYS = {
  SUPABASE_URL: 'vibe_supabase_url',
  SUPABASE_KEY: 'vibe_supabase_anon_key',
  BACKEND_API_KEY: 'vibe_backend_api_key',
  REMEMBER_API_KEY: 'vibe_remember_api_key',
  AI_SETTINGS: 'vibe_ai_settings',
  CONTACTS: 'vibe_contacts',
  MESSAGES: 'vibe_messages',
  SUGGESTIONS: 'vibe_suggestions',
  HEURISTICS: 'vibe_heuristics',
  MEMORY_FACTS: 'vibe_memory_facts',
  REPORTS: 'vibe_reports',
};

// Purge provider credentials from browser storage left by earlier versions.
export function migrateLocalStorageKeys(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const raw = localStorage.getItem(STORAGE_KEYS.AI_SETTINGS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        const keys = HOSTED_PROVIDERS.map(({ keyField }) => keyField);
        if (keys.some((key) => key in parsed)) {
          localStorage.setItem(STORAGE_KEYS.AI_SETTINGS, JSON.stringify(omitProviderKeys(parsed)));
        }
      }
    }
    for (const { id, keyField } of HOSTED_PROVIDERS) {
      localStorage.removeItem(keyField);
      localStorage.removeItem(`vibe_${id}_api_key`);
    }
  } catch {
    // Storage access restricted or legacy data unreadable.
  }
}

export function omitProviderKeys(settings: AISettings): Omit<AISettings, ProviderKeyField> {
  const clean = { ...settings };
  for (const { keyField } of HOSTED_PROVIDERS) delete clean[keyField];
  return clean;
}

// Run key migration on module load
migrateLocalStorageKeys();

// Helper to detect masked provider keys from backend
export function isMaskedKey(val: unknown): boolean {
  if (typeof val !== 'string') return false;
  return val.includes('••••') || /^•+/.test(val) || /^\*+/.test(val);
}

// Lazy loader for demo mockData to exclude it from the main bundle chunk
type MockDataModule = typeof import('./mockData');
let mockDataPromise: Promise<MockDataModule> | null = null;

export async function getMockData(): Promise<MockDataModule> {
  if (!mockDataPromise) {
    mockDataPromise = import('./mockData');
  }
  return mockDataPromise;
}

export function isRememberApiKeyEnabled(): boolean {
  try {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem(STORAGE_KEYS.REMEMBER_API_KEY) === 'true';
    }
  } catch {
    // Storage access restricted
  }
  return false;
}

// Backend API Key (VIBE_API_KEY) retrieval and storage
// User-entered only; stored in sessionStorage by default (localStorage only if rememberOnDevice is ticked)
export function getBackendApiKey(): string {
  try {
    if (typeof sessionStorage !== 'undefined') {
      const sessionKey = sessionStorage.getItem(STORAGE_KEYS.BACKEND_API_KEY);
      if (sessionKey) return sessionKey;
    }
    if (typeof localStorage !== 'undefined') {
      const localKey = localStorage.getItem(STORAGE_KEYS.BACKEND_API_KEY);
      if (localKey) return localKey;
    }
  } catch {
    // Storage access restricted
  }
  return '';
}

export function saveBackendApiKey(key: string, rememberOnDevice: boolean = false): void {
  const trimmed = key ? key.trim() : '';
  try {
    if (trimmed) {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(STORAGE_KEYS.BACKEND_API_KEY, trimmed);
      }
      if (rememberOnDevice) {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(STORAGE_KEYS.BACKEND_API_KEY, trimmed);
          localStorage.setItem(STORAGE_KEYS.REMEMBER_API_KEY, 'true');
        }
      } else {
        if (typeof localStorage !== 'undefined') {
          localStorage.removeItem(STORAGE_KEYS.BACKEND_API_KEY);
          localStorage.removeItem(STORAGE_KEYS.REMEMBER_API_KEY);
        }
      }
    } else {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.removeItem(STORAGE_KEYS.BACKEND_API_KEY);
      }
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(STORAGE_KEYS.BACKEND_API_KEY);
        localStorage.removeItem(STORAGE_KEYS.REMEMBER_API_KEY);
      }
    }
  } catch {
    // Storage access restricted
  }
}

// Generate authenticated HTTP headers for backend requests
export function getAuthHeaders(extraHeaders: Record<string, string> = {}): Record<string, string> {
  const apiKey = getBackendApiKey();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...extraHeaders,
  };
  if (apiKey) {
    headers['X-Vibe-Api-Key'] = apiKey;
  }
  return headers;
}

// Retrieve Supabase credentials from localStorage or Vite env
export function getSupabaseCredentials(): { url: string; anonKey: string; isConfigured: boolean } {
  const envUrl = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_URL) || '';
  const envKey = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_ANON_KEY) || '';
  
  const storedUrl = localStorage.getItem(STORAGE_KEYS.SUPABASE_URL) || envUrl;
  const storedKey = localStorage.getItem(STORAGE_KEYS.SUPABASE_KEY) || envKey;

  const isConfigured = Boolean(
    storedUrl && 
    storedKey && 
    storedUrl.startsWith('http') && 
    !storedUrl.includes('your-supabase-url')
  );

  return {
    url: storedUrl,
    anonKey: storedKey,
    isConfigured,
  };
}

let supabaseInstance: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  const { url, anonKey, isConfigured } = getSupabaseCredentials();
  if (!isConfigured) return null;

  if (!supabaseInstance) {
    try {
      supabaseInstance = createClient(url, anonKey, {
        auth: { persistSession: true },
      });
    } catch (err) {
      console.warn('Failed to initialize Supabase client:', err);
      return null;
    }
  }
  return supabaseInstance;
}

export function saveSupabaseCredentials(url: string, anonKey: string): void {
  localStorage.setItem(STORAGE_KEYS.SUPABASE_URL, url.trim());
  localStorage.setItem(STORAGE_KEYS.SUPABASE_KEY, anonKey.trim());
  supabaseInstance = null; // Reset to force re-instantiation
}

// Local storage persistent fallback store
class DataStore {
  private getStorage<T>(key: string, defaultValue: T): T {
    try {
      const data = localStorage.getItem(key);
      return data ? JSON.parse(data) : defaultValue;
    } catch {
      return defaultValue;
    }
  }

  private setStorage<T>(key: string, value: T): void {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      console.error('Failed to write to localStorage', e);
    }
  }

  hasContacts(): boolean {
    return localStorage.getItem(STORAGE_KEYS.CONTACTS) !== null;
  }

  getContacts(): Contact[] {
    return this.getStorage<Contact[]>(STORAGE_KEYS.CONTACTS, []);
  }

  saveContacts(contacts: Contact[]): void {
    this.setStorage(STORAGE_KEYS.CONTACTS, contacts);
  }

  hasMessages(contactId: string): boolean {
    const all = this.getStorage<Record<string, Message[]>>(STORAGE_KEYS.MESSAGES, {});
    return Boolean(all[contactId] && all[contactId].length > 0);
  }

  getMessages(contactId: string): Message[] {
    const all = this.getStorage<Record<string, Message[]>>(STORAGE_KEYS.MESSAGES, {});
    return all[contactId] || [];
  }

  addMessage(contactId: string, message: Message): Message[] {
    const all = this.getStorage<Record<string, Message[]>>(STORAGE_KEYS.MESSAGES, {});
    const list = all[contactId] || [];
    const updated = list.some((existing) => existing.id === message.id)
      ? list.map((existing) => existing.id === message.id ? message : existing)
      : [...list, message];
    all[contactId] = updated;
    this.setStorage(STORAGE_KEYS.MESSAGES, all);
    return updated;
  }

  getSuggestion(contactId: string): Suggestion | null {
    const all = this.getStorage<Record<string, Suggestion>>(STORAGE_KEYS.SUGGESTIONS, {});
    return all[contactId] || null;
  }

  saveSuggestion(contactId: string, suggestion: Suggestion): void {
    const all = this.getStorage<Record<string, Suggestion>>(STORAGE_KEYS.SUGGESTIONS, {});
    all[contactId] = suggestion;
    this.setStorage(STORAGE_KEYS.SUGGESTIONS, all);
  }

  hasHeuristics(): boolean {
    return localStorage.getItem(STORAGE_KEYS.HEURISTICS) !== null;
  }

  getHeuristics(): HeuristicRule[] {
    return this.getStorage<HeuristicRule[]>(STORAGE_KEYS.HEURISTICS, []);
  }

  saveHeuristics(heuristics: HeuristicRule[]): void {
    this.setStorage(STORAGE_KEYS.HEURISTICS, heuristics);
  }

  deleteHeuristic(id: string): void {
    const list = this.getHeuristics().filter(h => h.id !== id);
    this.saveHeuristics(list);
  }

  hasMemoryFacts(): boolean {
    return localStorage.getItem(STORAGE_KEYS.MEMORY_FACTS) !== null;
  }

  getMemoryFacts(contactId: string): MemoryFact[] {
    const all = this.getStorage<MemoryFact[]>(STORAGE_KEYS.MEMORY_FACTS, []);
    return all.filter(f => f.contactId === contactId);
  }

  addMemoryFact(fact: MemoryFact): void {
    const all = this.getStorage<MemoryFact[]>(STORAGE_KEYS.MEMORY_FACTS, []);
    this.setStorage(STORAGE_KEYS.MEMORY_FACTS, [fact, ...all]);
  }

  deleteMemoryFact(id: string): void {
    const all = this.getStorage<MemoryFact[]>(STORAGE_KEYS.MEMORY_FACTS, []);
    this.setStorage(STORAGE_KEYS.MEMORY_FACTS, all.filter(f => f.id !== id));
  }

  hasReports(contactId: string): boolean {
    const all = this.getStorage<Record<string, Record<string, ContactReport>>>(STORAGE_KEYS.REPORTS, {});
    return Boolean(all[contactId]);
  }

  getReports(contactId: string): Record<string, ContactReport> {
    const all = this.getStorage<Record<string, Record<string, ContactReport>>>(STORAGE_KEYS.REPORTS, {});
    return all[contactId] || {};
  }

  saveReport(contactId: string, period: string, report: ContactReport): void {
    const all = this.getStorage<Record<string, Record<string, ContactReport>>>(STORAGE_KEYS.REPORTS, {});
    if (!all[contactId]) all[contactId] = {};
    all[contactId][period] = report;
    this.setStorage(STORAGE_KEYS.REPORTS, all);
  }

  hasAISettings(): boolean {
    if (typeof localStorage === 'undefined') return false;
    return localStorage.getItem(STORAGE_KEYS.AI_SETTINGS) !== null;
  }

  getAISettings(): AISettings {
    const settings = this.getStorage<AISettings>(STORAGE_KEYS.AI_SETTINGS, {
      preferredProvider: 'gemini',
      geminiModel: 'gemini-1.5-flash',
      openrouterBaseUrl: 'https://openrouter.ai/api/v1',
      openrouterModel: 'meta-llama/llama-3.3-70b-instruct:free',
      anthropicModel: 'claude-3-5-sonnet-20241022',
      filterExplicit: true,
      quietHoursStart: '23:30',
      quietHoursEnd: '08:30',
      minDelaySeconds: 180,
      maxDelaySeconds: 420,
    });
    const clean = omitProviderKeys(settings);
    delete clean.customInstructions;
    return clean;
  }

  saveAISettings(settings: AISettings): void {
    const clean = omitProviderKeys(settings);
    delete clean.customInstructions;
    this.setStorage(STORAGE_KEYS.AI_SETTINGS, clean);
  }
}

export const localStore = new DataStore();

// --- Sync status: surfaced in the UI instead of silently masking failures ---
export interface SyncIssue {
  id: string;
  message: string;
  severity: 'warning' | 'error';
  at: string;
}

type SyncListener = (issue: SyncIssue) => void;
const syncListeners = new Set<SyncListener>();
const recentIssues = new Map<string, number>();

export function subscribeSyncIssues(listener: SyncListener): () => void {
  syncListeners.add(listener);
  return () => {
    syncListeners.delete(listener);
  };
}

export function reportSyncIssue(message: string, severity: 'warning' | 'error' = 'warning'): void {
  const now = Date.now();
  const last = recentIssues.get(message);
  if (last && now - last < 30_000) return; // de-duplicate bursts
  recentIssues.set(message, now);
  const issue: SyncIssue = {
    id: `sync-${now}-${Math.random().toString(36).slice(2, 8)}`,
    message,
    severity,
    at: new Date(now).toISOString(),
  };
  console.warn(`[Sync] ${message}`);
  syncListeners.forEach((l) => l(issue));
}

type BackendResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status?: number; error: string; body?: unknown };

/**
 * Backend-for-Frontend request helper. All data operations go through the VPS backend,
 * which talks to Supabase with the service role. The browser never queries Supabase tables directly.
 */
async function backendRequest<T>(path: string, init: RequestInit = {}): Promise<BackendResult<T>> {
  try {
    const res = await fetch(`${getVpsEndpoint()}${path}`, {
      ...init,
      headers: getAuthHeaders((init.headers as Record<string, string> | undefined) || {}),
    });
    const body = (await res.json().catch(() => null)) as { success?: boolean; data?: T; error?: string } | null;
    if (res.ok && body && body.success !== false) {
      return { ok: true, status: res.status, data: body.data as T };
    }
    const reason =
      res.status === 401 || res.status === 403
        ? `authentication failed (HTTP ${res.status}); check the Backend API key in Settings`
        : body?.error || res.statusText || `HTTP ${res.status}`;
    return { ok: false, status: res.status, error: reason, body };
  } catch (err) {
    return {
      ok: false,
      error: `backend unreachable (${err instanceof Error ? err.message : String(err)})`,
    };
  }
}

// --- Universal API Methods (Backend First, explicit offline fallback) ---

async function loadMockContactsOnce(): Promise<Contact[]> {
  if (!localStore.hasContacts()) {
    const { INITIAL_CONTACTS } = await getMockData();
    localStore.saveContacts(INITIAL_CONTACTS);
    return INITIAL_CONTACTS;
  }
  return localStore.getContacts();
}

export async function apiFetchContacts(): Promise<Contact[]> {
  const r = await backendRequest<Contact[]>('/api/contacts');
  if (r.ok) {
    const contacts = Array.isArray(r.data) ? r.data : [];
    localStore.saveContacts(contacts);
    return contacts;
  }
  reportSyncIssue(`Could not load contacts from the backend: ${r.error}. Showing offline demo/cached data.`, 'error');
  return loadMockContactsOnce();
}

export async function apiSaveContact(contact: Contact): Promise<Contact> {
  const current = localStore.getContacts();
  const index = current.findIndex((c) => c.id === contact.id);
  const writeLocal = (list: Contact[]) => localStore.saveContacts(list);
  if (index >= 0) {
    const next = [...current];
    next[index] = contact;
    writeLocal(next);
  } else {
    writeLocal([contact, ...current]);
  }

  const payload = JSON.stringify(contact);
  let r = await backendRequest<Contact>(`/api/contacts/${encodeURIComponent(contact.id)}`, {
    method: 'PUT',
    body: payload,
  });
  if (!r.ok && r.status === 404) {
    r = await backendRequest<Contact>('/api/contacts', { method: 'POST', body: payload });
  }

  if (r.ok && r.data) {
    const saved = r.data;
    const latest = localStore.getContacts();
    const replaced = latest.some((c) => c.id === contact.id)
      ? latest.map((c) => (c.id === contact.id ? saved : c))
      : [saved, ...latest];
    writeLocal(replaced);
    return saved;
  }

  reportSyncIssue(`Contact "${contact.name}" was saved on this device only: ${r.ok ? 'empty response' : r.error}`, 'error');
  return contact;
}

export async function apiFetchMessages(contactId: string): Promise<Message[]> {
  const r = await backendRequest<Message[]>(`/api/messages/${encodeURIComponent(contactId)}`);
  if (r.ok) {
    return Array.isArray(r.data) ? r.data : [];
  }
  reportSyncIssue(`Could not load messages from the backend: ${r.error}. Showing offline data.`, 'error');
  if (!localStore.hasMessages(contactId)) {
    const { INITIAL_MESSAGES } = await getMockData();
    return INITIAL_MESSAGES[contactId] || [];
  }
  return localStore.getMessages(contactId);
}

export function getVpsEndpoint(): string {
  const envVps = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_BACKEND_URL) || '';
  const stored = typeof localStorage !== 'undefined' ? localStorage.getItem('vibe_vps_endpoint') : null;
  return (stored || envVps || 'http://localhost:3001').replace(/\/$/, '');
}

export async function apiSendMessage(
  contactId: string,
  text: string,
  platform: Contact['platform'],
  deliveryId: string = crypto.randomUUID()
): Promise<Message> {
  const base: Message = {
    id: deliveryId,
    contactId,
    platform,
    sender: 'me',
    text,
    timestamp: new Date().toISOString(),
    status: 'pending_approval',
  };

  const result = await backendRequest<Message>('/api/messages/send', {
    method: 'POST',
    body: JSON.stringify({ contactId, text, platform, deliveryId }),
  });

  let message: Message;
  if (result.ok) {
    message = { ...base, ...result.data };
  } else {
    const response = result.body as { data?: Message; error?: string } | null | undefined;
    const status = response?.data?.status ?? (
      result.status === undefined || result.status >= 500 ? 'delivery_uncertain' : 'failed'
    );
    message = { ...base, ...response?.data, status };
    const notice = status === 'delivery_uncertain'
      ? 'Delivery could not be confirmed. Check the conversation before sending again.'
      : `Message could not be sent to ${platform}. ${response?.error || result.error}`;
    reportSyncIssue(notice, 'error');
  }

  localStore.addMessage(contactId, message);
  return message;
}

export async function apiReceiveIncomingMessage(
  contact: Contact,
  text: string
): Promise<{ message: Message; suggestion: Suggestion }> {
  const localMessage: Message = {
    id: 'm-' + Date.now(),
    contactId: contact.id,
    platform: contact.platform,
    sender: 'them',
    text,
    timestamp: new Date().toISOString(),
    status: 'received',
  };

  const r = await backendRequest<{ message?: Message; suggestion?: Suggestion }>('/api/messages/incoming', {
    method: 'POST',
    body: JSON.stringify({ contactId: contact.id, text, platform: contact.platform }),
  });

  if (r.ok && r.data?.suggestion) {
    const message = r.data.message || localMessage;
    localStore.addMessage(contact.id, message);
    localStore.saveSuggestion(contact.id, r.data.suggestion);
    return { message, suggestion: r.data.suggestion };
  }

  if (!r.ok) {
    reportSyncIssue(`Incoming message was not synced to the backend: ${r.error}. Suggestions were generated locally.`, 'warning');
  }

  localStore.addMessage(contact.id, localMessage);
  const suggestion = await apiGenerateCopilotSuggestions(contact, text);
  return { message: localMessage, suggestion };
}

export async function apiGenerateCopilotSuggestions(
  contact: Contact, 
  incomingMessage: string
): Promise<Suggestion> {
  const vpsUrl = getVpsEndpoint();

  // 1. Try Oracle VPS Backend Suggestion Engine first
  try {
    const res = await fetch(`${vpsUrl}/api/suggest/generate`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ contactId: contact.id, forceAI: false }),
    });
    if (res.ok) {
      const json = await res.json();
      if (json.success && json.data) {
        localStore.saveSuggestion(contact.id, json.data);
        return json.data;
      }
    }
  } catch {
    // VPS unreachable, proceed to browser-side Heuristics -> BYOK AI -> Algorithmic fallback
  }

  // 2. Evaluate Client-Side Laya System-1 Decision Matrix (Intent × Situation × Personality)
  const history = localStore.getMessages(contact.id);
  const layaMatrix = await analyzeLayaDecisionMatrix(incomingMessage, history, contact);

  // 3. Evaluate Instant Heuristics Rules (Zero Cost, 0ms)
  const rules = localStore.getHeuristics().filter(r => r.enabled).sort((a, b) => {
    const aBoost = a.targetIntent && a.targetIntent === layaMatrix.intent.choice ? 50 : 0;
    const bBoost = b.targetIntent && b.targetIntent === layaMatrix.intent.choice ? 50 : 0;
    return (b.priority + bBoost) - (a.priority + aBoost);
  });
  const cleanMsg = incomingMessage.trim();
  for (const rule of rules) {
    let matched = false;
    try {
      if (rule.targetIntent && rule.targetIntent === layaMatrix.intent.choice && layaMatrix.intent.confidence >= 0.85) {
        matched = true;
      } else if (rule.isRegex) {
        matched = new RegExp(rule.pattern, 'i').test(cleanMsg);
      } else {
        matched = cleanMsg.toLowerCase().includes(rule.pattern.toLowerCase());
      }
    } catch {
      matched = false;
    }

    if (matched && rule.responseTemplates.length > 0) {
      const labels: Array<'Playful & Teasing' | 'Smooth & Chill' | 'Deep & Connecting'> = [
        'Playful & Teasing',
        'Smooth & Chill',
        'Deep & Connecting',
      ];
      const options: SuggestionOption[] = rule.responseTemplates.slice(0, 3).map((tpl, idx) => ({
        toneLabel: labels[idx] || 'Playful & Teasing',
        text: tpl.replace(/\{name\}/gi, contact.name.split(' ')[0]),
        whyItWorks: rule.explanation,
        antiDryTactics: ['Instant Heuristic Match', `Trigger: ${rule.name}`, `Intent: ${layaMatrix.intent.choice}`],
      }));
      const heuristicSug: Suggestion = {
        id: 'sug-' + Date.now(),
        contactId: contact.id,
        incomingMessageId: 'latest',
        options,
        layaAnalysis: layaMatrix,
        generatedBy: 'heuristics',
        createdAt: new Date().toISOString(),
      };
      localStore.saveSuggestion(contact.id, heuristicSug);
      return heuristicSug;
    }
  }

  // 4. Dynamic Personality Synthesizer (55 presets + 13 response strategies + blending + zero repetition)
  const previousReplies = localStore.getMessages(contact.id).map(m => m.text);
  const personalityOptions = generateDynamicPersonalityReplies({
    contact,
    incomingMessage,
    recentResponses: previousReplies,
    layaDecision: layaMatrix,
    allowExplicit18Plus: contact.personality?.allowExplicit18Plus || false,
  });

  const suggestion: Suggestion = {
    id: 'sug-' + Date.now(),
    contactId: contact.id,
    incomingMessageId: 'latest',
    options: personalityOptions,
    layaAnalysis: layaMatrix,
    generatedBy: 'laya',
    createdAt: new Date().toISOString(),
  };

  localStore.saveSuggestion(contact.id, suggestion);
  return suggestion;
}

// --- Authenticated Chat and Settings API ---
export function recentChatMessages(messages: readonly ChatMessage[]): ChatMessage[] {
  const recent: ChatMessage[] = [];
  let remaining: number = CHAT_LIMITS.historyCharacters;
  for (const message of messages.slice(-CHAT_LIMITS.messages).reverse()) {
    const content = message.content.slice(0, CHAT_LIMITS.messageCharacters);
    if (content.length > remaining) break;
    recent.unshift({ role: message.role, content });
    remaining -= content.length;
  }
  if (recent[0]?.role === 'assistant') recent.shift();
  return recent;
}

export async function apiChat(
  messages: readonly ChatMessage[],
  provider: AIProvider | undefined,
  customInstructions: string,
  signal: AbortSignal,
): Promise<ChatResponse> {
  const timeout = AbortSignal.timeout(95000);
  const result = await backendRequest<ChatResponse>('/api/chat', {
    redirect: 'error',
    method: 'POST',
    body: JSON.stringify({
      messages: recentChatMessages(messages),
      provider,
      customInstructions: customInstructions.trim() || undefined,
    }),
    signal: AbortSignal.any([signal, timeout]),
  });
  if (result.ok && typeof result.data?.text === 'string' && result.data.text.trim() &&
    AI_PROVIDERS.includes(result.data.provider) && typeof result.data.model === 'string') {
    return result.data;
  }
  if (result.status === 401 || result.status === 403) throw new Error('Check the Backend API key in Settings.');
  if (result.status === 422) throw new Error('Choose a configured AI provider or update your provider in Settings.');
  if (result.status === 429) throw new Error('Chat is rate limited. Wait a moment and try again.');
  if (result.status === 504 || timeout.aborted) throw new Error('The AI provider took too long to respond. Try again.');
  if (result.status === 502) throw new Error('The AI provider could not respond. Check its configuration or choose another provider.');
  throw new Error('Chat is unavailable. Check your VPS connection in Settings.');
}

export type ServerAISettings = AISettings & Partial<Record<
  `${AIProvider}Configured` | `${AIProvider}ApiKeyConfigured` | `${AIProvider}ApiKeyStored`,
  boolean
>>;

export function isProviderConfigured(settings: ServerAISettings, provider: AIProvider): boolean {
  const fields = HOSTED_PROVIDERS.find(({ id }) => id === provider);
  return settings[`${provider}Configured`] ?? settings[`${provider}ApiKeyConfigured`] ??
    (fields ? isMaskedKey(settings[fields.keyField]) : Boolean(settings.ollamaModel));
}

export async function apiFetchSettings(signal?: AbortSignal): Promise<ServerAISettings | null> {
  const result = await backendRequest<ServerAISettings>('/api/settings', { signal, redirect: 'error' });
  return result.ok ? result.data ?? null : null;
}

export async function apiSaveSettings(settings: Partial<AISettings>): Promise<ServerAISettings> {
  const updates = { ...settings };
  for (const { keyField } of HOSTED_PROVIDERS) {
    if (isMaskedKey(updates[keyField])) delete updates[keyField];
  }

  localStore.saveAISettings({ ...localStore.getAISettings(), ...updates });
  const result = await backendRequest<ServerAISettings>('/api/settings', {
    redirect: 'error',
    method: 'PUT',
    body: JSON.stringify(updates),
    signal: AbortSignal.timeout(15000),
  });
  if (!result.ok && (result.status === 401 || result.status === 403)) {
    throw new Error('The VPS rejected the Backend API key. Check your connection settings.');
  }
  if (!result.ok && result.status === 400) {
    throw new Error('The VPS rejected these settings. Check the model names and field lengths.');
  }
  if (!result.ok || !result.data) throw new Error('The VPS did not confirm the update. Check its connection and try again.');
  return result.data;
}

// --- Heuristics API ---
export async function apiFetchHeuristics(): Promise<HeuristicRule[]> {
  const vpsUrl = getVpsEndpoint();
  try {
    const res = await fetch(`${vpsUrl}/api/rules`, {
      headers: getAuthHeaders(),
    });
    if (res.ok) {
      const json = await res.json();
      if (json.success && Array.isArray(json.data) && json.data.length > 0) {
        localStore.saveHeuristics(json.data);
        return json.data;
      }
    } else {
      console.warn(`Backend fetch rules returned HTTP ${res.status}: ${res.statusText}`);
    }
  } catch (err) {
    console.warn('Backend offline, using local heuristics store:', err);
  }

  if (!localStore.hasHeuristics()) {
    const { INITIAL_HEURISTICS } = await getMockData();
    localStore.saveHeuristics(INITIAL_HEURISTICS);
    return INITIAL_HEURISTICS;
  }
  return localStore.getHeuristics();
}

export async function apiSaveHeuristic(rule: HeuristicRule): Promise<HeuristicRule> {
  // Always update local store first
  const current = localStore.getHeuristics();
  const updated = [rule, ...current.filter(r => r.id !== rule.id)];
  localStore.saveHeuristics(updated);

  const vpsUrl = getVpsEndpoint();
  const res = await fetch(`${vpsUrl}/api/rules`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(rule),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Failed to save heuristic rule on backend (${res.status}): ${errText || res.statusText}`);
  }
  const json = await res.json();
  if (json.success && json.data) {
    return json.data;
  }
  return rule;
}

export async function apiUpdateHeuristic(id: string, updates: Partial<HeuristicRule>): Promise<HeuristicRule | null> {
  const current = localStore.getHeuristics();
  let updatedRule: HeuristicRule | null = null;
  const updatedList = current.map(r => {
    if (r.id === id) {
      updatedRule = { ...r, ...updates };
      return updatedRule;
    }
    return r;
  });
  localStore.saveHeuristics(updatedList);

  const vpsUrl = getVpsEndpoint();
  const res = await fetch(`${vpsUrl}/api/rules/${id}`, {
    method: 'PUT',
    headers: getAuthHeaders(),
    body: JSON.stringify(updates),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Failed to update heuristic rule on backend (${res.status}): ${errText || res.statusText}`);
  }
  return updatedRule;
}

export async function apiDeleteHeuristic(id: string): Promise<void> {
  localStore.deleteHeuristic(id);

  const vpsUrl = getVpsEndpoint();
  const res = await fetch(`${vpsUrl}/api/rules/${id}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Failed to delete heuristic rule on backend (${res.status}): ${errText || res.statusText}`);
  }
}

// --- Memory Facts API ---
export async function apiFetchMemoryFacts(contactId: string): Promise<MemoryFact[]> {
  const vpsUrl = getVpsEndpoint();
  try {
    const res = await fetch(`${vpsUrl}/api/contacts/${contactId}/facts`, {
      headers: getAuthHeaders(),
    });
    if (res.ok) {
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        return json.data;
      }
    } else {
      console.warn(`Backend fetch memory facts returned HTTP ${res.status}: ${res.statusText}`);
    }
  } catch (err) {
    console.warn('Backend memory facts offline, using local store:', err);
  }

  if (!localStore.hasMemoryFacts()) {
    const { INITIAL_MEMORY_FACTS } = await getMockData();
    return INITIAL_MEMORY_FACTS.filter(f => f.contactId === contactId);
  }
  return localStore.getMemoryFacts(contactId);
}

export async function apiAddMemoryFact(contactId: string, category: MemoryFact['category'], fact: string): Promise<MemoryFact> {
  const newFact: MemoryFact = {
    id: 'mem-' + Date.now(),
    contactId,
    category,
    fact,
    detectedAt: new Date().toISOString(),
  };

  localStore.addMemoryFact(newFact);

  const vpsUrl = getVpsEndpoint();
  const res = await fetch(`${vpsUrl}/api/contacts/${contactId}/facts`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({ category, fact }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Failed to add memory fact on backend (${res.status}): ${errText || res.statusText}`);
  }
  const json = await res.json();
  if (json.success && json.data) {
    return json.data;
  }
  return newFact;
}

export async function apiDeleteMemoryFact(contactId: string, factId: string): Promise<void> {
  localStore.deleteMemoryFact(factId);

  const vpsUrl = getVpsEndpoint();
  const res = await fetch(`${vpsUrl}/api/contacts/${contactId}/facts/${factId}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Failed to delete memory fact on backend (${res.status}): ${errText || res.statusText}`);
  }
}

export async function apiGenerateReport(
  contactId: string,
  period: 'daily' | 'weekly' | 'monthly' | 'yearly'
): Promise<ContactReport> {
  const r = await backendRequest<ContactReport>('/api/reports/generate', {
    method: 'POST',
    body: JSON.stringify({ contactId, period }),
  });
  if (!r.ok) {
    // Never fabricate telemetry: surface the failure to the caller instead.
    throw new Error(`Failed to generate report on the backend: ${r.error}`);
  }
  localStore.saveReport(contactId, period, r.data);
  return r.data;
}
