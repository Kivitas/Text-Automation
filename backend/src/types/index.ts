import type { Platform } from '../../../shared/types';

declare module '../../../shared/types' {
  interface AISettings {
    emergencyStop?: boolean;
    geminiConfigured?: boolean;
    openrouterConfigured?: boolean;
    anthropicConfigured?: boolean;
    geminiApiKeyConfigured?: boolean;
    openrouterApiKeyConfigured?: boolean;
    anthropicApiKeyConfigured?: boolean;
  }
}

export type * from '../../../shared/types';

export interface QueuedAutoReply {
  id: string;
  contactId: string;
  messageId?: string;
  incomingMessageId?: string;
  suggestionId: string;
  textToSend?: string;
  selectedText: string;
  delaySeconds: number;
  scheduledTime?: number;
  scheduledSendTime?: string;
  status: 'pending' | 'queued' | 'executing' | 'sending' | 'completed' | 'sent' | 'paused' | 'cancelled' | 'failed';
  enqueuedAt?: string;
  platform?: Platform;
  pauseReason?: 'delivery_uncertain' | 'storage_error' | 'dispatch_failed';
}

export interface BrowserStatus {
  isRunning: boolean;
  activePlatform: Platform | null;
  currentUrl: string | null;
  isLoggedIn: boolean;
  screencastActive: boolean;
  connectedClients: number;
  lastError: string | null;
}

export interface WSBroadcastEvent {
  type: 'screencast_frame' | 'browser_status' | 'suggestion_ready' | 'message_sent' | 'queue_update' | 'anti_ban_warning' | 'incoming_message';
  payload: any;
  timestamp: string;
}

export interface SelectorHealthStatus {
  healthy: boolean;
  platform: Platform;
  missingLandmarks: string[];
  checkedAt: string;
  inputFound?: boolean;
  bubblesFound?: boolean;
  activeSelector?: string;
}
