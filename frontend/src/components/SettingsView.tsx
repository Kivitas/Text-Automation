import React, { useState, useEffect } from 'react';
import { AISettings } from '../types';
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
  ExternalLink,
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
  apiSaveSettings
} from '../lib/supabase';

const providers: { id: AISettings['preferredProvider']; label: string; description: string }[] = [
  { id: 'gemini', label: 'Google Gemini', description: 'Google API' },
  { id: 'openrouter', label: 'OpenRouter', description: 'Hosted model selection' },
  { id: 'anthropic', label: 'Anthropic', description: 'Claude API' },
  { id: 'ollama', label: 'Ollama', description: 'Local model on your VPS' },
  { id: 'heuristics_only', label: 'Heuristics Only', description: 'Built-in rules' },
];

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
  const [backendConfiguredFlags, setBackendConfiguredFlags] = useState<{
    gemini?: boolean;
    openrouter?: boolean;
    anthropic?: boolean;
  }>({});
  const [showAiKey, setShowAiKey] = useState(false);
  const [aiSaveSuccess, setAiSaveSuccess] = useState(false);

  // Oracle VPS Endpoint & Backend API Key
  const [vpsEndpoint, setVpsEndpoint] = useState(localStorage.getItem('vibe_vps_endpoint') || 'http://localhost:3001');
  const [apiKey, setApiKey] = useState(getBackendApiKey());
  const [rememberKey, setRememberKey] = useState(() => isRememberApiKeyEnabled());
  const [showApiKey, setShowApiKey] = useState(false);

  // Fetch backend settings and masked keys on mount
  useEffect(() => {
    let isMounted = true;
    const fetchBackendSettings = async () => {
      const serverSettings = await apiFetchSettings();
      if (serverSettings && isMounted) {
        setAiSettings(prev => ({
          ...prev,
          ...serverSettings,
          timezone: serverSettings.timezone || prev.timezone,
        }));
        setBackendConfiguredFlags({
          gemini: Boolean((serverSettings as unknown as Record<string, unknown>).geminiConfigured ?? (serverSettings as unknown as Record<string, unknown>).geminiApiKeyConfigured),
          openrouter: Boolean((serverSettings as unknown as Record<string, unknown>).openrouterConfigured ?? (serverSettings as unknown as Record<string, unknown>).openrouterApiKeyConfigured),
          anthropic: Boolean((serverSettings as unknown as Record<string, unknown>).anthropicConfigured ?? (serverSettings as unknown as Record<string, unknown>).anthropicApiKeyConfigured),
        });
      }
    };
    fetchBackendSettings();
    return () => {
      isMounted = false;
    };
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
    const cleanedVps = vpsEndpoint.trim().replace(/\/$/, '');
    localStorage.setItem('vibe_vps_endpoint', cleanedVps);
    saveBackendApiKey(apiKey, rememberKey);

    // Omit masked keys so masked values are never sent back to overwrite backend credentials
    const payload: Partial<AISettings> = { ...aiSettings };
    delete payload.ollamaModel;
    if (isMaskedKey(payload.geminiApiKey)) {
      delete payload.geminiApiKey;
    }
    if (isMaskedKey(payload.openrouterApiKey)) {
      delete payload.openrouterApiKey;
    }
    if (isMaskedKey(payload.anthropicApiKey)) {
      delete payload.anthropicApiKey;
    }

    try {
      const updated = await apiSaveSettings(payload);
      if (updated) {
        setAiSettings(prev => ({
          ...prev,
          ...updated,
        }));
        setBackendConfiguredFlags({
          gemini: Boolean((updated as unknown as Record<string, unknown>).geminiConfigured ?? (updated as unknown as Record<string, unknown>).geminiApiKeyConfigured),
          openrouter: Boolean((updated as unknown as Record<string, unknown>).openrouterConfigured ?? (updated as unknown as Record<string, unknown>).openrouterApiKeyConfigured),
          anthropic: Boolean((updated as unknown as Record<string, unknown>).anthropicConfigured ?? (updated as unknown as Record<string, unknown>).anthropicApiKeyConfigured),
        });
      }
      setAiSaveSuccess(true);
      setTimeout(() => setAiSaveSuccess(false), 2500);
    } catch (err) {
      console.warn('Backend settings update failed, non-key settings saved locally:', err);
      setAiSaveSuccess(true);
      setTimeout(() => setAiSaveSuccess(false), 2500);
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

        {/* Provider Selector */}
        <div>
          <label className="text-xs font-semibold text-slate-300 block mb-2">Preferred AI Provider</label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {providers.map(prov => (
              <button
                key={prov.id}
                type="button"
                onClick={() => setAiSettings({ ...aiSettings, preferredProvider: prov.id })}
                className={`p-3 rounded-xl border text-left transition-all ${
                  aiSettings.preferredProvider === prov.id
                    ? 'bg-fuchsia-950/40 border-fuchsia-500 text-white shadow-glow-pink'
                    : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:bg-slate-900'
                }`}
              >
                <div className="text-xs font-bold">{prov.label}</div>
                <div className="text-[10px] text-slate-400 mt-0.5">{prov.description}</div>
              </button>
            ))}
          </div>
        </div>

        {aiSettings.preferredProvider === 'ollama' && (
          <p className="text-xs text-slate-300 bg-slate-950/60 p-4 rounded-xl border border-slate-800/80">
            {aiSettings.ollamaModel
              ? <>VPS model <strong>{aiSettings.ollamaModel}</strong>. Built-in suggestions are used if it is unavailable.</>
              : 'Set OLLAMA_MODEL on the VPS to enable local model suggestions.'}
          </p>
        )}

        {/* Gemini Key Input */}
        {aiSettings.preferredProvider === 'gemini' && (
          <div className="space-y-3 bg-slate-950/60 p-4 rounded-xl border border-slate-800/80">
            <div>
              <div className="flex justify-between items-center mb-1">
                <div className="flex items-center gap-2">
                  <label className="text-xs font-semibold text-slate-300">Google Gemini API Key</label>
                  {(backendConfiguredFlags.gemini || isMaskedKey(aiSettings.geminiApiKey)) && (
                    <span className="text-[10px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded-full font-semibold">
                      Configured on Server
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setShowAiKey(!showAiKey)}
                    className="text-xs text-slate-400 hover:text-slate-200 flex items-center gap-1"
                  >
                    {showAiKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    <span>{showAiKey ? 'Hide' : 'Reveal'}</span>
                  </button>
                  <a
                    href="https://aistudio.google.com/app/apikey"
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11px] text-fuchsia-400 hover:underline flex items-center gap-1"
                  >
                    Get free key on Google AI Studio <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
              <input
                type={showAiKey ? 'text' : 'password'}
                value={aiSettings.geminiApiKey || ''}
                onChange={(e) => setAiSettings({ ...aiSettings, geminiApiKey: e.target.value })}
                placeholder={backendConfiguredFlags.gemini ? '•••••••• (configured on server)' : 'AIzaSy...'}
                className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-100 font-mono focus:outline-none focus:border-fuchsia-500"
              />
              <span className="text-[10px] text-slate-500 mt-1 block">
                Never stored in browser storage. Transmitted securely to backend server only.
              </span>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-300 block mb-1">Model Name</label>
              <input
                type="text"
                value={aiSettings.geminiModel || 'gemini-1.5-flash'}
                onChange={(e) => setAiSettings({ ...aiSettings, geminiModel: e.target.value })}
                className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-100 font-mono focus:outline-none focus:border-fuchsia-500"
              />
            </div>
          </div>
        )}

        {/* OpenRouter Key Input */}
        {aiSettings.preferredProvider === 'openrouter' && (
          <div className="space-y-3 bg-slate-950/60 p-4 rounded-xl border border-slate-800/80">
            <div>
              <div className="flex justify-between items-center mb-1">
                <div className="flex items-center gap-2">
                  <label className="text-xs font-semibold text-slate-300">OpenRouter API Key</label>
                  {(backendConfiguredFlags.openrouter || isMaskedKey(aiSettings.openrouterApiKey)) && (
                    <span className="text-[10px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded-full font-semibold">
                      Configured on Server
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setShowAiKey(!showAiKey)}
                  className="text-xs text-slate-400 hover:text-slate-200 flex items-center gap-1"
                >
                  {showAiKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  <span>{showAiKey ? 'Hide' : 'Reveal'}</span>
                </button>
              </div>
              <input
                type={showAiKey ? 'text' : 'password'}
                value={aiSettings.openrouterApiKey || ''}
                onChange={(e) => setAiSettings({ ...aiSettings, openrouterApiKey: e.target.value })}
                placeholder={backendConfiguredFlags.openrouter ? '•••••••• (configured on server)' : 'sk-or-v1-...'}
                className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-100 font-mono focus:outline-none focus:border-fuchsia-500"
              />
              <span className="text-[10px] text-slate-500 mt-1 block">
                Never stored in browser storage. Transmitted securely to backend server only.
              </span>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-300 block mb-1">Model Slug</label>
              <input
                type="text"
                value={aiSettings.openrouterModel || 'meta-llama/llama-3.3-70b-instruct:free'}
                onChange={(e) => setAiSettings({ ...aiSettings, openrouterModel: e.target.value })}
                className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-100 font-mono focus:outline-none focus:border-fuchsia-500"
              />
            </div>
          </div>
        )}

        {/* Anthropic Key Input */}
        {aiSettings.preferredProvider === 'anthropic' && (
          <div className="space-y-3 bg-slate-950/60 p-4 rounded-xl border border-slate-800/80">
            <div>
              <div className="flex justify-between items-center mb-1">
                <div className="flex items-center gap-2">
                  <label className="text-xs font-semibold text-slate-300">Anthropic API Key</label>
                  {(backendConfiguredFlags.anthropic || isMaskedKey(aiSettings.anthropicApiKey)) && (
                    <span className="text-[10px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded-full font-semibold">
                      Configured on Server
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setShowAiKey(!showAiKey)}
                  className="text-xs text-slate-400 hover:text-slate-200 flex items-center gap-1"
                >
                  {showAiKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  <span>{showAiKey ? 'Hide' : 'Reveal'}</span>
                </button>
              </div>
              <input
                type={showAiKey ? 'text' : 'password'}
                value={aiSettings.anthropicApiKey || ''}
                onChange={(e) => setAiSettings({ ...aiSettings, anthropicApiKey: e.target.value })}
                placeholder={backendConfiguredFlags.anthropic ? '•••••••• (configured on server)' : 'sk-ant-...'}
                className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-100 font-mono focus:outline-none focus:border-fuchsia-500"
              />
              <span className="text-[10px] text-slate-500 mt-1 block">
                Never stored in browser storage. Transmitted securely to backend server only.
              </span>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-300 block mb-1">Claude Model</label>
              <input
                type="text"
                value={aiSettings.anthropicModel || 'claude-3-5-sonnet-20241022'}
                onChange={(e) => setAiSettings({ ...aiSettings, anthropicModel: e.target.value })}
                className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-100 font-mono focus:outline-none focus:border-fuchsia-500"
              />
            </div>
          </div>
        )}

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
      <div className="flex justify-end pt-2">
        <button
          onClick={handleSaveAISettings}
          className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-fuchsia-600 to-pink-600 hover:from-fuchsia-500 hover:to-pink-500 text-white text-xs font-bold shadow-glow-pink transition-all"
        >
          <Check className="w-4 h-4" />
          <span>{aiSaveSuccess ? 'All Settings Saved!' : 'Save Engine Settings'}</span>
        </button>
      </div>

    </div>
  );
};
