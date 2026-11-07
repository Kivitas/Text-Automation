import { RemoteSessionState } from '../types';

export const INITIAL_REMOTE_SESSION: RemoteSessionState = {
  isConnected: true,
  vpsHost: 'oracle-arm-vps.internal:3001',
  activePlatform: 'instagram',
  platforms: {
    instagram: { status: 'connected', lastSeen: 'Just now', account: '@alex.codes' },
    whatsapp: { status: 'connected', lastSeen: '3m ago', account: '+1 (555) 014-9921' },
    telegram: { status: 'connected', lastSeen: '12m ago', account: '@alex_dev' },
  },
  latencyMs: 38,
  memoryUsageMb: 412,
  antiBanStatus: 'human_typing',
  currentAction: 'Simulating human mouse curve & typing speed (42 wpm)...',
};
