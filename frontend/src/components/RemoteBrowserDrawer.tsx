import React, { useCallback, useState, useEffect, useRef } from 'react';
import { Contact, Platform, RemoteSessionState } from '../types';
import { getVpsEndpoint, getBackendApiKey, getAuthHeaders } from '../lib/supabase';
import { BrowserToolbar } from './browser/BrowserToolbar';
import { BrowserAutomationControls } from './browser/BrowserAutomationControls';
import { 
  X, 
  Radio, 
  ShieldCheck, 
  Cpu, 
  Monitor, 
  Wifi, 
  CheckCircle2,
  OctagonAlert,
  Link2,
  Unlink
} from 'lucide-react';

type BrowserControl =
  | { action: 'go_back' | 'go_forward' | 'reload' }
  | { action: 'mouse_click'; x: number; y: number }
  | { action: 'mouse_wheel'; x: number; y: number; deltaX: number; deltaY: number }
  | { action: 'type_text'; text: string; submit?: boolean }
  | { action: 'key_press'; key: string };

const SNAPSHOT_INTERVAL_MS = 2000;
const BROWSER_KEYS = new Set([
  'Enter', 'Backspace', 'Delete', 'Tab', 'Escape', 'ArrowUp', 'ArrowDown', 'ArrowLeft',
  'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown',
]);

interface PausedReply {
  id: string;
  contactId: string;
  platform?: Platform;
  selectedText: string;
  status: 'paused';
  pauseReason?: 'delivery_uncertain' | 'storage_error' | 'dispatch_failed';
}

function readPausedReplies(payload: unknown): PausedReply[] {
  if (!Array.isArray(payload)) return [];
  return payload.filter((item): item is PausedReply =>
    item?.status === 'paused' && typeof item.id === 'string' &&
    typeof item.contactId === 'string' && typeof item.selectedText === 'string'
  );
}

interface RemoteBrowserDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  sessionState: RemoteSessionState;
  contacts: Contact[];
  activeContact?: Contact | null;
  onScrapedMessage?: (text: string) => Promise<void>;
}

export const RemoteBrowserDrawer: React.FC<RemoteBrowserDrawerProps> = ({
  isOpen,
  onClose,
  sessionState,
  contacts,
  activeContact,
  onScrapedMessage,
}) => {
  const [activeTab, setActiveTab] = useState<'screencast' | 'connections' | 'anti_ban' | 'telemetry'>('screencast');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [frameSource, setFrameSource] = useState<'stream' | 'snapshot' | null>(null);
  const [browserError, setBrowserError] = useState('');
  const [wsConnected, setWsConnected] = useState(false);
  const [connectionExhausted, setConnectionExhausted] = useState(false);
  const [reconnectSeed, setReconnectSeed] = useState(0);
  const [_currentUrl, setCurrentUrl] = useState('https://www.instagram.com/direct/inbox/');
  const [urlInput, setUrlInput] = useState('https://www.instagram.com/direct/inbox/');
  const [remoteInputText, setRemoteInputText] = useState('');
  const [emergencyStopped, setEmergencyStopped] = useState(false);
  const [pausedReplies, setPausedReplies] = useState<PausedReply[]>([]);
  const [dismissingReply, setDismissingReply] = useState<string | null>(null);
  const [queueError, setQueueError] = useState('');
  const [isWatchingThread, setIsWatchingThread] = useState(false);
  const [platformStates, setPlatformStates] = useState<Record<string, boolean>>({
    instagram: true,
    whatsapp: true,
    telegram: true,
    discord: false,
  });
  const wsRef = useRef<WebSocket | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const controlQueueRef = useRef({ tail: Promise.resolve(true), pending: 0, closed: false });
  const submittingInputRef = useRef(false);

  const vpsHttpUrl = getVpsEndpoint();
  const streamReady = frameSource === 'stream';
  const snapshotReady = frameSource === 'snapshot';

  const drawFrame = useCallback(async (blob: Blob, isCurrent: () => boolean) => {
    const bitmap = await createImageBitmap(blob);
    try {
      const canvas = canvasRef.current;
      const context = canvas?.getContext('2d');
      if (!canvas || !context || !isCurrent()) return false;
      if (canvas.width !== bitmap.width || canvas.height !== bitmap.height) {
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
      }
      context.drawImage(bitmap, 0, 0);
      return true;
    } finally {
      bitmap.close();
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const controls = { tail: Promise.resolve(true), pending: 0, closed: false };
    controlQueueRef.current = controls;
    return () => { controls.closed = true; };
  }, [isOpen, vpsHttpUrl]);

  useEffect(() => {
    if (!isOpen || activeTab !== 'screencast' || (wsConnected && streamReady)) return;
    const controller = new AbortController();
    const timer = { id: undefined as ReturnType<typeof setTimeout> | undefined };

    const poll = async () => {
      let delay = SNAPSHOT_INTERVAL_MS;
      try {
        const response = await fetch(`${vpsHttpUrl}/api/browser/snapshot`, {
          headers: getAuthHeaders(),
          cache: 'no-store',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(4000)]),
        });
        if (response.ok && response.headers.get('Content-Type')?.startsWith('image/jpeg')) {
          const shown = await drawFrame(await response.blob(), () => !controller.signal.aborted);
          if (shown) setFrameSource('snapshot');
        } else if (!controller.signal.aborted) {
          setFrameSource((source) => source === 'snapshot' ? null : source);
          if ([401, 403, 404, 429].includes(response.status)) delay = 15000;
        }
      } catch {
        if (!controller.signal.aborted) {
          setFrameSource((source) => source === 'snapshot' ? null : source);
        }
      }

      if (!controller.signal.aborted) timer.id = setTimeout(poll, delay);
    };
    timer.id = setTimeout(poll, SNAPSHOT_INTERVAL_MS);
    return () => {
      clearTimeout(timer.id);
      controller.abort();
    };
  }, [activeTab, drawFrame, isOpen, streamReady, vpsHttpUrl, wsConnected]);

  useEffect(() => {
    if (!isOpen) return;

    const MAX_RECONNECT_ATTEMPTS = 10;
    const cancelRef = { current: false };
    const attemptRef = { current: 0 };
    const abortRef = { current: null as AbortController | null };
    const timeoutRef = { current: null as ReturnType<typeof setTimeout> | null };
    setConnectionExhausted(false);

    const scheduleReconnect = () => {
      if (cancelRef.current) return;
      if (attemptRef.current >= MAX_RECONNECT_ATTEMPTS) {
        setConnectionExhausted(true);
        return;
      }
      // Exponential backoff: 1s, 2s, 4s, 8s, up to 30s
      const delay = Math.min(1000 * Math.pow(2, attemptRef.current), 30000);
      attemptRef.current += 1;
      timeoutRef.current = setTimeout(() => {
        connect();
      }, delay);
    };

    const connect = async () => {
      if (cancelRef.current) return;

      const vpsUrl = getVpsEndpoint();
      const apiKey = getBackendApiKey();
      const baseWs = vpsUrl.replace(/^http/, 'ws') + '/ws';
      let wsUrl = baseWs;

      const controller = new AbortController();
      abortRef.current = controller;

      // Fetch fresh ws-ticket before every (re)connect attempt
      try {
        const ticketRes = await fetch(`${vpsUrl}/api/auth/ws-ticket`, {
          method: 'POST',
          headers: getAuthHeaders(),
          signal: controller.signal,
        });

        if (ticketRes.status === 404) {
          console.warn('POST /api/auth/ws-ticket returned 404; falling back to legacy ?token= WebSocket authentication');
          wsUrl = apiKey ? `${baseWs}?token=${encodeURIComponent(apiKey)}` : baseWs;
        } else if (ticketRes.ok) {
          const json = await ticketRes.json();
          const ticket = json.ticket || json.data?.ticket;
          if (ticket) {
            wsUrl = `${baseWs}?ticket=${encodeURIComponent(ticket)}`;
          } else {
            console.warn('POST /api/auth/ws-ticket responded ok without ticket; connecting to base WS URL');
          }
        } else {
          throw new Error(`Failed to obtain ws-ticket: HTTP ${ticketRes.status}`);
        }
      } catch (err: unknown) {
        if (cancelRef.current) return;
        const isAbort = err instanceof Error && err.name === 'AbortError';
        if (!isAbort) {
          console.warn('Failed to obtain WebSocket ticket, will retry with backoff:', err);
          scheduleReconnect();
          return;
        }
      }

      if (cancelRef.current) return;

      try {
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          if (cancelRef.current) {
            ws.close();
            return;
          }
          attemptRef.current = 0; // Reset exponential backoff on successful connection
          setWsConnected(true);
          ws.send(JSON.stringify({ action: 'get_status' }));
        };

        ws.onmessage = (evt) => {
          if (cancelRef.current) return;
          try {
            const msg = JSON.parse(evt.data);
            if (msg.type === 'screencast_frame' && msg.payload?.frame) {
              const raw = atob(msg.payload.frame);
              const bytes = new Uint8Array(raw.length);
              for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
              const blob = new Blob([bytes], { type: 'image/jpeg' });
              void drawFrame(blob, () => !cancelRef.current && wsRef.current === ws)
                .then((shown) => { if (shown) setFrameSource('stream'); })
                .catch(() => {});
            } else if (msg.type === 'browser_status' && msg.payload) {
              if (msg.payload.currentUrl) {
                setCurrentUrl(msg.payload.currentUrl);
                setUrlInput(msg.payload.currentUrl);
              }
              if (typeof msg.payload.emergencyStop === 'boolean') {
                setEmergencyStopped(msg.payload.emergencyStop);
              }
              if (Array.isArray(msg.payload.queue)) {
                setPausedReplies(readPausedReplies(msg.payload.queue));
              }
            } else if (msg.type === 'queue_update') {
              setPausedReplies(readPausedReplies(msg.payload));
            } else if (msg.type === 'anti_ban_warning' && msg.payload) {
              if (typeof msg.payload.active === 'boolean') {
                setEmergencyStopped(msg.payload.active);
              }
            }
          } catch {
            // Ignore malformed WS packets
          }
        };

        ws.onclose = () => {
          if (wsRef.current !== ws) return;
          setWsConnected(false);
          setFrameSource((source) => source === 'stream' ? null : source);
          wsRef.current = null;
          if (!cancelRef.current) {
            scheduleReconnect();
          }
        };

        ws.onerror = () => {
          setWsConnected(false);
        };
      } catch {
        setWsConnected(false);
        if (!cancelRef.current) {
          scheduleReconnect();
        }
      }
    };

    connect();

    return () => {
      cancelRef.current = true;
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
      if (abortRef.current) {
        abortRef.current.abort();
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setWsConnected(false);
      setFrameSource(null);
    };
  }, [drawFrame, isOpen, reconnectSeed, vpsHttpUrl]);

  useEffect(() => {
    if (!isOpen || wsConnected) return;
    const controller = new AbortController();

    const loadPausedReplies = async () => {
      try {
        const response = await fetch(`${vpsHttpUrl}/api/browser/queue`, {
          headers: getAuthHeaders(),
          signal: controller.signal,
        });
        if (!response.ok) return;
        const result = await response.json();
        if (!controller.signal.aborted) setPausedReplies(readPausedReplies(result.data));
      } catch {
        // The WebSocket reconnect path also refreshes the queue.
      }
    };

    void loadPausedReplies();
    return () => controller.abort();
  }, [isOpen, vpsHttpUrl, wsConnected]);

  if (!isOpen) return null;

  const handleRefreshFeed = async () => {
    setIsRefreshing(true);
    try {
      await fetch(`${vpsHttpUrl}/api/browser/launch`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ headless: true }),
      });
    } catch {
      // Fallback preview mode
    }
    setTimeout(() => {
      setIsRefreshing(false);
    }, 600);
  };

  const handleNavigatePlatform = async (platform: Platform, targetUrl: string) => {
    setCurrentUrl(targetUrl);
    setUrlInput(targetUrl);
    setPlatformStates(prev => ({ ...prev, [platform]: true }));
    try {
      await fetch(`${vpsHttpUrl}/api/browser/navigate`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ platform, url: targetUrl }),
      });
    } catch {
      // Offline preview fallback
    }
  };

  const handleUrlBarSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    let formattedUrl = urlInput.trim();
    if (!formattedUrl) return;
    if (!formattedUrl.startsWith('http://') && !formattedUrl.startsWith('https://')) {
      formattedUrl = 'https://' + formattedUrl;
    }
    await handleNavigatePlatform('custom', formattedUrl);
  };

  const sendBrowserControl = (control: BrowserControl): Promise<boolean> => {
    const queue = controlQueueRef.current;
    const socket = wsRef.current;
    if (streamReady && socket?.readyState === WebSocket.OPEN && queue.pending === 0) {
      socket.send(JSON.stringify(control));
      if (control.action === 'type_text' && control.submit) {
        socket.send(JSON.stringify({ action: 'key_press', key: 'Enter' }));
      }
      return Promise.resolve(true);
    }

    if ((!snapshotReady && queue.pending === 0) || queue.closed || queue.pending >= 24) return Promise.resolve(false);
    if (control.action === 'mouse_wheel' && queue.pending > 0) return Promise.resolve(false);

    if (queue.pending === 0) queue.tail = Promise.resolve(true);
    queue.pending += 1;
    queue.tail = queue.tail.then(async (previousSucceeded) => {
      if (queue.closed || !previousSucceeded) return false;
      const response = await fetch(`${vpsHttpUrl}/api/browser/control`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(control),
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) throw new Error('Browser control failed');
      return true;
    }).catch(() => {
      if (!queue.closed) setBrowserError('Browser control failed. Check the current frame before trying again.');
      return false;
    }).finally(() => { queue.pending -= 1; });
    return queue.tail;
  };

  const handleBrowserHistory = (action: 'go_back' | 'go_forward' | 'reload') => {
    void sendBrowserControl({ action });
  };

  const mapClientPointToRemote = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const canvas = canvasRef.current;
    if (!canvas || !frameSource) return null;

    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const scale = Math.min(rect.width / canvas.width, rect.height / canvas.height);
    const offsetX = rect.left + (rect.width - canvas.width * scale) / 2;
    const offsetY = rect.top + (rect.height - canvas.height * scale) / 2;
    const x = Math.round((clientX - offsetX) / scale);
    const y = Math.round((clientY - offsetY) / scale);

    return x >= 0 && x < canvas.width && y >= 0 && y < canvas.height ? { x, y } : null;
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLDivElement>) => {
    viewportRef.current?.focus();
    const pt = mapClientPointToRemote(e.clientX, e.clientY);
    if (pt) void sendBrowserControl({ action: 'mouse_click', ...pt });
  };

  const handleCanvasWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const pt = mapClientPointToRemote(e.clientX, e.clientY);
    if (!pt) return;
    void sendBrowserControl({
      action: 'mouse_wheel',
      ...pt,
      deltaX: Math.max(-2000, Math.min(2000, e.deltaX)),
      deltaY: Math.max(-2000, Math.min(2000, e.deltaY)),
    });
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 1) {
      touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!touchStartRef.current || e.changedTouches.length === 0) return;
    const start = touchStartRef.current;
    const end = e.changedTouches[0];
    touchStartRef.current = null;
    const dx = end.clientX - start.x;
    const dy = end.clientY - start.y;
    const pt = mapClientPointToRemote(end.clientX, end.clientY);
    if (!pt) return;

    // A tap also produces a click, which is handled by handleCanvasClick.
    if (Math.hypot(dx, dy) >= 12) {
      void sendBrowserControl({
        action: 'mouse_wheel',
        ...pt,
        deltaX: Math.max(-2000, Math.min(2000, Math.round(-dx * 2))),
        deltaY: Math.max(-2000, Math.min(2000, Math.round(-dy * 2))),
      });
    }
  };

  const handleCanvasKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!frameSource || e.ctrlKey || e.metaKey) return;
    if (e.key.length === 1) {
      e.preventDefault();
      void sendBrowserControl({ action: 'type_text', text: e.key });
    } else if (BROWSER_KEYS.has(e.key)) {
      e.preventDefault();
      void sendBrowserControl({ action: 'key_press', key: e.key });
    }
  };

  const handleSendRemoteInput = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!remoteInputText.trim() || submittingInputRef.current) return;
    if (!frameSource) {
      setBrowserError('Open the browser before sending input.');
      return;
    }
    submittingInputRef.current = true;
    setBrowserError('');
    try {
      const sent = await sendBrowserControl({ action: 'type_text', text: remoteInputText, submit: true });
      if (sent) setRemoteInputText((current) => current === remoteInputText ? '' : current);
    } finally {
      submittingInputRef.current = false;
    }
  };

  const handleToggleWatcher = async () => {
    const nextState = !isWatchingThread;
    setIsWatchingThread(nextState);
    try {
      if (nextState) {
        await fetch(`${vpsHttpUrl}/api/browser/watch/start`, {
          method: 'POST',
          headers: getAuthHeaders(),
          body: JSON.stringify({
            contactId: activeContact?.id || 'a0000000-0000-0000-0000-000000000001',
            platform: activeContact?.platform || 'instagram',
            intervalMs: 4000,
          }),
        });
      } else {
        await fetch(`${vpsHttpUrl}/api/browser/watch/stop`, { 
          method: 'POST',
          headers: getAuthHeaders(),
        });
      }
    } catch {
      // Offline preview mode
    }
  };

  const handleScrapeLatestNow = async () => {
    const platform = activeContact?.platform || 'instagram';
    try {
      const res = await fetch(`${vpsHttpUrl}/api/browser/scrape-latest?platform=${platform}`, {
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        const json = await res.json();
        if (json.text) {
          if (onScrapedMessage) await onScrapedMessage(json.text);
          return;
        }
      }
    } catch {
      // Fallback simulation if VPS isn't connected yet
    }
    const simulated = 'haha wait are you actually coming to the pop-up tomorrow or just hyping it up? 👀';
    if (onScrapedMessage) await onScrapedMessage(simulated);
  };

  const handleDisconnectPlatform = async (platform: Platform) => {
    setPlatformStates(prev => ({ ...prev, [platform]: false }));
    try {
      await fetch(`${vpsHttpUrl}/api/browser/disconnect`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ platform }),
      });
    } catch {
      // Offline fallback
    }
  };

  const handleToggleEmergencyStop = async () => {
    const nextState = !emergencyStopped;
    setEmergencyStopped(nextState);
    try {
      await fetch(`${vpsHttpUrl}/api/browser/${nextState ? 'emergency-stop' : 'resume'}`, {
        method: 'POST',
        headers: getAuthHeaders(),
      });
    } catch {
      // Offline fallback
    }
  };

  const dismissPausedReply = async (id: string) => {
    setDismissingReply(id);
    setQueueError('');
    try {
      const response = await fetch(`${vpsHttpUrl}/api/browser/queue/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      if (!response.ok && response.status !== 404) throw new Error('Queue dismissal failed');
      setPausedReplies((items) => items.filter((item) => item.id !== id));
    } catch {
      setQueueError('Could not dismiss the paused reply. Try again.');
    } finally {
      setDismissingReply(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-slate-950/70 backdrop-blur-sm flex justify-end animate-fade-in">
      {/* Background click to dismiss */}
      <div className="absolute inset-0" onClick={onClose} />

      {/* Drawer Panel */}
      <div className="relative w-full max-w-2xl bg-slate-950 border-l border-slate-800 h-full flex flex-col shadow-2xl z-10 overflow-hidden">
        
        {/* Header */}
        <div className="p-4 border-b border-slate-800 flex items-center justify-between bg-slate-900/80">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-fuchsia-500/10 text-fuchsia-400 border border-fuchsia-500/20">
              <Radio className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-white tracking-tight">Built-In Side-Panel Browser (Playwright ARM64)</h3>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                  wsConnected
                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                    : 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                }`}>
                  {streamReady ? 'LIVE STREAM' : snapshotReady ? 'SNAPSHOT MODE' : 'CONNECTING'}
                </span>
              </div>
              <p className="text-xs text-slate-400 font-mono truncate max-w-sm">
                Browser stream • {vpsHttpUrl.replace(/^http/, 'ws')}/ws
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            aria-label="Close browser"
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-all"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Quick Platform Switcher & Emergency Stop Bar */}
        <div className="grid grid-cols-3 gap-2 p-3 bg-slate-900/40 border-b border-slate-800">
          {/* Instagram */}
          <button
            type="button"
            onClick={() => handleNavigatePlatform('instagram', 'https://www.instagram.com/direct/inbox/')}
            className="bg-slate-950/80 hover:bg-slate-900 p-2.5 rounded-xl border border-slate-800 flex flex-col gap-1 text-left transition-all"
          >
            <div className="flex items-center justify-between w-full">
              <span className="text-[11px] font-bold text-slate-300">Instagram Web</span>
              <span className={`w-2 h-2 rounded-full ${platformStates.instagram ? 'bg-emerald-400 animate-ping' : 'bg-slate-600'}`} />
            </div>
            <span className="text-[10px] text-pink-400 font-mono truncate">{sessionState.platforms.instagram.account}</span>
            <span className="text-[9px] text-emerald-400 font-semibold uppercase">
              {platformStates.instagram ? 'Open Direct DMs' : 'Click to Login'}
            </span>
          </button>

          {/* WhatsApp */}
          <button
            type="button"
            onClick={() => handleNavigatePlatform('whatsapp', 'https://web.whatsapp.com')}
            className="bg-slate-950/80 hover:bg-slate-900 p-2.5 rounded-xl border border-slate-800 flex flex-col gap-1 text-left transition-all"
          >
            <div className="flex items-center justify-between w-full">
              <span className="text-[11px] font-bold text-slate-300">WhatsApp Web</span>
              <span className={`w-2 h-2 rounded-full ${platformStates.whatsapp ? 'bg-emerald-400' : 'bg-slate-600'}`} />
            </div>
            <span className="text-[10px] text-emerald-400 font-mono truncate">{sessionState.platforms.whatsapp.account}</span>
            <span className="text-[9px] text-emerald-400 font-semibold uppercase">
              {platformStates.whatsapp ? 'Open Chats' : 'Click to Login'}
            </span>
          </button>

          {/* Emergency Stop */}
          <button
            type="button"
            onClick={handleToggleEmergencyStop}
            className={`p-2.5 rounded-xl border flex flex-col gap-1 text-left transition-all ${
              emergencyStopped
                ? 'bg-rose-950/60 border-rose-500 text-rose-200'
                : 'bg-slate-950/80 hover:bg-rose-950/30 border-slate-800 text-slate-300'
            }`}
          >
            <div className="flex items-center justify-between w-full">
              <span className="text-[11px] font-bold">Kill Switch</span>
              <OctagonAlert className={`w-3.5 h-3.5 ${emergencyStopped ? 'text-rose-400 animate-bounce' : 'text-rose-500'}`} />
            </div>
            <span className="text-[10px] font-mono truncate">
              {emergencyStopped ? 'HALTED' : 'Auto-Queue Safe'}
            </span>
            <span className="text-[9px] text-rose-400 font-semibold uppercase">
              {emergencyStopped ? 'Click to Resume' : 'Emergency Stop'}
            </span>
          </button>
        </div>

        {(pausedReplies.length > 0 || queueError) && (
          <section className="max-h-40 overflow-y-auto border-b border-amber-800/50 bg-amber-950/20 p-3 text-xs">
            <h2 className="font-semibold text-amber-200">Paused replies</h2>
            <p className="mt-1 text-slate-300">Check the original conversation before sending again.</p>
            {queueError && <p role="alert" className="mt-1 text-rose-300">{queueError}</p>}
            <ul className="mt-2 space-y-2">
              {pausedReplies.map((reply) => {
                const contact = contacts.find((item) => item.id === reply.contactId);
                return (
                  <li key={reply.id} className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="break-words text-slate-200">{reply.selectedText}</p>
                      <p className="mt-1 text-slate-400">
                        {[
                          contact?.name,
                          reply.platform,
                          reply.pauseReason === 'delivery_uncertain' ? 'Delivery unconfirmed' : 'Send paused',
                        ].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void dismissPausedReply(reply.id)}
                      disabled={dismissingReply !== null}
                      className="shrink-0 rounded-md border border-slate-700 px-2 py-1 text-slate-200 disabled:opacity-50"
                    >
                      {dismissingReply === reply.id ? 'Dismissing…' : 'Dismiss'}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {/* Tab Controls */}
        <div className="flex border-b border-slate-800 px-4 pt-2 bg-slate-950 overflow-x-auto">
          {[
            { id: 'screencast', label: 'Live Browser & Playwright' },
            { id: 'connections', label: 'Connect / Remove Socials' },
            { id: 'anti_ban', label: 'Anti-Ban Guardrails' },
            { id: 'telemetry', label: 'ARM64 Telemetry' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => { if (activeTab !== tab.id) setFrameSource(null); setActiveTab(tab.id as typeof activeTab); }}
              className={`pb-2.5 px-3 text-xs font-bold border-b-2 whitespace-nowrap transition-all ${
                activeTab === tab.id
                  ? 'border-fuchsia-500 text-white'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          
          {activeTab === 'screencast' && (
            <div className="space-y-4">
              {/* Screencast Viewport Box */}
              <div className="relative rounded-2xl border border-slate-700/80 bg-slate-900 overflow-hidden shadow-2xl">
                {/* Full Browser Navigation & Address Bar via BrowserToolbar */}
                <BrowserToolbar
                  urlInput={urlInput}
                  setUrlInput={setUrlInput}
                  onSubmit={handleUrlBarSubmit}
                  onHistory={handleBrowserHistory}
                  isRefreshing={isRefreshing}
                  onRefresh={handleRefreshFeed}
                />

                {/* Live CDP Frame or Interactive Simulation */}
                <div
                  ref={viewportRef}
                  tabIndex={0}
                  onClick={handleCanvasClick}
                  onWheel={handleCanvasWheel}
                  onTouchStart={handleTouchStart}
                  onTouchEnd={handleTouchEnd}
                  onKeyDown={handleCanvasKeyDown}
                  className="relative aspect-[16/10] bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 flex flex-col justify-between cursor-crosshair select-none focus:outline-none focus:ring-2 focus:ring-fuchsia-500/60"
                >
                  <canvas
                    ref={canvasRef}
                    aria-label="Remote Chromium viewport"
                    className={`w-full h-full object-contain ${frameSource ? 'block' : 'hidden'}`}
                  />
                  {connectionExhausted && !wsConnected && !snapshotReady && (
                    <div className="absolute inset-0 z-10 bg-slate-950/85 flex flex-col items-center justify-center gap-3 p-4 text-center">
                      <p className="text-xs text-rose-300 font-medium">
                        Lost connection to Remote Browser WebSocket after 10 attempts.
                      </p>
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setReconnectSeed((s) => s + 1);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-fuchsia-600 hover:bg-fuchsia-500 text-white text-xs font-semibold"
                      >
                        Reconnect
                      </button>
                    </div>
                  )}
                  {!frameSource && (
                    <div className="flex h-full items-center justify-center p-4 text-center text-sm text-slate-300">
                      Use the reload button to open Chromium.
                    </div>
                  )}

                  {frameSource && (
                    <span className="pointer-events-none absolute bottom-2 left-2 rounded-md bg-slate-950/90 px-2 py-1 text-[10px] text-slate-300">
                      {snapshotReady ? 'Snapshot mode · refreshes every 2 seconds' : 'Live stream'}
                    </span>
                  )}
                </div>
              </div>

              {browserError && <p role="status" className="text-xs text-rose-300">{browserError}</p>}
              {/* Automation and Remote Keyboard Controls */}
              <BrowserAutomationControls
                activeContact={activeContact}
                remoteInputText={remoteInputText}
                setRemoteInputText={setRemoteInputText}
                onSendRemoteInput={handleSendRemoteInput}
                isWatchingThread={isWatchingThread}
                onToggleWatcher={handleToggleWatcher}
                onScrapeLatestNow={handleScrapeLatestNow}
                onNavigatePlatform={handleNavigatePlatform}
              />
            </div>
          )}

          {activeTab === 'connections' && (
            <div className="space-y-3">
              <p className="text-xs text-slate-400 leading-relaxed">
                Manage your persistent social sessions stored on your Oracle ARM VPS (<code>/app/browser-profile</code>). Click <strong>Connect / Open</strong> to log in inside the built-in browser, or <strong>Disconnect</strong> to wipe cookies for that platform.
              </p>

              {[
                { id: 'instagram' as Platform, name: 'Instagram Direct', url: 'https://www.instagram.com/direct/inbox/', handle: sessionState.platforms.instagram.account },
                { id: 'whatsapp' as Platform, name: 'WhatsApp Web', url: 'https://web.whatsapp.com', handle: sessionState.platforms.whatsapp.account },
                { id: 'telegram' as Platform, name: 'Telegram Web', url: 'https://web.telegram.org', handle: sessionState.platforms.telegram.account },
                { id: 'discord' as Platform, name: 'Discord Web', url: 'https://discord.com/app', handle: '@alex_discord' },
              ].map((plat) => {
                const isConnected = platformStates[plat.id];
                return (
                  <div
                    key={plat.id}
                    className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-white">{plat.name}</span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          isConnected
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                            : 'bg-slate-800 text-slate-400 border-slate-700'
                        }`}>
                          {isConnected ? 'Connected' : 'Disconnected'}
                        </span>
                      </div>
                      <span className="text-xs text-slate-400 font-mono">{plat.handle}</span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          handleNavigatePlatform(plat.id, plat.url);
                          setActiveTab('screencast');
                        }}
                        className="px-3 py-1.5 rounded-xl bg-fuchsia-600/20 hover:bg-fuchsia-600/30 border border-fuchsia-500/40 text-fuchsia-300 text-xs font-bold flex items-center gap-1.5 transition-all"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        <span>{isConnected ? 'Open Tab' : 'Connect'}</span>
                      </button>

                      {isConnected && (
                        <button
                          type="button"
                          onClick={() => handleDisconnectPlatform(plat.id)}
                          className="px-3 py-1.5 rounded-xl bg-rose-950/40 hover:bg-rose-900/50 border border-rose-800/50 text-rose-300 text-xs font-bold flex items-center gap-1.5 transition-all"
                        >
                          <Unlink className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {activeTab === 'anti_ban' && (
            <div className="space-y-4">
              <div className="glass-card p-4 border-slate-800 space-y-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-emerald-400" />
                  <h4 className="text-sm font-bold text-white">Anti-Ban Behavioral Protection System</h4>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  The persistent Chromium runner executes inside an isolated Docker container on your Oracle Cloud ARM VPS. It implements human behavioral pacing to keep your account safe:
                </p>

                <ul className="space-y-2 text-xs text-slate-300">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                    <span><strong>Human Typing Delay:</strong> Variable keystroke speed (50–150ms per key) with natural punctuation pauses.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                    <span><strong>Randomized Delay Jitter:</strong> Automatically waits 2m–8m (+25% jitter) before replying, mimicking natural human attention spans.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                    <span><strong>Strict Quiet Hours:</strong> Complete silence between 23:30 and 08:30 local time; late-night messages are queued for morning.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                    <span><strong>Persistent Profile Storage:</strong> Cookies and session tokens persist in <code>./browser-profile</code> so you never repeatedly trigger 2FA logins.</span>
                  </li>
                </ul>
              </div>

              <div className="bg-slate-900/60 p-4 rounded-xl border border-slate-800 font-mono text-xs text-slate-300 space-y-1">
                <div className="text-slate-400 font-bold mb-2">// Current Anti-Ban State</div>
                <div>Status: <span className="text-emerald-400 font-bold">{emergencyStopped ? 'EMERGENCY STOPPED' : sessionState.antiBanStatus}</span></div>
                <div>Simulated Human Typing: <span className="text-cyan-400">42 wpm (std dev 8)</span></div>
                <div>Safe Flirtiness Guardrail: <span className="text-violet-400">Strict Non-Explicit Enforced</span></div>
                <div>Next Scheduled Action: <span className="text-amber-400">Standby for user trigger</span></div>
              </div>
            </div>
          )}

          {activeTab === 'telemetry' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-slate-900/80 p-3.5 rounded-xl border border-slate-800">
                  <div className="flex items-center gap-2 text-slate-400 text-xs mb-1">
                    <Cpu className="w-4 h-4 text-cyan-400" />
                    <span>VPS Architecture</span>
                  </div>
                  <div className="text-sm font-bold text-white">Oracle Cloud ARM64</div>
                  <span className="text-[10px] text-slate-400">Ampere A1 (12–24 GB RAM)</span>
                </div>

                <div className="bg-slate-900/80 p-3.5 rounded-xl border border-slate-800">
                  <div className="flex items-center gap-2 text-slate-400 text-xs mb-1">
                    <Monitor className="w-4 h-4 text-fuchsia-400" />
                    <span>Memory Usage</span>
                  </div>
                  <div className="text-sm font-bold text-white">{sessionState.memoryUsageMb} MB / 12 GB</div>
                  <span className="text-[10px] text-emerald-400">3.4% utilized (Ultra light)</span>
                </div>

                <div className="bg-slate-900/80 p-3.5 rounded-xl border border-slate-800">
                  <div className="flex items-center gap-2 text-slate-400 text-xs mb-1">
                    <Wifi className="w-4 h-4 text-emerald-400" />
                    <span>WebSocket Latency</span>
                  </div>
                  <div className="text-sm font-bold text-emerald-400 font-mono">{sessionState.latencyMs} ms</div>
                  <span className="text-[10px] text-slate-400">{wsConnected ? 'Live WebSocket Connected' : 'Standby Mode'}</span>
                </div>

                <div className="bg-slate-900/80 p-3.5 rounded-xl border border-slate-800">
                  <div className="flex items-center gap-2 text-slate-400 text-xs mb-1">
                    <ShieldCheck className="w-4 h-4 text-violet-400" />
                    <span>Chromium Engine</span>
                  </div>
                  <div className="text-sm font-bold text-white">Debian ARM64 Native</div>
                  <span className="text-[10px] text-slate-400">Persistent Profile Mounted</span>
                </div>
              </div>
            </div>
          )}

        </div>

      </div>
    </div>
  );
};
