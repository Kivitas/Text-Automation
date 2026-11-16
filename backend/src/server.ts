import http from 'http';
import express, { Request, Response } from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { db } from './db';
import { wsServer } from './websocket/wsServer';
import { orchestrator } from './automation/orchestrator';
import { browserController } from './browser/controller';
import { rateLimiter } from './automation/rateLimiter';
import { automationQueue } from './automation/queue';
import { logger } from './utils/logger';
import { authMiddleware, assertAuthConfig } from './middleware/auth';
import { startRetentionWorker, stopRetentionWorker } from './utils/retentionWorker';
import { globalErrorHandler, formatError } from './middleware/errorHandler';

// Routers
import authRouter from './routes/auth';
import contactsRouter from './routes/contacts';
import messagesRouter from './routes/messages';
import suggestRouter from './routes/suggest';
import rulesRouter from './routes/rules';
import reportsRouter from './routes/reports';
import settingsRouter from './routes/settings';
import browserRouter from './routes/browser';
import personalitiesRouter from './routes/personalities';
import exportRouter from './routes/export';

dotenv.config();

// Fail-closed auth check in production
assertAuthConfig();

const app = express();
if (process.env.NODE_ENV === 'production' || process.env.TRUST_PROXY === 'true') {
  app.set('trust proxy', 1);
}
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3001;
const HOST = process.env.HOST || '127.0.0.1';

// Security headers with Helmet
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  })
);

// General rate limiter: 300 requests per 15 minutes
const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many requests, please try again later.' },
  skip: () => process.env.NODE_ENV === 'test',
});
app.use(generalLimiter);

// Stricter rate limiter for resource-intensive endpoints: 30 requests per minute
const strictLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Rate limit exceeded for this endpoint, please try again later.' },
  skip: () => process.env.NODE_ENV === 'test',
});
app.use('/api/suggest', strictLimiter);
app.use('/api/messages/send', strictLimiter);

// Restrict CORS origins
const defaultAllowedOrigins = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
];

const envAllowed = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean)
  : [];

const allowedOrigins = [...new Set([...defaultAllowedOrigins, ...envAllowed])];

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow non-browser requests (e.g. mobile, curl, server-to-server)
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(origin)) return callback(null, true);
      // Allow Cloudflare Pages deployments strictly for the configured project (or dev/test if unset)
      const cfProject = process.env.CF_PAGES_PROJECT_NAME?.trim();
      if (cfProject) {
        const escaped = cfProject.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const projectRegex = new RegExp(`^https:\\/\\/([a-zA-Z0-9-]+\\.)?${escaped}\\.pages\\.dev$`);
        if (projectRegex.test(origin)) {
          return callback(null, true);
        }
      } else if (process.env.NODE_ENV !== 'production') {
        if (/^https:\/\/[a-zA-Z0-9-]+\.pages\.dev$/.test(origin)) {
          return callback(null, true);
        }
      }
      callback(new Error(`Origin ${origin} not allowed by CORS`));
    },
    credentials: true,
  })
);

// Body parser with 100kb limit
app.use(express.json({ limit: '100kb' }));

// Redacting Request Logger
app.use((req, _res, next) => {
  if (process.env.NODE_ENV !== 'test') {
    const sanitizedUrl = logger.sanitizeUrl(req.originalUrl || req.url);
    logger.info(`[HTTP] ${req.method} ${sanitizedUrl}`, {
      method: req.method,
      url: sanitizedUrl,
      ip: req.ip,
    });
  }
  next();
});

// Health check endpoint (exempt from auth - returns minimal public status only)
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    service: 'Vibe Copilot Backend & ARM Automation Service',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
  });
});

// Authentication Middleware on /api
app.use('/api', authMiddleware);

// Authenticated System Telemetry (moved from public /api/health to prevent info disclosure)
app.get('/api/system/status', async (_req: Request, res: Response) => {
  try {
    const settings = await db.getSettings();
    const browserStatus = browserController.getStatus();
    const queueItems = automationQueue.getItems();
    const isEmergency = rateLimiter.isEmergencyStopped();

    const dbStatus = db.isSupabase ? 'connected (supabase)' : 'connected (local store)';
    const browserState = browserStatus.isRunning ? 'running' : 'stopped';
    const aiConfigured = !!(
      settings.geminiApiKey ||
      settings.openrouterApiKey ||
      settings.anthropicApiKey
    );

    res.json({
      status: 'ok',
      service: 'Vibe Copilot Backend & ARM Automation Service',
      version: '1.0.0',
      database: db.isSupabase ? 'Supabase PostgreSQL' : 'Local JSON Store (fallback)',
      databaseStatus: dbStatus,
      browser: browserState,
      aiProvider: {
        preferred: settings.preferredProvider,
        isConfigured: aiConfigured,
      },
      preferredAI: settings.preferredProvider,
      queue: {
        active: !isEmergency,
        count: queueItems.length,
        emergencyStop: isEmergency,
      },
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
    });
  } catch (err: unknown) {
    const errMsg = formatError(err);
    res.status(503).json({
      status: 'degraded',
      service: 'Vibe Copilot Backend & ARM Automation Service',
      error: errMsg,
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
    });
  }
});

// API Routes
app.use('/api/auth', authRouter);
app.use('/api/contacts', contactsRouter);
app.use('/api/messages', messagesRouter);
app.use('/api/suggest', suggestRouter);
app.use('/api/rules', rulesRouter);
app.use('/api/reports', reportsRouter);
app.use('/api/settings', settingsRouter);
app.use('/api/browser', browserRouter);
app.use('/api/personalities', personalitiesRouter);
app.use('/api/export', exportRouter);

// 404 handler
app.use((_req: Request, res: Response) => {
  res.status(404).json({ success: false, error: 'Endpoint not found' });
});

// Global error handler
app.use(globalErrorHandler);

// Create HTTP Server & Bind WebSocket
const server = http.createServer(app);
wsServer.init(server);

// Initialize automation orchestrator
orchestrator.init();

// Initialize automatic data retention cleaner
startRetentionWorker(db);

// Auto-start browser if configured in environment
if (process.env.AUTO_START_BROWSER === 'true') {
  browserController.launch().catch((err) => {
    logger.warn('[Server] Auto-start browser failed (can be started on demand):', {
      error: formatError(err),
    });
  });
}

// Graceful Shutdown
export const shutdown = async (signal?: string): Promise<void> => {
  if (signal) logger.info(`\n[Server] Received ${signal}. Shutting down cleanly...`);
  try {
    stopRetentionWorker();
    if (typeof automationQueue.drainOrPersist === 'function') {
      automationQueue.drainOrPersist();
    }
    await browserController.close();
    wsServer.close();
    if (server.listening) {
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    }
  } catch (err: unknown) {
    logger.error(`[Server] Error during shutdown: ${formatError(err)}`);
  }
};

process.on('SIGINT', () => shutdown('SIGINT').then(() => process.exit(0)));
process.on('SIGTERM', () => shutdown('SIGTERM').then(() => process.exit(0)));

process.on('unhandledRejection', (reason: unknown) => {
  logger.error(`[Process] Unhandled Rejection: ${formatError(reason)}`);
});

process.on('uncaughtException', (err: Error) => {
  logger.error(`[Process] Uncaught Exception: ${err.message}`, { stack: err.stack });
  const timer = setTimeout(() => {
    logger.error('[Process] Graceful shutdown timed out after uncaughtException, forcing exit.');
    process.exit(1);
  }, 10000);
  timer.unref?.();
  shutdown('uncaughtException')
    .catch((shutdownErr) => {
      logger.error(`[Process] Error during uncaughtException shutdown: ${formatError(shutdownErr)}`);
    })
    .finally(() => {
      clearTimeout(timer);
      process.exit(1);
    });
});

// Start server if not running in test mode
if (process.env.NODE_ENV !== 'test') {
  server.listen(PORT, HOST, () => {
    logger.info('=====================================================');
    logger.info(`  VIBE Backend & ARM64 Copilot Service running on:`);
    logger.info(`  http://${HOST}:${PORT}`);
    logger.info(`  WebSocket Screencast & Status: ws://${HOST}:${PORT}/ws`);
    logger.info(`  Database Mode: ${db.isSupabase ? 'Supabase PostgreSQL' : 'Local JSON Store'}`);
    logger.info('=====================================================');
  });
}

export { app, server };
