import { IDataStore } from '../db/storageInterface';
import { calculateRetentionCutoffsIso } from './dataRetention';
import { logger } from './logger';

export interface RetentionPurgeSummary {
  messagesPurged: number;
  suggestionsPurged: number;
  auditLogsPurged: number;
}

let activeRetentionTimer: NodeJS.Timeout | null = null;

/**
 * Runs a single cycle of data retention purges across messages, suggestions,
 * and audit logs using the configured retention window cutoffs.
 */
export async function runRetentionPurge(database: IDataStore): Promise<RetentionPurgeSummary> {
  const cutoffs = calculateRetentionCutoffsIso();
  logger.info('[RetentionWorker] Starting automated data retention purge', { cutoffs });

  const [messagesPurged, suggestionsPurged, auditLogsPurged] = await Promise.all([
    database.purgeOlderThan('messages', cutoffs.messagesCutoffIso),
    database.purgeOlderThan('suggestions', cutoffs.suggestionsCutoffIso),
    database.purgeOlderThan('audit_logs', cutoffs.auditLogsCutoffIso),
  ]);

  logger.info('[RetentionWorker] Data retention purge cycle completed', {
    messagesPurged,
    suggestionsPurged,
    auditLogsPurged,
  });

  return {
    messagesPurged,
    suggestionsPurged,
    auditLogsPurged,
  };
}

/**
 * Starts a recurring background data retention cleanup worker running daily (every 24 hours).
 * The timer is unref'd so it does not prevent the Node.js process from exiting cleanly.
 */
export function startRetentionWorker(database: IDataStore): NodeJS.Timeout {
  stopRetentionWorker();

  // Execute an initial retention pass on startup so daily-restarted containers stay compliant
  runRetentionPurge(database).catch((err) => {
    logger.error('[RetentionWorker] Error during startup retention purge', {
      error: (err as Error).message,
    });
  });

  const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

  const timer = setInterval(() => {
    runRetentionPurge(database).catch((err) => {
      logger.error('[RetentionWorker] Error during automated retention purge', {
        error: (err as Error).message,
      });
    });
  }, TWENTY_FOUR_HOURS_MS);

  if (typeof timer.unref === 'function') {
    timer.unref();
  }

  activeRetentionTimer = timer;
  logger.info('[RetentionWorker] Data retention background worker started (daily interval).');
  return timer;
}

/**
 * Stops the active data retention background worker if running.
 */
export function stopRetentionWorker(): void {
  if (activeRetentionTimer) {
    clearInterval(activeRetentionTimer);
    activeRetentionTimer = null;
    logger.info('[RetentionWorker] Data retention background worker stopped.');
  }
}
