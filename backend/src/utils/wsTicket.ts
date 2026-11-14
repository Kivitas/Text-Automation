import crypto from 'crypto';

export interface WsTicketData {
  createdAt: number;
  expiresAt: number;
  ip?: string;
}

export interface WsTicketManagerOptions {
  clock?: () => number;
  maxTickets?: number;
  ttlSec?: number;
  ipRateLimitMax?: number;
  ipRateLimitWindowMs?: number;
}

export class TicketRateLimitError extends Error {
  constructor(message = 'Rate limit exceeded for issuing WebSocket tickets') {
    super(message);
    this.name = 'TicketRateLimitError';
  }
}

/**
 * WsTicketManager
 * Manages ephemeral, single-use, bounded-size WebSocket authentication tickets.
 */
export class WsTicketManager {
  private tickets: Map<string, WsTicketData> = new Map();
  private ipLimits: Map<string, { count: number; resetAt: number }> = new Map();
  private clock: () => number;
  private maxTickets: number;
  private ttlSec: number;
  private ipRateLimitMax: number;
  private ipRateLimitWindowMs: number;

  constructor(options: WsTicketManagerOptions = {}) {
    this.clock = options.clock || (() => Date.now());
    this.maxTickets = options.maxTickets ?? 1000;
    this.ttlSec = options.ttlSec ?? 60;
    this.ipRateLimitMax = options.ipRateLimitMax ?? 30; // 30 tickets per window
    this.ipRateLimitWindowMs = options.ipRateLimitWindowMs ?? 60_000; // 1 minute
  }

  /**
   * Override or inject the clock function for testing time-based behaviors.
   */
  public setClock(clock: () => number): void {
    this.clock = clock;
  }

  /**
   * Issues a new single-use ephemeral ticket.
   * Enforces per-IP rate limit and bounded map capacity.
   */
  public issueTicket(ip?: string): { ticket: string; expiresInSec: number } {
    const now = this.clock();

    // 1. Enforce per-IP rate limit
    if (ip) {
      this.enforceIpRateLimit(ip, now);
    }

    // 2. Purge expired tickets to reclaim space
    this.purgeExpired(now);

    // 3. Enforce bounded map size: evict oldest entry if at capacity
    while (this.tickets.size >= this.maxTickets) {
      const oldestTicket = this.tickets.keys().next().value;
      if (!oldestTicket) break;
      this.tickets.delete(oldestTicket);
    }

    // 4. Generate cryptographically strong 32-byte base64url ticket
    const ticket = crypto.randomBytes(32).toString('base64url');
    const expiresAt = now + this.ttlSec * 1000;

    this.tickets.set(ticket, {
      createdAt: now,
      expiresAt,
      ip,
    });

    return {
      ticket,
      expiresInSec: this.ttlSec,
    };
  }

  /**
   * Consumes a ticket.
   * Single-use: Deletes the ticket immediately upon lookup.
   * Verifies optional connectingIp against the issuing IP (normalizing IPv4-mapped IPv6).
   * Returns true if valid, IP-matched, and not expired, false otherwise.
   */
  public consumeTicket(ticket: string, connectingIp?: string): boolean {
    if (!ticket || typeof ticket !== 'string') {
      return false;
    }

    const trimmed = ticket.trim();
    const data = this.tickets.get(trimmed);
    if (!data) {
      return false;
    }

    // Single use: always delete from storage on verification attempt
    this.tickets.delete(trimmed);

    const now = this.clock();
    if (now > data.expiresAt) {
      return false;
    }

    if (data.ip && connectingIp) {
      const normalizeIp = (ip: string) => ip.replace(/^::ffff:/, '').trim();
      if (normalizeIp(data.ip) !== normalizeIp(connectingIp)) {
        return false;
      }
    }

    return true;
  }

  /**
   * Purges all expired tickets from storage.
   */
  public purgeExpired(currentTime?: number): number {
    const now = currentTime ?? this.clock();
    let purged = 0;
    for (const [key, data] of this.tickets.entries()) {
      if (now > data.expiresAt) {
        this.tickets.delete(key);
        purged++;
      }
    }
    return purged;
  }

  /**
   * Checks and increments per-IP rate limit.
   * Throws TicketRateLimitError if limit is exceeded.
   */
  private enforceIpRateLimit(ip: string, now: number): void {
    // Periodic cleanup of stale IP trackers if tracker grows large
    if (this.ipLimits.size > 2000) {
      for (const [k, v] of this.ipLimits.entries()) {
        if (now >= v.resetAt) {
          this.ipLimits.delete(k);
        }
      }
    }

    const record = this.ipLimits.get(ip);
    if (!record || now >= record.resetAt) {
      this.ipLimits.set(ip, {
        count: 1,
        resetAt: now + this.ipRateLimitWindowMs,
      });
      return;
    }

    if (record.count >= this.ipRateLimitMax) {
      throw new TicketRateLimitError(
        `Rate limit of ${this.ipRateLimitMax} tickets per ${Math.round(this.ipRateLimitWindowMs / 1000)}s exceeded for this IP`
      );
    }

    record.count++;
  }

  /**
   * Clears all tickets and rate limit state (useful in test teardown).
   */
  public clear(): void {
    this.tickets.clear();
    this.ipLimits.clear();
  }

  /**
   * Returns current count of stored tickets.
   */
  public get size(): number {
    return this.tickets.size;
  }

  /**
   * Returns max capacity of tickets.
   */
  public get capacity(): number {
    return this.maxTickets;
  }

  /**
   * Checks if ticket exists without consuming it (inspection/testing helper).
   */
  public hasTicket(ticket: string): boolean {
    return this.tickets.has(ticket);
  }
}

// Global singleton instance for application use
export const wsTicketManager = new WsTicketManager();
