import React from 'react';
import { ArrowLeft, ArrowRight, RefreshCw, Globe } from 'lucide-react';

interface BrowserToolbarProps {
  urlInput: string;
  setUrlInput: (val: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onHistory: (action: 'go_back' | 'go_forward' | 'reload') => void;
  isRefreshing: boolean;
  onRefresh: () => void;
}

export const BrowserToolbar: React.FC<BrowserToolbarProps> = ({
  urlInput,
  setUrlInput,
  onSubmit,
  onHistory,
  isRefreshing,
  onRefresh,
}) => {
  return (
    <form
      onSubmit={onSubmit}
      className="bg-slate-800/90 px-2.5 py-2 flex items-center gap-1.5 border-b border-slate-700"
    >
      <button
        type="button"
        onClick={() => onHistory('go_back')}
        className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-700 transition-colors"
        title="Back"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={() => onHistory('go_forward')}
        className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-700 transition-colors"
        title="Forward"
      >
        <ArrowRight className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={onRefresh}
        disabled={isRefreshing}
        className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-700 transition-colors"
        title="Reload / Launch Chromium"
      >
        <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
      </button>

      <div className="flex-1 bg-slate-950/90 px-3 py-1 rounded-lg border border-slate-700/80 flex items-center gap-1.5">
        <Globe className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        <input
          type="text"
          value={urlInput}
          onChange={(e) => setUrlInput(e.target.value)}
          className="w-full bg-transparent text-[11px] font-mono text-slate-200 focus:outline-none"
          placeholder="https://www.instagram.com/direct/inbox/"
        />
      </div>

      <button
        type="submit"
        className="px-2.5 py-1 rounded-lg bg-fuchsia-600 hover:bg-fuchsia-500 text-white text-[10px] font-bold transition-colors"
      >
        Go
      </button>
    </form>
  );
};
