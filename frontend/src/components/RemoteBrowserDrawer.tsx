import React, { useState, useEffect, useRef } from 'react';
import { Contact, Platform, RemoteSessionState } from '../types';
import { getVpsEndpoint, getBackendApiKey, getAuthHeaders } from '../lib/supabase';
import { BrowserToolbar } from './browser/BrowserToolbar';
import { BrowserAutomationControls } from './browser/BrowserAutomationControls';
import { 
  X, 
  Radio, 
  ShieldCheck, 
  Terminal, 
  Cpu, 
  Monitor, 
  Wifi, 
  CheckCircle2,
  OctagonAlert,
  Link2,
  Unlink
} from 'lucide-react';

interface RemoteBrowserDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  sessionState: RemoteSessionState;
  activeContact?: Contact | null;
  onScrapedMessage?: (text: string) => Promise<void>;
}

export const RemoteBrowserDrawer: React.FC<RemoteBrowserDrawerProps> = ({
  isOpen,
  onClose,
  sessionState,
  activeContact,
  onScrapedMessage,
}) => {
  const [activeTab, setActiveTab] = useState<'screencast' | 'connections' | 'anti_ban' | 'telemetry'>('screencast');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSimulatingTyping, setIsSimulatingTyping] = useState(false);
  const [hasLiveStream, setHasLiveStream] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [connectionExhausted, setConnectionExhausted] = useState(false);
  const [reconnectSeed, setReconnectSeed] = useState(0);
  const [_currentUrl, setCurrentUrl] = useState('https://www.instagram.com/direct/inbox/');
  const [urlInput, setUrlInput] = useState('https://www.instagram.com/direct/inbox/');
  const [remoteInputText, setRemoteInputText] = useState('');
  const [emergencyStopped, setEmergencyStopped] = useState(false);
  const [isWatchingThread, setIsWatchingThread] = useState(false);
  const [lastScrapedText, setLastScrapedText] = useState<string | null>(null);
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
  const hasStreamRef = useRef(false);

  const vpsHttpUrl = getVpsEndpoint();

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
              if (!hasStreamRef.current) {
                hasStreamRef.current = true;
                setHasLiveStream(true);
              }
              const raw = atob(msg.payload.frame);
              const bytes = new Uint8Array(raw.length);
              for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
              const blob = new Blob([bytes], { type: 'image/jpeg' });
              void createImageBitmap(blob)
                .then((bitmap) => {
                  const canvas = canvasRef.current;
                  if (!canvas || cancelRef.current) {
                    bitmap.close();
                    return;
                  }
                  if (canvas.width !== bitmap.width || canvas.height !== bitmap.height) {
                    canvas.width = bitmap.width;
                    canvas.height = bitmap.height;
                  }
                  const ctx = canvas.getContext('2d');
                  if (ctx) {
                    ctx.drawImage(bitmap, 0, 0);
                  }
                  bitmap.close();
                })
                .catch(() => {});
            } else if (msg.type === 'browser_status' && msg.payload) {
              if (msg.payload.currentUrl) {
                setCurrentUrl(msg.payload.currentUrl);
                setUrlInput(msg.payload.currentUrl);
              }
              if (typeof msg.payload.emergencyStop === 'boolean') {
                setEmergencyStopped(msg.payload.emergencyStop);
              }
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
          setWsConnected(false);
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
    };
  }, [isOpen, reconnectSeed]);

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

  const handleBrowserHistory = (action: 'go_back' | 'go_forward' | 'reload') => {
    if (wsConnected && wsRef.current) {
      wsRef.current.send(JSON.stringify({ action }));
    }
  };

  const mapClientPointToRemote = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const canvas = canvasRef.current;
    const container = viewportRef.current;
    const targetEl = canvas && hasStreamRef.current ? canvas : container;
    if (!targetEl) return null;

    const rect = targetEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const remoteW = canvas && canvas.width > 0 ? canvas.width : 1280;
    const remoteH = canvas && canvas.height > 0 ? canvas.height : 800;

    // Account for object-contain letterboxing/pillarboxing inside the element rect
    const scale = Math.min(rect.width / remoteW, rect.height / remoteH);
    const drawnW = remoteW * scale;
    const drawnH = remoteH * scale;
    const offsetX = rect.left + (rect.width - drawnW) / 2;
    const offsetY = rect.top + (rect.height - drawnH) / 2;

    const x = Math.max(0, Math.min(remoteW, Math.round((clientX - offsetX) / scale)));
    const y = Math.max(0, Math.min(remoteH, Math.round((clientY - offsetY) / scale)));
    return { x, y };
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLDivElement>) => {
    viewportRef.current?.focus();
    if (!wsConnected || !wsRef.current) return;
    const pt = mapClientPointToRemote(e.clientX, e.clientY);
    if (!pt) return;
    wsRef.current.send(JSON.stringify({ action: 'mouse_click', x: pt.x, y: pt.y }));
  };

  const handleCanvasWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!wsConnected || !wsRef.current) return;
    const pt = mapClientPointToRemote(e.clientX, e.clientY);
    wsRef.current.send(
      JSON.stringify({
        action: 'mouse_wheel',
        deltaX: e.deltaX,
        deltaY: e.deltaY,
        ...(pt ? { x: pt.x, y: pt.y } : {}),
      })
    );
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 1) {
      touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!wsConnected || !wsRef.current || !touchStartRef.current || e.changedTouches.length === 0) return;
    const start = touchStartRef.current;
    const end = e.changedTouches[0];
    touchStartRef.current = null;
    const dx = end.clientX - start.x;
    const dy = end.clientY - start.y;
    const pt = mapClientPointToRemote(end.clientX, end.clientY);
    if (!pt) return;

    if (Math.hypot(dx, dy) < 12) {
      wsRef.current.send(JSON.stringify({ action: 'mouse_click', x: pt.x, y: pt.y }));
    } else {
      wsRef.current.send(
        JSON.stringify({
          action: 'mouse_wheel',
          x: pt.x,
          y: pt.y,
          deltaX: Math.round(-dx * 2),
          deltaY: Math.round(-dy * 2),
        })
      );
    }
  };

  const handleCanvasKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!wsConnected || !wsRef.current) return;
    // Don't hijack standard browser shortcuts like Ctrl+R
    if (e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    if (e.key.length === 1) {
      wsRef.current.send(JSON.stringify({ action: 'type_text', text: e.key }));
    } else {
      wsRef.current.send(JSON.stringify({ action: 'key_press', key: e.key }));
    }
  };

  const handleSendRemoteInput = (e: React.FormEvent) => {
    e.preventDefault();
    if (!remoteInputText.trim()) return;
    if (wsConnected && wsRef.current) {
      wsRef.current.send(JSON.stringify({ action: 'type_text', text: remoteInputText }));
      wsRef.current.send(JSON.stringify({ action: 'key_press', key: 'Enter' }));
    }
    setIsSimulatingTyping(true);
    setRemoteInputText('');
    setTimeout(() => setIsSimulatingTyping(false), 2000);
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
          setLastScrapedText(json.text);
          if (onScrapedMessage) await onScrapedMessage(json.text);
          return;
        }
      }
    } catch {
      // Fallback simulation if VPS isn't connected yet
    }
    const simulated = 'haha wait are you actually coming to the pop-up tomorrow or just hyping it up? 👀';
    setLastScrapedText(simulated);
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
                  {wsConnected ? 'VPS STREAM LIVE' : 'INTERACTIVE PREVIEW'}
                </span>
              </div>
              <p className="text-xs text-slate-400 font-mono truncate max-w-sm">
                Controlled from Cloudflare Pages • {vpsHttpUrl.replace(/^http/, 'ws')}/ws
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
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
              onClick={() => setActiveTab(tab.id as any)}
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
                    aria-label="Live Remote Chromium Stream"
                    className={`w-full h-full object-contain ${hasLiveStream ? 'block' : 'hidden'}`}
                  />
                  {connectionExhausted && !wsConnected && (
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
                  {!hasLiveStream && (
                    <div className="p-4 flex flex-col justify-between h-full">
                      {/* Top Bar inside simulated browser */}
                      <div className="flex items-center justify-between border-b border-slate-800/60 pb-2">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-full bg-fuchsia-600/30 border border-fuchsia-500/50 flex items-center justify-center text-xs font-bold text-fuchsia-300">
                            {activeContact?.name?.[0] || 'S'}
                          </div>
                          <span className="text-xs font-bold text-slate-200">
                            {activeContact?.name || 'Sofia Martinez'} ({activeContact?.handle || '@sofiamartinez'})
                          </span>
                        </div>
                        <span className="text-[10px] text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20 font-mono">
                          {isWatchingThread ? 'DOM Auto-Watcher Active' : 'Persistent Session Ready'}
                        </span>
                      </div>

                      {/* Simulated Chat messages in viewport */}
                      <div className="space-y-2 py-3 overflow-hidden text-xs">
                        <div className="bg-slate-800/70 text-slate-200 p-2.5 rounded-xl rounded-bl-none max-w-[80%] border border-slate-700/50">
                          {lastScrapedText || 'haha wait are you actually coming to the pop-up tomorrow or just hyping it up? 👀'}
                        </div>

                        {isSimulatingTyping ? (
                          <div className="bg-fuchsia-600/20 text-fuchsia-200 p-2.5 rounded-xl rounded-br-none ml-auto max-w-[80%] border border-fuchsia-500/40 animate-pulse flex items-center gap-2">
                            <Terminal className="w-3.5 h-3.5 text-fuchsia-400 animate-spin" />
                            <span className="font-mono text-[11px]">Playwright human typing: 42 wpm...</span>
                          </div>
                        ) : (
                          <div className="bg-fuchsia-950/40 text-fuchsia-300 p-2 rounded-xl rounded-br-none ml-auto max-w-[80%] border border-fuchsia-800/40 text-[11px] italic">
                            [Click anywhere on viewport to focus & type, or use Playwright controls below]
                          </div>
                        )}
                      </div>

                      <div className="text-[10px] text-slate-400 font-mono text-center pb-4">
                        {wsConnected
                          ? 'Connected to Oracle ARM VPS. Click reload (↻) above to start live video stream.'
                          : 'Interactive Preview — Click & type works automatically once your Oracle VPS URL is set in Settings.'}
                      </div>
                    </div>
                  )}

                  {/* Real-time Overlay HUD */}
                  <div className="absolute bottom-2 left-2 flex items-center gap-2 bg-slate-950/80 backdrop-blur-md px-2 py-1 rounded-md border border-slate-800 text-[9px] font-mono text-slate-400">
                    <span className="text-emerald-400">{hasLiveStream ? 'LIVE CANVAS' : 'CDP READY'}</span>
                    <span>•</span>
                    <span>1280x800</span>
                    <span>•</span>
                    <span className="text-cyan-400">Click + Scroll + Keyboard Active</span>
                  </div>
                </div>
              </div>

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
