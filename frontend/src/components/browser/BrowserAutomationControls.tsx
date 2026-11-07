import React from 'react';
import { Contact, Platform } from '../../types';
import { Eye, Download, Camera, Terminal, Send } from 'lucide-react';

interface BrowserAutomationControlsProps {
  activeContact?: Contact | null;
  remoteInputText: string;
  setRemoteInputText: (val: string) => void;
  onSendRemoteInput: (e: React.FormEvent) => void;
  isWatchingThread: boolean;
  onToggleWatcher: () => void;
  onScrapeLatestNow: () => void;
  onNavigatePlatform: (platform: Platform, url: string) => void;
}

export const BrowserAutomationControls: React.FC<BrowserAutomationControlsProps> = ({
  activeContact,
  remoteInputText,
  setRemoteInputText,
  onSendRemoteInput,
  isWatchingThread,
  onToggleWatcher,
  onScrapeLatestNow,
  onNavigatePlatform,
}) => {
  return (
    <div className="space-y-4">
      {/* Remote Keyboard Input Bar */}
      <form onSubmit={onSendRemoteInput} className="flex gap-2">
        <input
          type="text"
          value={remoteInputText}
          onChange={(e) => setRemoteInputText(e.target.value)}
          placeholder="Type into remote browser (username, password, 2FA code, or manual message)..."
          className="flex-1 bg-slate-900 border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-slate-100 focus:outline-none focus:border-fuchsia-500"
        />
        <button
          type="submit"
          className="px-3.5 py-2 rounded-xl bg-fuchsia-600 hover:bg-fuchsia-500 text-white text-xs font-bold flex items-center gap-1.5 transition-all shadow-glow-pink"
        >
          <Send className="w-3.5 h-3.5" />
          <span>Send Keys</span>
        </button>
      </form>

      {/* Playwright Automation Controls */}
      <div className="glass-card p-3.5 border-slate-800 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
            Playwright DOM Automation Controls
          </span>
          <span className="text-[10px] font-mono text-fuchsia-400">
            Target: {activeContact?.name || 'Active Chat'} ({activeContact?.platform || 'instagram'})
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <button
            type="button"
            onClick={onToggleWatcher}
            className={`p-2.5 rounded-xl border text-xs font-semibold flex flex-col items-center gap-1 transition-all ${
              isWatchingThread
                ? 'bg-emerald-950/50 border-emerald-500 text-emerald-300'
                : 'bg-slate-900 hover:bg-slate-800 border-slate-800 text-slate-200'
            }`}
          >
            <Eye className={`w-4 h-4 ${isWatchingThread ? 'text-emerald-400 animate-pulse' : 'text-fuchsia-400'}`} />
            <span>{isWatchingThread ? 'Watching ON' : 'Auto-Watch Chat'}</span>
          </button>

          <button
            type="button"
            onClick={onScrapeLatestNow}
            className="p-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-200 flex flex-col items-center gap-1 transition-all"
          >
            <Download className="w-4 h-4 text-cyan-400" />
            <span>Scrape Latest Msg</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigatePlatform('instagram', 'https://www.instagram.com/direct/inbox/')}
            className="p-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-200 flex flex-col items-center gap-1 transition-all"
          >
            <Camera className="w-4 h-4 text-pink-400" />
            <span>IG Direct</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigatePlatform('whatsapp', 'https://web.whatsapp.com')}
            className="p-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-200 flex flex-col items-center gap-1 transition-all"
          >
            <Terminal className="w-4 h-4 text-emerald-400" />
            <span>WhatsApp Web</span>
          </button>
        </div>
      </div>
    </div>
  );
};
