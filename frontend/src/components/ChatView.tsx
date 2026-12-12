import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Bot, Send, Square, Trash2 } from 'lucide-react';
import { AI_PROVIDERS, CHAT_LIMITS, type AIProvider, type ChatMessage, type ChatResponse } from '../types';
import { apiChat, apiFetchSettings, isProviderConfigured } from '../lib/supabase';
import { PROVIDER_LABELS } from '../lib/aiProviders';

type Turn = { user: ChatMessage; reply: ChatResponse };

interface ChatViewProps {
  active: boolean;
  onOpenSettings: () => void;
}

export function ChatView({ active, onOpenSettings }: ChatViewProps) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState('');
  const [instructions, setInstructions] = useState('');
  const [provider, setProvider] = useState<AIProvider | ''>('');
  const [settings, setSettings] = useState<{
    preferredProvider: AIProvider | 'heuristics_only';
    available: ReadonlySet<AIProvider>;
  } | null>(null);
  const [error, setError] = useState('');
  const requestRef = useRef<AbortController | null>(null);
  const transcriptRef = useRef<HTMLDivElement>(null);
  const conversationProvider = turns[0]?.reply.provider;

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(7000)]);
    void apiFetchSettings(signal).then((value) => {
      if (!controller.signal.aborted) {
        setSettings(value ? {
          preferredProvider: value.preferredProvider,
          available: new Set(AI_PROVIDERS.filter((id) => isProviderConfigured(value, id))),
        } : null);
      }
    });
    return () => controller.abort();
  }, [active]);

  useEffect(() => {
    return () => requestRef.current?.abort();
  }, []);

  useEffect(() => {
    if (active && transcriptRef.current) {
      const transcript = transcriptRef.current;
      transcript.scrollTop = transcript.scrollHeight;
    }
  }, [active, pending, turns]);

  const sendMessage = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text || requestRef.current) return;

    const controller = new AbortController();
    requestRef.current = controller;
    const user = { role: 'user', content: text } as const;
    setPending(text);
    setDraft('');
    setError('');
    try {
      const messages: ChatMessage[] = turns.flatMap((turn) => [
        turn.user,
        { role: 'assistant', content: turn.reply.text },
      ]);
      const reply = await apiChat([...messages, user], conversationProvider || provider || undefined, instructions, controller.signal);
      if (requestRef.current === controller) {
        setTurns((recent) => [...recent.slice(-(CHAT_LIMITS.messages - 1)), { user, reply }]);
      }
    } catch (cause) {
      if (requestRef.current === controller) {
        setDraft(text);
        setError(cause instanceof Error ? cause.message : 'Chat is unavailable.');
      }
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = null;
        setPending('');
      }
    }
  };

  const cancelResponse = () => {
    requestRef.current?.abort();
    requestRef.current = null;
    if (pending) setDraft(pending);
    setPending('');
  };

  const startNewChat = () => {
    cancelResponse();
    setTurns([]);
    setDraft('');
    setInstructions('');
    setError('');
  };

  const defaultProvider = settings?.preferredProvider;

  return (
    <section aria-labelledby="ai-chat-heading" className="mx-auto max-w-3xl space-y-4 pb-20 lg:pb-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="rounded-xl bg-fuchsia-500/15 p-2.5 text-fuchsia-300"><Bot className="h-6 w-6" aria-hidden="true" /></span>
          <div>
            <h2 id="ai-chat-heading" className="text-xl font-bold">AI Chat</h2>
            <p className="text-xs text-slate-400">Messages go to the selected provider. Chat history clears on reload.</p>
          </div>
        </div>
        <button type="button" onClick={startNewChat} disabled={!turns.length && !draft && !pending && !instructions}
          className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-700 px-3 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-50">
          <Trash2 className="h-4 w-4" aria-hidden="true" /> New chat
        </button>
      </header>

      <div className="glass-card border-slate-800 p-3 sm:p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1">
            <label className="mb-1 block text-xs font-semibold text-slate-300" htmlFor="chat-provider">Provider</label>
            <select id="chat-provider" value={conversationProvider ?? provider} disabled={Boolean(pending || conversationProvider)}
              onChange={(event) => setProvider(event.target.value as AIProvider | '')}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-fuchsia-500 focus:outline-none">
              <option value="">Server default{defaultProvider && defaultProvider !== 'heuristics_only' ? ` · ${PROVIDER_LABELS[defaultProvider]}` : ''}</option>
              {AI_PROVIDERS.map((id) => (
                <option key={id} value={id}>
                  {PROVIDER_LABELS[id]}{settings && !settings.available.has(id) ? ' · setup required' : ''}
                </option>
              ))}
            </select>
          </div>
          <button type="button" onClick={onOpenSettings} className="min-h-9 px-2 text-xs font-semibold text-fuchsia-300 hover:underline">
            AI settings
          </button>
        </div>
        {conversationProvider && <p className="mt-2 text-xs text-slate-400">Start a new chat to switch providers.</p>}

        <details className="mt-3 text-xs">
          <summary className="w-fit cursor-pointer py-1 text-slate-300">Conversation instructions</summary>
          <label className="sr-only" htmlFor="chat-instructions">Instructions for this chat</label>
          <textarea id="chat-instructions" rows={3} value={instructions} disabled={Boolean(pending)}
            maxLength={CHAT_LIMITS.instructionsCharacters} onChange={(event) => setInstructions(event.target.value)}
            placeholder="Optional context or response style for this chat"
            className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-fuchsia-500 focus:outline-none" />
        </details>
      </div>

      <div ref={transcriptRef} role="log" aria-label="Chat transcript"
        className="glass-card flex min-h-[13rem] max-h-[53dvh] flex-col gap-4 overflow-y-auto border-slate-800 p-3 sm:p-5">
        {!turns.length && !pending && <p className="m-auto text-center text-sm text-slate-400">Send a message to begin.</p>}
        {turns.map(({ user, reply }, index) => (
          <div key={index} className="flex min-w-0 flex-col gap-3">
            <div className="max-w-[92%] self-end rounded-2xl rounded-br-md bg-fuchsia-950/70 px-4 py-3 text-sm text-fuchsia-50 sm:max-w-[85%]">
              <span className="mb-1 block text-xs font-semibold text-fuchsia-200">You</span>
              <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{user.content}</p>
            </div>
            <div className="max-w-[92%] self-start rounded-2xl rounded-bl-md bg-slate-800/80 px-4 py-3 text-sm text-slate-100 sm:max-w-[85%]">
              <span className="mb-1 block text-xs font-semibold text-slate-300 [overflow-wrap:anywhere]">
                {PROVIDER_LABELS[reply.provider]} · {reply.model}
              </span>
              <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{reply.text}</p>
            </div>
          </div>
        ))}
        {pending && (
          <>
            <div className="max-w-[92%] self-end rounded-2xl rounded-br-md bg-fuchsia-950/70 px-4 py-3 text-sm text-fuchsia-50 sm:max-w-[85%]">
              <span className="mb-1 block text-xs font-semibold text-fuchsia-200">You</span>
              <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{pending}</p>
            </div>
            <p className="text-xs text-slate-400">Waiting for the provider…</p>
          </>
        )}
      </div>

      <form onSubmit={sendMessage} className="glass-card space-y-2 border-slate-800 p-3">
        {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
        <label className="sr-only" htmlFor="chat-message">Message</label>
        <div className="flex items-end gap-2">
          <textarea id="chat-message" rows={2} value={draft} readOnly={Boolean(pending)} enterKeyHint="send"
            maxLength={CHAT_LIMITS.messageCharacters} onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
            placeholder="Write a message"
            className="min-w-0 flex-1 resize-y rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-fuchsia-500 focus:outline-none" />
          {pending ? (
            <button type="button" onClick={cancelResponse}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-700 px-3 text-sm font-semibold text-slate-200 hover:bg-slate-800">
              <Square className="h-4 w-4" aria-hidden="true" /> Stop
            </button>
          ) : (
            <button type="submit" disabled={!draft.trim()}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-fuchsia-600 px-3 text-sm font-semibold text-white hover:bg-fuchsia-500 disabled:opacity-50">
              <Send className="h-4 w-4" aria-hidden="true" /> Send
            </button>
          )}
        </div>
        <div className="flex justify-between gap-2 text-xs text-slate-400">
          <span>Enter to send. Shift+Enter for a new line.</span>
          <span>{draft.length}/{CHAT_LIMITS.messageCharacters}</span>
        </div>
      </form>
    </section>
  );
}
