import React, { useRef, useState } from 'react';
import { Contact, Message, Suggestion, SuggestionOption } from '../types';
import { getPersonalityPreset } from '../lib/personalities';
import { PersonalityPlaygroundModal } from './PersonalityPlaygroundModal';
import { LayaTelemetryPanel } from './copilot/LayaTelemetryPanel';
import { SuggestionCardItem } from './copilot/SuggestionCardItem';
import { 
  Sparkles, 
  Send, 
  Copy, 
  Check, 
  RefreshCw, 
  AlertCircle, 
  Edit3, 
  ShieldCheck, 
  ExternalLink,
  Crown
} from 'lucide-react';

interface AntiDryCopilotProps {
  contact: Contact;
  messages: Message[];
  suggestion: Suggestion | null;
  onSendMessage: (text: string, deliveryId: string) => Promise<Message['status']>;
  onIncomingMessage?: (text: string) => Promise<void>;
  onRefreshSuggestions: () => Promise<void>;
  onUpdateContact?: (updated: Contact) => Promise<void> | void;
  onOpenRemoteBrowser: () => void;
}

export const AntiDryCopilot: React.FC<AntiDryCopilotProps> = ({
  contact,
  messages,
  suggestion,
  onSendMessage,
  onIncomingMessage,
  onRefreshSuggestions,
  onUpdateContact,
  onOpenRemoteBrowser,
}) => {
  const [selectedOptionIndex, setSelectedOptionIndex] = useState<number | null>(0);
  const [draftText, setDraftText] = useState<string>('');
  const [isDraftDirty, setIsDraftDirty] = useState(false);
  const [newIncomingInput, setNewIncomingInput] = useState<string>('');
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [isSending, setIsSending] = useState(false);
  const sendingRef = useRef(false);
  const attemptRef = useRef<{ id: string; contactId: string; text: string } | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [sendSuccessToast, setSendSuccessToast] = useState(false);
  const [isPlaygroundOpen, setIsPlaygroundOpen] = useState(false);

  // Find latest incoming message from them
  const incomingMessages = messages.filter(m => m.sender === 'them');
  const latestIncoming = incomingMessages[incomingMessages.length - 1];

  // Set default draft text when suggestion changes unless user manually edited it
  React.useEffect(() => {
    if (!isDraftDirty && suggestion && suggestion.options.length > 0) {
      const idx = selectedOptionIndex !== null ? selectedOptionIndex : 0;
      setDraftText(suggestion.options[idx]?.text || '');
    }
  }, [suggestion, selectedOptionIndex, isDraftDirty]);

  const handleSelectOption = (idx: number, opt: SuggestionOption) => {
    setSelectedOptionIndex(idx);
    setIsDraftDirty(false);
    setDraftText(opt.text);
  };

  const handleCopyOption = (idx: number, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedIndex(idx);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  const handleSend = async () => {
    const text = draftText.trim();
    if (!text || sendingRef.current) return;
    const previous = attemptRef.current;
    const attempt = previous?.contactId === contact.id && previous.text === text
      ? previous
      : { id: crypto.randomUUID(), contactId: contact.id, text };
    attemptRef.current = attempt;
    sendingRef.current = true;
    setIsSending(true);
    setSendSuccessToast(false);
    try {
      const status = await onSendMessage(text, attempt.id);
      if (status === 'sent') {
        setSendSuccessToast(true);
        setDraftText((current) => current.trim() === text ? '' : current);
        setTimeout(() => setSendSuccessToast(false), 3000);
      }
      if (status !== 'delivery_uncertain') attemptRef.current = null;
    } finally {
      sendingRef.current = false;
      setIsSending(false);
    }
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await onRefreshSuggestions();
    } finally {
      setIsRefreshing(false);
    }
  };

  return (
    <div className="space-y-6">
      
      {/* Active Incoming Message Card */}
      <div className="glass-card p-5 border-slate-800 bg-gradient-to-b from-slate-900 to-slate-950 relative overflow-hidden">
        <div className="absolute top-0 right-0 transform translate-x-4 -translate-y-4 w-32 h-32 bg-fuchsia-600/10 rounded-full blur-2xl pointer-events-none" />
        
        <div className="flex items-center justify-between pb-3 border-b border-slate-800/80 mb-3">
          <div className="flex items-center gap-2">
            <span className="flex h-2 w-2 rounded-full bg-pink-500 animate-pulse"></span>
            <span className="text-xs font-bold uppercase tracking-wider text-pink-300">
              Active Incoming Message
            </span>
          </div>
          <span className="text-[11px] text-slate-400">
            {latestIncoming ? new Date(latestIncoming.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Recent'}
          </span>
        </div>

        {latestIncoming ? (
          <div className="bg-slate-950/90 rounded-xl p-4 border border-slate-800 flex items-start gap-3">
            <img 
              src={contact.avatarUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150'} 
              alt={contact.name} 
              className="w-10 h-10 rounded-full object-cover border border-slate-700 flex-shrink-0"
            />
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-xs font-bold text-slate-200">{contact.name}</span>
                <span className="text-[10px] text-slate-400">via {contact.platform}</span>
              </div>
              <p className="text-sm sm:text-base font-medium text-white leading-relaxed">
                "{latestIncoming.text}"
              </p>
            </div>
          </div>
        ) : (
          <div className="text-center py-6 text-slate-400 text-xs">
            No active incoming messages. Ready to start a conversation!
          </div>
        )}

        {/* Anti-Dry Analysis Banner */}
        <div className="mt-3 flex items-start gap-2 p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-xs text-amber-200">
          <AlertCircle className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold text-amber-300">Dryness Trap Detected: </span>
            Avoid one-word or purely passive agreements. Use playful qualification, a personal story hook, or light banter to keep the ping-pong going.
          </div>
        </div>

        {/* Quick Paste / Test Her Latest Message */}
        {onIncomingMessage && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newIncomingInput.trim()) return;
              setIsRefreshing(true);
              try {
                await onIncomingMessage(newIncomingInput.trim());
                setNewIncomingInput('');
              } finally {
                setIsRefreshing(false);
              }
            }}
            className="mt-3 pt-3 border-t border-slate-800/80 flex gap-2"
          >
            <input
              type="text"
              value={newIncomingInput}
              onChange={(e) => setNewIncomingInput(e.target.value)}
              placeholder={`Paste or test what ${contact.name.split(' ')[0]} just texted you (e.g. "k", "im bored", "gm")...`}
              className="flex-1 bg-slate-950/90 border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-pink-500"
            />
            <button
              type="submit"
              disabled={isRefreshing || !newIncomingInput.trim()}
              className="px-3.5 py-2 rounded-xl bg-pink-600/20 hover:bg-pink-600/30 border border-pink-500/40 text-pink-300 text-xs font-bold flex items-center gap-1.5 transition-all disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Analyze & Reply</span>
            </button>
          </form>
        )}
      </div>

      {/* Laya System-1 Decision Matrix (convaiinnovations/laya) via LayaTelemetryPanel */}
      {suggestion?.layaAnalysis && (
        <LayaTelemetryPanel
          layaAnalysis={suggestion.layaAnalysis}
          onOpenPlayground={() => setIsPlaygroundOpen(true)}
        />
      )}

      {/* 3 Distinct Anti-Dry Reply Options */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Sparkles className="w-4 h-4 text-fuchsia-400" />
            <h3 className="text-sm font-bold uppercase tracking-wider text-slate-200">
              Copilot Anti-Dry Suggestions
            </h3>
            {/* Active Personality Blend Badge */}
            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-900 border border-fuchsia-500/30 text-fuchsia-300 shadow-sm">
              {contact.personality?.primaryPersonality === 'blood_god' && <Crown className="w-3 h-3 text-rose-400" />}
              <span>
                {contact.personality?.secondaryPersonality 
                  ? `${contact.personality.blendWeight}% ${getPersonalityPreset(contact.personality.primaryPersonality).name} + ${100 - contact.personality.blendWeight}% ${getPersonalityPreset(contact.personality.secondaryPersonality).name}`
                  : getPersonalityPreset(contact.personality?.primaryPersonality || 'casual').name}
              </span>
            </span>
          </div>
          <button
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs text-slate-300 hover:text-white transition-all disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-fuchsia-400 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>Regenerate Ideas</span>
          </button>
        </div>

        {suggestion?.options.map((opt, idx) => (
          <SuggestionCardItem
            key={idx}
            opt={opt}
            idx={idx}
            isSelected={selectedOptionIndex === idx}
            isCopied={copiedIndex === idx}
            onSelect={() => handleSelectOption(idx, opt)}
            onCopy={(e) => {
              e.stopPropagation();
              handleCopyOption(idx, opt.text);
            }}
          />
        ))}
      </div>

      {/* Manual Text Editor & Dispatcher Bar */}
      <div className="glass-card p-5 border-slate-800 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Edit3 className="w-4 h-4 text-violet-400" />
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-200">
              Draft & Dispatch Editor
            </h4>
          </div>
          <span className="text-[11px] text-slate-400 font-mono">
            {draftText.length} chars | ~{Math.ceil(draftText.split(' ').length / 3)}s read
          </span>
        </div>

        <textarea
          rows={3}
          value={draftText}
          onChange={(e) => {
            setIsDraftDirty(true);
            setDraftText(e.target.value);
          }}
          placeholder="Select an option above or type your customized reply..."
          className="w-full bg-slate-950 rounded-xl p-3.5 text-sm text-slate-100 placeholder-slate-500 border border-slate-800 focus:outline-none focus:border-fuchsia-500 focus:ring-1 focus:ring-fuchsia-500 resize-none transition-all"
        />

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Anti-Ban Jitter Delay (+3m natural delay)</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                navigator.clipboard.writeText(draftText);
                setCopiedIndex(99);
                setTimeout(() => setCopiedIndex(null), 2000);
              }}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition-all"
            >
              {copiedIndex === 99 ? (
                <>
                  <Check className="w-4 h-4 text-emerald-400" />
                  <span className="text-emerald-400">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  <span>Copy Draft</span>
                </>
              )}
            </button>

            <button
              onClick={handleSend}
              disabled={isSending || !draftText.trim()}
              className="flex items-center gap-2 px-5 py-2 rounded-xl bg-gradient-to-r from-fuchsia-600 via-pink-600 to-violet-600 hover:from-fuchsia-500 hover:to-violet-500 text-white text-xs font-bold shadow-glow-pink transition-all disabled:opacity-50"
            >
              <Send className={`w-4 h-4 ${isSending ? 'animate-bounce' : ''}`} />
              <span>{isSending ? 'Dispatching...' : 'Send via Remote Browser'}</span>
            </button>
          </div>
        </div>

        {sendSuccessToast && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-center justify-between animate-fade-in">
            <div className="flex items-center gap-2">
              <Check className="w-4 h-4 text-emerald-400" />
              <span>Message sent.</span>
            </div>
            <button 
              onClick={onOpenRemoteBrowser} 
              className="underline text-emerald-400 font-semibold hover:text-emerald-300 text-xs ml-2 flex items-center gap-1"
            >
              View Screencast <ExternalLink className="w-3 h-3" />
            </button>
          </div>
        )}
      </div>

      {/* Conversation History / Timeline Drawer */}
      <div className="glass-card p-5 border-slate-800 space-y-4">
        <div className="flex items-center justify-between pb-2 border-b border-slate-800/80">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">
            Recent Conversation Timeline
          </h4>
          <span className="text-[11px] text-slate-400">
            {messages.length} messages logged
          </span>
        </div>

        <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
          {messages.map((msg) => {
            const isMe = msg.sender === 'me';
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm ${
                    isMe
                      ? 'bg-gradient-to-r from-fuchsia-700 to-pink-700 text-white rounded-br-none shadow-md'
                      : 'bg-slate-800/90 text-slate-100 rounded-bl-none border border-slate-700/60'
                  }`}
                >
                  <p className="leading-relaxed">{msg.text}</p>
                </div>
                <div className="flex items-center gap-1 mt-1 text-[10px] text-slate-400 font-mono px-1">
                  <span>{new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                  {isMe && <span>• {msg.status === 'delivery_uncertain' ? 'Check delivery' : msg.status}</span>}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Interactive Laya & Persona Playground Modal */}
      {isPlaygroundOpen && (
        <PersonalityPlaygroundModal
          isOpen={isPlaygroundOpen}
          onClose={() => setIsPlaygroundOpen(false)}
          activeContact={contact}
          onApplyPreset={async (presetId: string) => {
            const updatedContact: Contact = {
              ...contact,
              personality: contact.personality
                ? { ...contact.personality, primaryPersonality: presetId }
                : {
                    primaryPersonality: presetId,
                    blendWeight: 75,
                    intensity: 80,
                    customInstructions: '',
                    nicknames: [],
                    insideJokes: [],
                    boundaries: [],
                    allowExplicit18Plus: false,
                  },
            };
            if (onUpdateContact) {
              await onUpdateContact(updatedContact);
            }
            await onRefreshSuggestions();
          }}
        />
      )}

    </div>
  );
};
