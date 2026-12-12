import React from 'react';
import { ActiveNavTab, RemoteSessionState } from '../types';
import { 
  Sparkles, 
  MessageSquare, 
  Bot,
  BarChart3, 
  Brain, 
  Settings as SettingsIcon, 
  Radio, 
  Database,
  Flame,
  ShieldCheck,
  Wand2
} from 'lucide-react';

interface HeaderProps {
  activeTab: ActiveNavTab;
  setActiveTab: (tab: ActiveNavTab) => void;
  onOpenRemoteDrawer: () => void;
  onOpenPlayground?: () => void;
  remoteSession: RemoteSessionState;
  isSupabaseConnected: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  setActiveTab,
  onOpenRemoteDrawer,
  onOpenPlayground,
  remoteSession,
  isSupabaseConnected,
}) => {
  return (
    <header className="sticky top-0 z-40 w-full border-b border-slate-800/80 bg-slate-950/80 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        
        {/* Brand Logo & Name */}
        <div className="flex items-center gap-3">
          <div className="relative flex items-center justify-center w-10 h-10 rounded-xl bg-gradient-to-tr from-fuchsia-600 via-pink-500 to-violet-600 shadow-glow-pink">
            <Flame className="w-5 h-5 text-white animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-extrabold text-xl tracking-tight bg-gradient-to-r from-white via-pink-200 to-fuchsia-400 bg-clip-text text-transparent">
                Vibe
              </span>
              <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-fuchsia-500/10 text-fuchsia-400 border border-fuchsia-500/20">
                <Sparkles className="w-2.5 h-2.5" /> COPILOT
              </span>
            </div>
            <p className="text-[11px] text-slate-400 hidden sm:block">Anti-Dry Social Communication & Banter Engine</p>
          </div>
        </div>

        {/* Laptop / Desktop Top Navigation */}
        <nav aria-label="Main navigation" className="hidden lg:flex items-center gap-1 bg-slate-900/90 p-1 rounded-xl border border-slate-800">
          <button
            onClick={() => setActiveTab('dashboard')}
            className={`flex items-center gap-1.5 px-2.5 xl:px-3.5 py-1.5 rounded-lg text-sm font-medium transition-all ${
              activeTab === 'dashboard'
                ? 'bg-gradient-to-r from-fuchsia-600 to-pink-600 text-white shadow-md'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
            }`}
          >
            <MessageSquare className="w-4 h-4" />
            <span>Copilot</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('chat')}
            aria-current={activeTab === 'chat' ? 'page' : undefined}
            className={`flex items-center gap-1.5 px-2.5 xl:px-3.5 py-1.5 rounded-lg text-sm font-medium transition-all ${
              activeTab === 'chat'
                ? 'bg-gradient-to-r from-fuchsia-600 to-pink-600 text-white shadow-md'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
            }`}
          >
            <Bot className="w-4 h-4" aria-hidden="true" />
            <span>AI Chat</span>
          </button>

          <button
            onClick={() => setActiveTab('reports')}
            className={`flex items-center gap-1.5 px-2.5 xl:px-3.5 py-1.5 rounded-lg text-sm font-medium transition-all ${
              activeTab === 'reports'
                ? 'bg-gradient-to-r from-fuchsia-600 to-pink-600 text-white shadow-md'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>Reports</span>
          </button>

          <button
            onClick={() => setActiveTab('heuristics')}
            className={`flex items-center gap-1.5 px-2.5 xl:px-3.5 py-1.5 rounded-lg text-sm font-medium transition-all ${
              activeTab === 'heuristics'
                ? 'bg-gradient-to-r from-fuchsia-600 to-pink-600 text-white shadow-md'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
            }`}
          >
            <Brain className="w-4 h-4" />
            <span>Rules</span>
          </button>

          <button
            onClick={() => setActiveTab('personalities')}
            className={`flex items-center gap-1.5 px-2.5 xl:px-3.5 py-1.5 rounded-lg text-sm font-medium transition-all ${
              activeTab === 'personalities'
                ? 'bg-gradient-to-r from-fuchsia-600 to-pink-600 text-white shadow-md'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            <span>Modes</span>
          </button>

          <button
            onClick={() => setActiveTab('settings')}
            className={`flex items-center gap-1.5 px-2.5 xl:px-3.5 py-1.5 rounded-lg text-sm font-medium transition-all ${
              activeTab === 'settings'
                ? 'bg-gradient-to-r from-fuchsia-600 to-pink-600 text-white shadow-md'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
            }`}
          >
            <SettingsIcon className="w-4 h-4" />
            <span>Settings</span>
          </button>
        </nav>

        {/* Right Status Badges & Quick Action Drawer Button */}
        <div className="flex items-center gap-2">
          {/* Supabase Sync Badge */}
          <div 
            title={isSupabaseConnected ? "Supabase Cloud Connected" : "Local Storage Demo Mode (No DB configuration needed)"}
            className={`hidden xl:flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${
              isSupabaseConnected 
                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' 
                : 'bg-slate-800/80 text-slate-400 border-slate-700/60'
            }`}
          >
            <Database className="w-3.5 h-3.5" />
            <span>{isSupabaseConnected ? 'Cloud Synced' : 'Offline / Demo'}</span>
          </div>

          {/* Anti-Ban Active Guardrail Badge */}
          <div 
            title="Safe Non-Explicit Banter Guardrail Active"
            className="hidden xl:flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-cyan-500/10 text-cyan-400 border border-cyan-500/20"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Anti-Ban Active</span>
          </div>

          {/* Laya & Persona Playground Quick Launch Button */}
          {onOpenPlayground && (
            <button
              onClick={onOpenPlayground}
              className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-fuchsia-600/10 hover:bg-fuchsia-600/20 border border-fuchsia-500/30 text-fuchsia-300 text-xs font-semibold shadow-sm transition-all"
              title="Open Interactive Laya & Multi-Persona Playground"
            >
              <Wand2 className="w-3.5 h-3.5 text-fuchsia-400" />
              <span>Playground</span>
            </button>
          )}

          {/* Remote Browser VPS Drawer Button */}
          <button
            onClick={onOpenRemoteDrawer}
            aria-label="Remote Browser"
            className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-slate-700 text-slate-200 text-xs font-semibold shadow-sm transition-all group"
          >
            <span className="relative flex h-2 w-2">
              <span className={`animate-ping absolute inline-flex h-full w-full rounded-full ${remoteSession.isConnected ? 'bg-emerald-400' : 'bg-amber-400'} opacity-75`}></span>
              <span className={`relative inline-flex rounded-full h-2 w-2 ${remoteSession.isConnected ? 'bg-emerald-500' : 'bg-amber-500'}`}></span>
            </span>
            <Radio className="w-3.5 h-3.5 text-fuchsia-400 group-hover:scale-110 transition-transform" />
            <span className="hidden xs:inline">Remote Browser</span>
            <span className="text-[10px] text-slate-400 font-mono hidden md:inline">({remoteSession.latencyMs}ms)</span>
          </button>
        </div>

      </div>
    </header>
  );
};
