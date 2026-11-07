import React from 'react';
import { ActiveNavTab } from '../types';
import { MessageSquare, BarChart3, Brain, Settings as SettingsIcon } from 'lucide-react';

interface MobileBottomNavProps {
  activeTab: ActiveNavTab;
  setActiveTab: (tab: ActiveNavTab) => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({ activeTab, setActiveTab }) => {
  return (
    <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-slate-950/95 backdrop-blur-lg border-t border-slate-800/80 px-2 py-2 flex items-center justify-around shadow-2xl">
      <button
        onClick={() => setActiveTab('dashboard')}
        className={`flex flex-col items-center gap-1 py-1 px-3 rounded-xl transition-all ${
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
        onClick={() => setActiveTab('reports')}
        className={`flex flex-col items-center gap-1 py-1 px-3 rounded-xl transition-all ${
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
        onClick={() => setActiveTab('heuristics')}
        className={`flex flex-col items-center gap-1 py-1 px-3 rounded-xl transition-all ${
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
        onClick={() => setActiveTab('settings')}
        className={`flex flex-col items-center gap-1 py-1 px-3 rounded-xl transition-all ${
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
