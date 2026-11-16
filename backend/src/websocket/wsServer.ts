import { WebSocketServer, WebSocket } from 'ws';
import { Server, IncomingMessage } from 'http';
import { WSBroadcastEvent } from '../types';
import { browserController } from '../browser/controller';
import { automationQueue } from '../automation/queue';
import { rateLimiter } from '../automation/rateLimiter';
import { db } from '../db';
import { verifyWsAuth } from '../middleware/auth';
import { logger } from '../utils/logger';
import { formatError } from '../middleware/errorHandler';

interface ClientState {
  isAlive: boolean;
  messageTimestamps: number[];
}

const MAX_MESSAGES_PER_SEC = 35;
const MAX_BUFFERED_AMOUNT = 512 * 1024; // 512 KB backpressure threshold
const HEARTBEAT_INTERVAL_MS = 30000;

export class VibeWebSocketServer {
  private wss: WebSocketServer | null = null;
  private clients: Set<WebSocket> = new Set();
  private clientStates: Map<WebSocket, ClientState> = new Map();
  private screencastUnsubscribe: (() => void) | null = null;
  private heartbeatTimer: NodeJS.Timeout | null = null;

  public init(server: Server): void {
    this.wss = new WebSocketServer({
      server,
      path: '/ws',
      maxPayload: 64 * 1024, // 64 KB payload security cap
    });

    this.wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
      // 1. Verify authentication
      if (!verifyWsAuth(req)) {
        logger.warn('[WebSocket] Unauthorized handshake connection rejected');
        try {
          ws.send(
            JSON.stringify({
              type: 'error',
              payload: { message: 'Unauthorized: Valid ticket or API key required' },
              timestamp: new Date().toISOString(),
            })
          );
        } catch {
          // ignore write errors on rejecting socket
        }
        ws.close(1008, 'Policy Violation: Unauthorized');
        return;
      }

      this.clients.add(ws);
      this.clientStates.set(ws, { isAlive: true, messageTimestamps: [] });
      logger.info(`[WebSocket] Client connected. Total active clients: ${this.clients.size}`);

      // Handle pong heartbeats
      ws.on('pong', () => {
        const state = this.clientStates.get(ws);
        if (state) {
          state.isAlive = true;
        }
      });

      // Send initial status on connect
      const initialStatus: WSBroadcastEvent = {
        type: 'browser_status',
        payload: {
          ...browserController.getStatus(),
          emergencyStop: rateLimiter.isEmergencyStopped(),
          queuedCount: automationQueue.getItems().length,
        },
        timestamp: new Date().toISOString(),
      };
      this.sendToClient(ws, initialStatus);

      // Listen for client incoming messages/commands with rate limiting
      ws.on('message', (raw: string | Buffer) => {
        // Enforce per-client message rate limiting (max 35 msgs/sec)
        const now = Date.now();
        const state = this.clientStates.get(ws);
        if (state) {
          state.messageTimestamps = state.messageTimestamps.filter((t) => now - t < 1000);
          if (state.messageTimestamps.length >= MAX_MESSAGES_PER_SEC) {
            logger.warn('[WebSocket] Client exceeded message rate limit (35 msgs/sec)');
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(
                JSON.stringify({
                  type: 'rate_limited',
                  payload: { error: 'Too many messages sent. Max 35 messages per second allowed.' },
                  timestamp: new Date().toISOString(),
                })
              );
            }
            return;
          }
          state.messageTimestamps.push(now);
        }

        try {
          const data = JSON.parse(raw.toString());
          this.handleClientMessage(ws, data);
        } catch (e: unknown) {
          logger.warn('[WebSocket] Malformed message received:', { error: formatError(e) });
        }
      });

      ws.on('close', () => {
        this.clients.delete(ws);
        this.clientStates.delete(ws);
        logger.info(`[WebSocket] Client disconnected. Total active: ${this.clients.size}`);
      });

      ws.on('error', (err) => {
        logger.error('[WebSocket] Client error:', { error: formatError(err) });
        this.clients.delete(ws);
        this.clientStates.delete(ws);
      });
    });

    // Start 30s heartbeat interval
    this.heartbeatTimer = setInterval(() => {
      for (const client of this.clients) {
        const state = this.clientStates.get(client);
        if (!state || !state.isAlive) {
          logger.warn('[WebSocket] Terminating dead socket connection (failed pong)');
          this.clients.delete(client);
          this.clientStates.delete(client);
          client.terminate();
          continue;
        }
        state.isAlive = false;
        client.ping();
      }
    }, HEARTBEAT_INTERVAL_MS);

    // Subscribe to browser live screencast frames
    this.screencastUnsubscribe = browserController.addScreencastListener((frameBase64: string) => {
      this.broadcastScreencastFrame(frameBase64);
    });

    // Notify clients whenever automation queue changes
    automationQueue.onQueueChange(() => {
      this.broadcast({
        type: 'queue_update',
        payload: automationQueue.getItems(),
        timestamp: new Date().toISOString(),
      });
    });
  }

  private handleClientMessage(ws: WebSocket, msg: Record<string, unknown>): void {
    if (msg.action === 'emergency_stop') {
      rateLimiter.setEmergencyStop(true);
      automationQueue.cancelAll();
      db.updateSettings({ emergencyStop: true } as any).catch((err) => {
        logger.error(`[WebSocket] Failed to persist emergencyStop to DB: ${formatError(err)}`);
      });
      this.broadcast({
        type: 'anti_ban_warning',
        payload: { message: 'Emergency Stop engaged by client', active: true },
        timestamp: new Date().toISOString(),
      });
    } else if (msg.action === 'resume') {
      rateLimiter.setEmergencyStop(false);
      automationQueue.resume();
      db.updateSettings({ emergencyStop: false } as any).catch((err) => {
        logger.error(`[WebSocket] Failed to persist resume to DB: ${formatError(err)}`);
      });
      this.broadcast({
        type: 'anti_ban_warning',
        payload: { message: 'Emergency Stop disengaged, operations resumed', active: false },
        timestamp: new Date().toISOString(),
      });
    } else if (msg.action === 'get_status') {
      this.sendToClient(ws, {
        type: 'browser_status',
        payload: {
          ...browserController.getStatus(),
          emergencyStop: rateLimiter.isEmergencyStopped(),
          queue: automationQueue.getItems(),
        },
        timestamp: new Date().toISOString(),
      });
    } else if (msg.action === 'mouse_click' && typeof msg.x === 'number' && typeof msg.y === 'number') {
      browserController.clickAt(msg.x, msg.y).catch((e) => logger.warn('[WS] clickAt failed:', { error: formatError(e) }));
    } else if (msg.action === 'type_text' && typeof msg.text === 'string') {
      const boundedText = msg.text.slice(0, 4000);
      browserController.typeInput(boundedText).catch((e) => logger.warn('[WS] typeInput failed:', { error: formatError(e) }));
    } else if (msg.action === 'key_press' && typeof msg.key === 'string') {
      browserController.pressKey(msg.key).catch((e) => logger.warn('[WS] pressKey failed:', { error: formatError(e) }));
    } else if (msg.action === 'mouse_wheel') {
      const wheelX = typeof msg.x === 'number' ? msg.x : undefined;
      const wheelY = typeof msg.y === 'number' ? msg.y : undefined;
      browserController
        .scroll(Number(msg.deltaX) || 0, Number(msg.deltaY) || 120, wheelX, wheelY)
        .catch((e) => logger.warn('[WS] scroll failed:', { error: formatError(e) }));
    } else if (msg.action === 'go_back') {
      browserController.goBack().catch(() => {});
    } else if (msg.action === 'go_forward') {
      browserController.goForward().catch(() => {});
    } else if (msg.action === 'reload') {
      browserController.reload().catch(() => {});
    }
  }

  public broadcast(event: WSBroadcastEvent): void {
    const payloadStr = JSON.stringify(event);
    for (const client of this.clients) {
      if (client.readyState === WebSocket.OPEN && client.bufferedAmount < MAX_BUFFERED_AMOUNT) {
        client.send(payloadStr);
      }
    }
  }

  public broadcastScreencastFrame(frameBase64: string): void {
    if (this.clients.size === 0) return;
    const msg = JSON.stringify({
      type: 'screencast_frame',
      payload: { frame: frameBase64 },
      timestamp: new Date().toISOString(),
    });
    for (const client of this.clients) {
      if (client.readyState === WebSocket.OPEN && client.bufferedAmount < MAX_BUFFERED_AMOUNT) {
        client.send(msg);
      }
    }
  }

  private sendToClient(ws: WebSocket, event: WSBroadcastEvent): void {
    if (ws.readyState === WebSocket.OPEN && ws.bufferedAmount < MAX_BUFFERED_AMOUNT) {
      ws.send(JSON.stringify(event));
    }
  }

  public close(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.screencastUnsubscribe) {
      this.screencastUnsubscribe();
      this.screencastUnsubscribe = null;
    }
    if (this.wss) {
      this.wss.close();
      this.wss = null;
    }
    this.clients.clear();
    this.clientStates.clear();
  }
}

export const wsServer = new VibeWebSocketServer();
