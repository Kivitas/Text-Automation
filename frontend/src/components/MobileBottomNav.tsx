import React from 'react';
import { ActiveNavTab } from '../types';
import { MessageSquare, Bot, BarChart3, Brain, Sparkles, Settings as SettingsIcon } from 'lucide-react';

interface MobileBottomNavProps {
  activeTab: ActiveNavTab;
  setActiveTab: (tab: ActiveNavTab) => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({ activeTab, setActiveTab }) => {
  return (
    <nav
      aria-label="Mobile Navigation"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-slate-950/95 backdrop-blur-lg border-t border-slate-800/80 px-1 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] flex items-center justify-around shadow-2xl"
    >
      <button
        type="button"
        onClick={() => setActiveTab('dashboard')}
        className={`flex flex-col items-center gap-1 py-1 px-1 sm:px-2.5 min-h-[44px] rounded-xl transition-all ${
          activeTab === 'dashboard'
            ? 'text-fuchsia-400 font-semibold'
            : 'text-slate-400 hover:text-slate-200'
        }`}
      >
        <div className={`p-1.5 rounded-lg ${activeTab === 'dashboard' ? 'bg-fuchsia-500/20 text-fuchsia-300' : ''}`}>
          <MessageSquare className="w-5 h-5" />
        </div>
        <span className="text-[11px]">Copilot</span>
      </button>

      <button
        type="button"
        onClick={() => setActiveTab('chat')}
        aria-current={activeTab === 'chat' ? 'page' : undefined}
        className={`flex flex-col items-center gap-1 py-1 px-1 sm:px-2.5 min-h-[44px] rounded-xl transition-all ${
          activeTab === 'chat'
            ? 'text-fuchsia-400 font-semibold'
            : 'text-slate-400 hover:text-slate-200'
        }`}
      >
        <div className={`p-1.5 rounded-lg ${activeTab === 'chat' ? 'bg-fuchsia-500/20 text-fuchsia-300' : ''}`}>
          <Bot className="w-5 h-5" aria-hidden="true" />
        </div>
        <span className="text-[11px]">AI Chat</span>
      </button>

      <button
        type="button"
        onClick={() => setActiveTab('reports')}
        className={`flex flex-col items-center gap-1 py-1 px-1 sm:px-2.5 min-h-[44px] rounded-xl transition-all ${
          activeTab === 'reports'
            ? 'text-fuchsia-400 font-semibold'
            : 'text-slate-400 hover:text-slate-200'
        }`}
      >
        <div className={`p-1.5 rounded-lg ${activeTab === 'reports' ? 'bg-fuchsia-500/20 text-fuchsia-300' : ''}`}>
          <BarChart3 className="w-5 h-5" />
        </div>
        <span className="text-[11px]">Reports</span>
      </button>

      <button
        type="button"
        onClick={() => setActiveTab('heuristics')}
        className={`flex flex-col items-center gap-1 py-1 px-1 sm:px-2.5 min-h-[44px] rounded-xl transition-all ${
          activeTab === 'heuristics'
            ? 'text-fuchsia-400 font-semibold'
            : 'text-slate-400 hover:text-slate-200'
        }`}
      >
        <div className={`p-1.5 rounded-lg ${activeTab === 'heuristics' ? 'bg-fuchsia-500/20 text-fuchsia-300' : ''}`}>
          <Brain className="w-5 h-5" />
        </div>
        <span className="text-[11px]">Rules</span>
      </button>

      <button
        type="button"
        onClick={() => setActiveTab('personalities')}
        className={`flex flex-col items-center gap-1 py-1 px-1 sm:px-2.5 min-h-[44px] rounded-xl transition-all ${
          activeTab === 'personalities'
            ? 'text-fuchsia-400 font-semibold'
            : 'text-slate-400 hover:text-slate-200'
        }`}
      >
        <div className={`p-1.5 rounded-lg ${activeTab === 'personalities' ? 'bg-fuchsia-500/20 text-fuchsia-300' : ''}`}>
          <Sparkles className="w-5 h-5" />
        </div>
        <span className="text-[11px]">Modes</span>
      </button>

      <button
        type="button"
        onClick={() => setActiveTab('settings')}
        className={`flex flex-col items-center gap-1 py-1 px-1 sm:px-2.5 min-h-[44px] rounded-xl transition-all ${
          activeTab === 'settings'
            ? 'text-fuchsia-400 font-semibold'
            : 'text-slate-400 hover:text-slate-200'
        }`}
      >
        <div className={`p-1.5 rounded-lg ${activeTab === 'settings' ? 'bg-fuchsia-500/20 text-fuchsia-300' : ''}`}>
          <SettingsIcon className="w-5 h-5" />
        </div>
        <span className="text-[11px]">Settings</span>
      </button>
    </nav>
  );
};
