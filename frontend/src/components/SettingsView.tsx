import React, { useState, useEffect, useRef } from 'react';
import { AI_PROVIDERS, CHAT_LIMITS, type AIProvider, type AISettings } from '../types';
import { 
  Settings, 
  Database, 
  ShieldCheck, 
  Clock, 
  Server, 
  Check, 
  Eye, 
  EyeOff, 
  RefreshCw,
  Sparkles,
  Flame,
  Lock,
  Globe
} from 'lucide-react';
import { 
  getSupabaseCredentials, 
  saveSupabaseCredentials, 
  localStore, 
  getBackendApiKey, 
  saveBackendApiKey,
  isRememberApiKeyEnabled,
  isMaskedKey,
  apiFetchSettings,
  apiSaveSettings,
  getVpsEndpoint,
  isProviderConfigured,
  omitProviderKeys,
  type ServerAISettings,
} from '../lib/supabase';

import { HOSTED_PROVIDERS, PROVIDER_LABELS, type ProviderKeyField } from '../lib/aiProviders';

function readProviderSettings(settings: ServerAISettings) {
  const available = Object.fromEntries(
    AI_PROVIDERS.map((provider) => [provider, isProviderConfigured(settings, provider)]),
  );
  const savedKeys = new Set(
    HOSTED_PROVIDERS.filter(({ id, keyField }) => settings[`${id}ApiKeyStored`] ?? isMaskedKey(settings[keyField]))
      .map(({ keyField }) => keyField),
  );
  const safeSettings = omitProviderKeys(settings) as Omit<ServerAISettings, ProviderKeyField>;
  for (const provider of AI_PROVIDERS) {
    delete safeSettings[`${provider}Configured`];
    delete safeSettings[`${provider}ApiKeyConfigured`];
    delete safeSettings[`${provider}ApiKeyStored`];
  }
  return { available, savedKeys, safeSettings };
}

interface SettingsViewProps {
  onRefreshCredentials: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({ onRefreshCredentials }) => {
  const currentCredentials = getSupabaseCredentials();
  const [supabaseUrl, setSupabaseUrl] = useState(currentCredentials.url);
  const [supabaseKey, setSupabaseKey] = useState(currentCredentials.anonKey);
  const [showKey, setShowKey] = useState(false);
  const [dbSaveSuccess, setDbSaveSuccess] = useState(false);
  const [isTestingDb, setIsTestingDb] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);

  // AI & Anti-ban settings
  const [aiSettings, setAiSettings] = useState<AISettings>(() => {
    const s = localStore.getAISettings();
    return {
      ...s,
      timezone: s.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      dailyCapPerContact: s.dailyCapPerContact ?? 50,
      requireApprovalForAll: s.requireApprovalForAll ?? false,
    };
  });
  const originalAiSettings = useRef(aiSettings);
  const [availableProviders, setAvailableProviders] = useState<Partial<Record<AIProvider, boolean>>>({});
  const [savedKeys, setSavedKeys] = useState<ReadonlySet<ProviderKeyField>>(() => new Set());
  const [keyEdits, setKeyEdits] = useState<Partial<Record<ProviderKeyField, string | null>>>({});
  const [isLoadingSettings, setIsLoadingSettings] = useState(true);
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  const [vpsEndpoint, setVpsEndpoint] = useState(getVpsEndpoint);
  const [apiKey, setApiKey] = useState(getBackendApiKey);
  const [rememberKey, setRememberKey] = useState(isRememberApiKeyEnabled);
  const [showApiKey, setShowApiKey] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]);
    void apiFetchSettings(signal).then((serverSettings) => {
      if (controller.signal.aborted) return;
      if (serverSettings) {
        const { available, savedKeys: storedKeys, safeSettings } = readProviderSettings(serverSettings);
        const settings = {
          ...originalAiSettings.current,
          ...safeSettings,
          timezone: safeSettings.timezone || originalAiSettings.current.timezone,
        };
        originalAiSettings.current = settings;
        setAiSettings(settings);
        setAvailableProviders(available);
        setSavedKeys(storedKeys);
      }
      setIsLoadingSettings(false);
    });

    return () => controller.abort();
  }, []);

  const handleSaveSupabase = () => {
    saveSupabaseCredentials(supabaseUrl, supabaseKey);
    setDbSaveSuccess(true);
    onRefreshCredentials();
    setTimeout(() => setDbSaveSuccess(false), 2500);
  };

  const handleTestSupabase = async () => {
    setIsTestingDb(true);
    setTestResult(null);
    try {
      const trimmedUrl = supabaseUrl.trim().replace(/\/+$/, '');
      if (!/^https:\/\/[a-zA-Z0-9.-]+\.supabase\.co$/i.test(trimmedUrl) && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(trimmedUrl)) {
        setTestResult('Invalid Supabase URL. Expected https://<project>.supabase.co');
        return;
      }
      const res = await fetch(`${trimmedUrl}/rest/v1/`, {
        headers: { apikey: supabaseKey },
      });
      if (res.ok) {
        setTestResult('Connected successfully to Supabase REST Gateway!');
      } else if (res.status === 401 || res.status === 403) {
        setTestResult(`Authentication failed (HTTP ${res.status}): Invalid Anon Key or blocked by RLS.`);
      } else {
        setTestResult(`Gateway responded with HTTP status: ${res.status}`);
      }
    } catch {
      setTestResult('Connection failed: Unable to reach the specified Supabase URL.');
    } finally {
      setIsTestingDb(false);
    }
  };

  const handleSaveAISettings = async () => {
    setIsSavingSettings(true);
    setSaveFeedback(null);
    const cleanedVps = vpsEndpoint.trim().replace(/\/+$/, '');
    try {
      if (cleanedVps) {
        const endpoint = new URL(cleanedVps);
        if (!['http:', 'https:'].includes(endpoint.protocol) || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
          throw new TypeError();
        }
      }
      localStorage.setItem('vibe_vps_endpoint', cleanedVps);
      saveBackendApiKey(apiKey, rememberKey);

      const payload = Object.fromEntries(
        Object.entries(aiSettings).filter(([name, value]) =>
          name !== 'ollamaModel' && value !== originalAiSettings.current[name as keyof AISettings],
        ),
      ) as Partial<AISettings>;
      for (const { keyField } of HOSTED_PROVIDERS) {
        const draft = keyEdits[keyField];
        if (draft === null) payload[keyField] = '';
        else if (draft?.trim()) payload[keyField] = draft.trim();
      }

      const updated = await apiSaveSettings(payload);
      const { available, savedKeys: storedKeys, safeSettings } = readProviderSettings(updated);
      const confirmedSettings = { ...aiSettings, ...safeSettings };
      originalAiSettings.current = confirmedSettings;
      setAiSettings((current) => current === aiSettings ? confirmedSettings : current);
      setAvailableProviders(available);
      setSavedKeys(storedKeys);
      setKeyEdits({});
      setSaveFeedback({ ok: true, message: 'Settings saved on the VPS.' });
    } catch (error) {
      setSaveFeedback({
        ok: false,
        message: error instanceof TypeError
          ? 'Enter an HTTP or HTTPS backend URL without credentials, query parameters, or fragments.'
          : error instanceof Error ? error.message : 'Could not save settings on the VPS.',
      });
    } finally {
      setIsSavingSettings(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-20">
      
      {/* Settings Header */}
      <div className="glass-card p-5 border-slate-800">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-fuchsia-500/10 text-fuchsia-400 border border-fuchsia-500/20">
            <Settings className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-extrabold text-white tracking-tight">System & Engine Settings</h2>
            <p className="text-xs text-slate-400">
              Configure Supabase Cloud Database, Bring-Your-Own-Key (BYOK) AI models, and Anti-Ban Guardrails
            </p>
          </div>
        </div>
      </div>

      {/* 1. Supabase Connection Settings */}
      <div className="glass-card p-6 border-slate-800 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800/80">
          <div className="flex items-center gap-2">
            <Database className="w-5 h-5 text-emerald-400" />
            <h3 className="text-sm font-bold uppercase tracking-wider text-slate-200">
              Supabase Free Tier Connection
            </h3>
          </div>
          <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
            currentCredentials.isConfigured 
              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' 
              : 'bg-slate-800 text-slate-400 border-slate-700'
          }`}>
            {currentCredentials.isConfigured ? 'Configured' : 'Using Local Storage Fallback'}
          </span>
        </div>

        <p className="text-xs text-slate-300 leading-relaxed">
          The app works 100% offline with zero configuration using local reactive storage. Connect your free Supabase PostgreSQL project to synchronize contacts, chat logs, and reports across all your devices and the Oracle VPS backend.
        </p>

        <div className="space-y-3">
          <div>
            <label className="text-xs font-semibold text-slate-300 block mb-1">Project URL</label>
            <input
              type="text"
              value={supabaseUrl}
              onChange={(e) => setSupabaseUrl(e.target.value)}
              placeholder="https://xyzproject.supabase.co"
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-100 font-mono focus:outline-none focus:border-fuchsia-500"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-slate-300">Anon Public Key</label>
              <button
                type="button"
                onClick={() => setShowKey(!showKey)}
                className="text-xs text-slate-400 hover:text-slate-200 flex items-center gap-1"
              >
                {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                <span>{showKey ? 'Hide' : 'Reveal'}</span>
              </button>
            </div>
            <input
              type={showKey ? 'text' : 'password'}
              value={supabaseKey}
              onChange={(e) => setSupabaseKey(e.target.value)}
              placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6..."
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-100 font-mono focus:outline-none focus:border-fuchsia-500"
            />
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <button
            onClick={handleTestSupabase}
            disabled={isTestingDb || !supabaseUrl}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 transition-all disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isTestingDb ? 'animate-spin' : ''}`} />
            <span>Test Connection</span>
          </button>

          <button
            onClick={handleSaveSupabase}
            className="flex items-center gap-2 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-md transition-all"
          >
            <Check className="w-4 h-4" />
            <span>{dbSaveSuccess ? 'Saved & Synced!' : 'Save Supabase Keys'}</span>
          </button>
        </div>

        {testResult && (
          <div className="p-3 rounded-xl bg-slate-950 text-xs font-mono text-emerald-400 border border-slate-800">
            {testResult}
          </div>
        )}
      </div>

      {/* 2. Bring Your Own Key (BYOK) AI Settings */}
      <div className="glass-card p-6 border-slate-800 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800/80">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-fuchsia-400" />
            <h3 className="text-sm font-bold uppercase tracking-wider text-slate-200">
              AI Engines
            </h3>
          </div>
        </div>

        <fieldset disabled={isLoadingSettings || isSavingSettings} className="space-y-5 disabled:opacity-70">
          {isLoadingSettings
            ? <p role="status" className="text-xs text-slate-400">Loading provider settings from the VPS…</p>
            : Object.keys(availableProviders).length === 0 && <p className="text-xs text-amber-300">Connect to the VPS to see which providers are configured.</p>}
          <div>
            <label htmlFor="preferred-ai-provider" className="text-xs font-semibold text-slate-300 block mb-2">Preferred AI provider</label>
            <select
              id="preferred-ai-provider"
              value={aiSettings.preferredProvider}
              onChange={(e) => setAiSettings({ ...aiSettings, preferredProvider: e.target.value as AISettings['preferredProvider'] })}
              className="w-full sm:max-w-xs bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-fuchsia-500"
            >
              {AI_PROVIDERS.map((provider) => <option key={provider} value={provider}>{PROVIDER_LABELS[provider]}</option>)}
              <option value="heuristics_only">Heuristics only</option>
            </select>
          </div>

          <div className="space-y-2">
            <p className="text-xs text-slate-400">Enter or clear the keys for any provider. A blank model uses the provider default.</p>
            <div className="grid sm:grid-cols-2 gap-3">
              {HOSTED_PROVIDERS.map(({ id, keyField, modelField }) => {
                const clearing = keyEdits[keyField] === null;
                const configured = availableProviders[id];
                const saved = savedKeys.has(keyField);
                const label = PROVIDER_LABELS[id];
                return (
                  <div key={id} className="min-w-0 space-y-2.5 bg-slate-950/60 p-3.5 rounded-xl border border-slate-800">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <h4 className="text-sm font-semibold text-slate-200">{label}</h4>
                      {configured && <span className="text-[11px] text-emerald-300">{saved ? 'Saved on VPS' : 'VPS environment key'}</span>}
                    </div>
                    <div>
                      <label htmlFor={keyField} className="text-xs text-slate-300 block mb-1">{label} API key</label>
                      <input
                        id={keyField}
                        type="password"
                        autoComplete="new-password"
                        spellCheck={false}
                        disabled={clearing}
                        value={keyEdits[keyField] ?? ''}
                        onChange={(e) => setKeyEdits((previous) => ({ ...previous, [keyField]: e.target.value }))}
                        placeholder={clearing ? 'Will clear on save' : configured ? 'Enter a new key to replace' : 'Enter API key'}
                        className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-100 font-mono focus:outline-none focus:border-fuchsia-500"
                      />
                      {saved && (
                        <button
                          type="button"
                          onClick={() => setKeyEdits((previous) => ({ ...previous, [keyField]: clearing ? undefined : null }))}
                          className="mt-1 text-xs text-slate-400 hover:text-white underline underline-offset-2"
                        >
                          {clearing ? 'Undo clear' : 'Clear saved key'}
                        </button>
                      )}
                    </div>
                    <div>
                      <label htmlFor={modelField} className="text-xs text-slate-300 block mb-1">{label} model override</label>
                      <input
                        id={modelField}
                        value={aiSettings[modelField] ?? ''}
                        onChange={(e) => setAiSettings({ ...aiSettings, [modelField]: e.target.value })}
                        placeholder="Provider default"
                        maxLength={120}
                        spellCheck={false}
                        className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-100 font-mono focus:outline-none focus:border-fuchsia-500"
                      />
                    </div>
                  </div>
                );
              })}
              <div className="space-y-2 bg-slate-950/60 p-3.5 rounded-xl border border-slate-800">
                <h4 className="text-sm font-semibold text-slate-200">Ollama</h4>
                <p className="text-xs text-slate-400">
                  {aiSettings.ollamaModel ? <>VPS model <strong className="text-slate-200">{aiSettings.ollamaModel}</strong></> : 'Set OLLAMA_MODEL on the VPS to enable Ollama.'}
                </p>
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="global-ai-instructions" className="text-xs font-semibold text-slate-300 block mb-1">Global custom instructions</label>
            <textarea
              id="global-ai-instructions"
              rows={3}
              value={aiSettings.customInstructions ?? ''}
              onChange={(e) => setAiSettings({ ...aiSettings, customInstructions: e.target.value })}
              maxLength={CHAT_LIMITS.instructionsCharacters}
              className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-fuchsia-500"
            />
            <p className="text-xs text-slate-400">Saved on the VPS and used for AI chat and copilot suggestions.</p>
          </div>
        </fieldset>

        {/* Laya Engine & Safe Flirtiness Guardrails */}
        <div className="space-y-3 bg-slate-950/80 p-4 rounded-xl border border-slate-800">
          <div>
            <label className="text-xs font-semibold text-slate-300 block mb-1">
              Custom Laya Microservice URL (Optional)
            </label>
            <input
              type="text"
              value={aiSettings.layaEndpointUrl || ''}
              onChange={(e) => setAiSettings({ ...aiSettings, layaEndpointUrl: e.target.value })}
              placeholder="e.g. http://localhost:8000 or https://hf.space/..."
              className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-100 font-mono focus:outline-none focus:border-fuchsia-500"
            />
            <span className="text-[10px] text-slate-400 mt-1 block">
              Direct connection to Laya Python server (`convaiinnovations/laya`). Defaults to built-in calibrated System-1 router.
            </span>
          </div>

          <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between">
            <div className="flex items-center gap-2 pr-2">
              {aiSettings.filterExplicit ? (
                <ShieldCheck className="w-5 h-5 text-emerald-400 flex-shrink-0" />
              ) : (
                <Flame className="w-5 h-5 text-rose-500 animate-pulse flex-shrink-0" />
              )}
              <div>
                <span className="text-xs font-bold text-white block">
                  {aiSettings.filterExplicit ? 'Safe Flirtiness Filter (Strict Non-Explicit)' : '18+ Spicy / Unfiltered Intimacy Mode'}
                </span>
                <span className="text-[11px] text-slate-400">
                  {aiSettings.filterExplicit
                    ? 'Guarantees banter stays witty, teasing, and romantic without explicit sexual escalation.'
                    : 'Unfiltered 18+ mode enabled. Copilot may generate bold sensual tension and adult banter.'}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setAiSettings({ ...aiSettings, filterExplicit: !aiSettings.filterExplicit })}
              className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                aiSettings.filterExplicit ? 'bg-emerald-600' : 'bg-rose-600'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                  aiSettings.filterExplicit ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>
      </div>

      {/* 3. Anti-Ban Timers, Send Caps & Quiet Hours */}
      <div className="glass-card p-6 border-slate-800 space-y-4">
        <div className="flex items-center gap-2 pb-3 border-b border-slate-800/80">
          <Clock className="w-5 h-5 text-amber-400" />
          <h3 className="text-sm font-bold uppercase tracking-wider text-slate-200">
            Anti-Ban Safety, Send Caps & Quiet Hours
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-xs font-semibold text-slate-300 block mb-1">Timezone (IANA)</label>
            <div className="relative">
              <Globe className="w-3.5 h-3.5 absolute left-3 top-3 text-slate-500" />
              <input
                type="text"
                value={aiSettings.timezone || ''}
                onChange={(e) => setAiSettings({ ...aiSettings, timezone: e.target.value })}
                placeholder="e.g. America/New_York, Asia/Kolkata, UTC"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-100 font-mono focus:outline-none focus:border-fuchsia-500"
              />
            </div>
            <span className="text-[10px] text-slate-400 mt-1 block">Used for accurate local quiet hours calculations</span>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-300 block mb-1">Daily Send Cap Per Contact</label>
            <input
              type="number"
              min="5"
              max="200"
              value={aiSettings.dailyCapPerContact ?? 50}
              onChange={(e) => setAiSettings({ ...aiSettings, dailyCapPerContact: parseInt(e.target.value) || 50 })}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-100 font-mono focus:outline-none focus:border-fuchsia-500"
            />
            <span className="text-[10px] text-slate-400 mt-1 block">Prevents automated spam flags (default: 50 msgs/day)</span>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-300 block mb-1">Quiet Hours Start</label>
            <input
              type="time"
              value={aiSettings.quietHoursStart}
              onChange={(e) => setAiSettings({ ...aiSettings, quietHoursStart: e.target.value })}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-fuchsia-500"
            />
            <span className="text-[10px] text-slate-400 mt-1 block">Late night blackout (e.g. 23:30)</span>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-300 block mb-1">Quiet Hours End</label>
            <input
              type="time"
              value={aiSettings.quietHoursEnd}
              onChange={(e) => setAiSettings({ ...aiSettings, quietHoursEnd: e.target.value })}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-fuchsia-500"
            />
            <span className="text-[10px] text-slate-400 mt-1 block">Morning wake-up boundary (e.g. 08:30)</span>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-300 block mb-1">
              Minimum Delay Jitter: <span className="text-amber-400 font-mono">{aiSettings.minDelaySeconds}s</span>
            </label>
            <input
              type="range"
              min="60"
              max="600"
              step="30"
              value={aiSettings.minDelaySeconds}
              onChange={(e) => setAiSettings({ ...aiSettings, minDelaySeconds: parseInt(e.target.value) })}
              className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-amber-500"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-300 block mb-1">
              Maximum Delay Jitter: <span className="text-amber-400 font-mono">{aiSettings.maxDelaySeconds}s</span>
            </label>
            <input
              type="range"
              min="180"
              max="1200"
              step="30"
              value={aiSettings.maxDelaySeconds}
              onChange={(e) => setAiSettings({ ...aiSettings, maxDelaySeconds: parseInt(e.target.value) })}
              className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-amber-500"
            />
          </div>
        </div>

        {/* Human-in-the-Loop strict approval toggle */}
        <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between">
          <div>
            <span className="text-xs font-bold text-white block">
              Human-in-the-Loop (Require Approval Before Every Send)
            </span>
            <span className="text-[11px] text-slate-400">
              When enabled, automated replies pause in a pending queue until you click "Approve & Dispatch".
            </span>
          </div>
          <button
            type="button"
            onClick={() => setAiSettings({ ...aiSettings, requireApprovalForAll: !aiSettings.requireApprovalForAll })}
            className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
              aiSettings.requireApprovalForAll ? 'bg-fuchsia-600' : 'bg-slate-700'
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                aiSettings.requireApprovalForAll ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </div>

      {/* 4. Oracle VPS WebSocket & Security Settings */}
      <div className="glass-card p-6 border-slate-800 space-y-4">
        <div className="flex items-center gap-2 pb-3 border-b border-slate-800/80">
          <Server className="w-5 h-5 text-cyan-400" />
          <h3 className="text-sm font-bold uppercase tracking-wider text-slate-200">
            Oracle ARM VPS Remote Bridge & Security
          </h3>
        </div>

        <div className="space-y-4">
          <div>
            <label className="text-xs font-semibold text-slate-300 block mb-1">Backend Server / Tunnel URL</label>
            <input
              type="text"
              value={vpsEndpoint}
              onChange={(e) => setVpsEndpoint(e.target.value)}
              placeholder="http://localhost:3001 or https://vps.yourdomain.com"
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-cyan-300 font-mono focus:outline-none focus:border-fuchsia-500"
            />
            <span className="text-[10px] text-slate-400 mt-1 block">
              Dispatches automated replies & streams live Chromium screencast
            </span>
          </div>

          <div>
            <div className="flex justify-between items-center mb-1">
              <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-cyan-400" />
                Backend Security API Key (<code className="text-cyan-300">VIBE_API_KEY</code>)
              </label>
              <button
                type="button"
                onClick={() => setShowApiKey(!showApiKey)}
                className="text-[11px] text-slate-400 hover:text-slate-200 flex items-center gap-1"
              >
                {showApiKey ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                {showApiKey ? 'Hide' : 'Show'}
              </button>
            </div>
            <input
              type={showApiKey ? 'text' : 'password'}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="Optional pre-shared auth key matching server VIBE_API_KEY"
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-100 font-mono focus:outline-none focus:border-cyan-500"
            />
            <div className="flex items-center gap-2 mt-2">
              <input
                type="checkbox"
                id="rememberApiKey"
                checked={rememberKey}
                onChange={(e) => setRememberKey(e.target.checked)}
                className="rounded border-slate-700 bg-slate-900 text-cyan-500 focus:ring-0 focus:ring-offset-0 cursor-pointer"
              />
              <label htmlFor="rememberApiKey" className="text-xs text-slate-300 cursor-pointer select-none">
                Remember on this device (persists in localStorage; default is sessionStorage only)
              </label>
            </div>
            <span className="text-[10px] text-slate-400 mt-1 block">
              Attached as <code className="text-slate-300">X-Vibe-Api-Key</code> to all REST calls and exchanged via <code className="text-slate-300">/api/auth/ws-ticket</code> for WebSocket streams.
            </span>
          </div>
        </div>
      </div>

      {/* Bottom Save All Button */}
      <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
        {saveFeedback && (
          <p role={saveFeedback.ok ? 'status' : 'alert'} className={saveFeedback.ok ? 'text-xs text-emerald-300' : 'text-xs text-rose-300'}>
            {saveFeedback.message}
          </p>
        )}
        <button
          type="button"
          onClick={handleSaveAISettings}
          disabled={isLoadingSettings || isSavingSettings}
          className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-fuchsia-600 to-pink-600 hover:from-fuchsia-500 hover:to-pink-500 text-white text-xs font-bold shadow-glow-pink transition-all"
        >
          <Check className="w-4 h-4" />
          <span>{isSavingSettings ? 'Saving…' : 'Save Engine Settings'}</span>
        </button>
      </div>

    </div>
  );
};
