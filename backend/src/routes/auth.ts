import { Router, Request, Response } from 'express';
import { wsTicketManager, TicketRateLimitError } from '../utils/wsTicket';
import { logger } from '../utils/logger';

const router = Router();

/**
 * POST /api/auth/ws-ticket
 * Issues an ephemeral single-use ticket for WebSocket authentication.
 * Behind authMiddleware, requiring a valid API key header or Cloudflare Access assertion.
 * Returns { ticket: string, expiresInSec: 60 }
 */
router.post('/ws-ticket', (req: Request, res: Response) => {
  try {
    const ip = req.ip || req.socket.remoteAddress || '127.0.0.1';
    const result = wsTicketManager.issueTicket(ip);

    res.status(200).json({
      ticket: result.ticket,
      expiresInSec: result.expiresInSec,
    });
  } catch (err: unknown) {
    if (err instanceof TicketRateLimitError) {
      logger.warn(`[Auth] Rate limit exceeded issuing WS ticket for IP ${req.ip}`);
      res.status(429).json({
        success: false,
        error: 'Too many ticket requests, please try again later.',
      });
      return;
    }

    logger.error('[Auth] Failed to issue WS ticket', { error: String(err) });
    res.status(500).json({
      success: false,
      error: 'Failed to issue ticket',
    });
  }
});

export default router;
