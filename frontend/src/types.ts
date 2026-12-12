// Single Source of Truth: Re-export all universal types from shared/types.ts
export * from '../../shared/types';

import { Platform } from '../../shared/types';

// Frontend-specific UI and session state interfaces
export interface RemoteSessionState {
  isConnected: boolean;
  vpsHost: string;
  activePlatform: Platform;
  platforms: {
    instagram: { status: 'connected' | 'reconnecting' | 'disconnected' | 'needs_2fa'; lastSeen: string; account: string };
    whatsapp: { status: 'connected' | 'reconnecting' | 'disconnected' | 'needs_2fa'; lastSeen: string; account: string };
    telegram: { status: 'connected' | 'reconnecting' | 'disconnected' | 'needs_2fa'; lastSeen: string; account: string };
  };
  latencyMs: number;
  memoryUsageMb: number;
  antiBanStatus: 'idle' | 'sleeping_quiet_hours' | 'jitter_waiting' | 'human_typing' | 'active_scrolling';
  currentAction?: string;
}

export type ActiveNavTab = 'dashboard' | 'chat' | 'reports' | 'heuristics' | 'personalities' | 'settings';
