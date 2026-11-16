import { AISettings } from '../types';
import { logger } from '../utils/logger';

export class RateLimiter {
  private emergencyStop = false;

  public setEmergencyStop(active: boolean): void {
    this.emergencyStop = active;
    logger.info(`[RateLimiter] Emergency stop state changed: ${active ? 'STOPPED' : 'RESUMED'}`);
  }

  public isEmergencyStopped(): boolean {
    return this.emergencyStop;
  }

  /**
   * Calculates a human-like delay with random micro-jitter (in seconds).
   * Uses contact custom timer or global min/max bounds.
   */
  calculateDelay(
    contactTimerSec: number,
    settings: AISettings
  ): number {
    const min = settings.minDelaySeconds || 120; // 2 mins
    const max = settings.maxDelaySeconds || 420; // 7 mins

    let base = contactTimerSec > 0 ? contactTimerSec : (min + max) / 2;
    // Keep base within bounds
    base = Math.max(min, Math.min(max, base));

    // Jitter: +/- 25% random variance
    const jitter = (Math.random() - 0.5) * 0.5 * base;
    const finalSeconds = Math.round(base + jitter);

    return Math.max(30, finalSeconds);
  }

  /**
   * Extracts current minutes into the day (0-1439) for a given date in an IANA timezone.
   */
  private getMinutesInTimezone(date: Date, timezone: string): number {
    try {
      const formatter = new Intl.DateTimeFormat('en-US', {
        timeZone: timezone,
        hour: 'numeric',
        minute: 'numeric',
        hour12: false,
      });
      const parts = formatter.formatToParts(date);
      const hourPart = parts.find((p) => p.type === 'hour')?.value ?? '0';
      const minutePart = parts.find((p) => p.type === 'minute')?.value ?? '0';
      let h = parseInt(hourPart, 10);
      if (h === 24) h = 0;
      const m = parseInt(minutePart, 10);
      return h * 60 + m;
    } catch {
      return date.getHours() * 60 + date.getMinutes();
    }
  }

  /**
   * Checks whether the current time falls inside quiet hours (e.g. 23:30 to 08:30).
   * Supports both (quietStart, quietEnd, now) and (quietStart, quietEnd, timezone, now).
   */
  isInQuietHours(
    quietStart: string = '23:30',
    quietEnd: string = '08:30',
    timezoneOrDate?: string | Date,
    optionalNow?: Date
  ): boolean {
    let timezone = 'Asia/Kolkata';
    let now = new Date();

    if (typeof timezoneOrDate === 'string') {
      timezone = timezoneOrDate;
      if (optionalNow instanceof Date) {
        now = optionalNow;
      }
    } else if (timezoneOrDate instanceof Date) {
      now = timezoneOrDate;
    }

    try {
      const [startH, startM] = quietStart.split(':').map(Number);
      const [endH, endM] = quietEnd.split(':').map(Number);

      const currentMinutes = this.getMinutesInTimezone(now, timezone);
      const startMinutes = startH * 60 + startM;
      const endMinutes = endH * 60 + endM;

      if (startMinutes > endMinutes) {
        // Over midnight (e.g. 23:30 to 08:30)
        return currentMinutes >= startMinutes || currentMinutes < endMinutes;
      } else if (startMinutes < endMinutes) {
        // Same day window (e.g. 01:00 to 06:00)
        return currentMinutes >= startMinutes && currentMinutes < endMinutes;
      } else {
        return false;
      }
    } catch {
      return false;
    }
  }

  /**
   * Alias for isInQuietHours with identical signature.
   */
  isQuietHours(
    quietStart: string = '23:30',
    quietEnd: string = '08:30',
    timezoneOrDate?: string | Date,
    optionalNow?: Date
  ): boolean {
    return this.isInQuietHours(quietStart, quietEnd, timezoneOrDate, optionalNow);
  }

  /**
   * Enforces daily send caps per contact and per platform to comply with rate limits.
   */
  checkSendCap(
    contactId: string,
    platform: string,
    currentContactCount: number,
    currentPlatformCount: number,
    maxPerContact = 25,
    maxPerPlatform = 100
  ): { allowed: boolean; reason?: string } {
    if (currentContactCount >= maxPerContact) {
      return {
        allowed: false,
        reason: `Daily send cap of ${maxPerContact} reached for contact ${contactId}`,
      };
    }
    if (currentPlatformCount >= maxPerPlatform) {
      return {
        allowed: false,
        reason: `Daily send cap of ${maxPerPlatform} reached for platform ${platform}`,
      };
    }
    return { allowed: true };
  }

  /**
   * Converts a given local (year, month, day, hour, minute, second) in an IANA timezone to UTC epoch ms.
   */
  private zonedTimeToUtcMs(
    year: number,
    month: number,
    day: number,
    hour: number,
    minute: number,
    second: number,
    timezone: string
  ): number {
    try {
      const guess = Date.UTC(year, month - 1, day, hour, minute, second);
      const formatter = new Intl.DateTimeFormat('en-US', {
        timeZone: timezone,
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        second: 'numeric',
        hour12: false,
      });

      const getZonedUtc = (d: Date): number => {
        const parts = formatter.formatToParts(d);
        const getVal = (type: string) => parseInt(parts.find((p) => p.type === type)?.value ?? '0', 10);
        let h = getVal('hour');
        if (h === 24) h = 0;
        return Date.UTC(getVal('year'), getVal('month') - 1, getVal('day'), h, getVal('minute'), getVal('second'));
      };

      const diff = getZonedUtc(new Date(guess)) - guess;
      return guess - diff;
    } catch {
      return Date.UTC(year, month - 1, day, hour, minute, second);
    }
  }

  /**
   * Calculates the earliest epoch timestamp when a message can safely be sent,
   * taking quiet hours and jitter into account.
   * Accurately computes quiet-hours end in settings.timezone (not server local time,
   * removing the getHours()>=12 heuristic) across midnight and timezones.
   */
  getNextSafeSendTimestamp(delaySeconds: number, settings: AISettings): number {
    const now = new Date();
    let scheduledTime = now.getTime() + delaySeconds * 1000;
    const tz = settings.timezone || 'Asia/Kolkata';
    const quietStart = settings.quietHoursStart || '23:30';
    const quietEnd = settings.quietHoursEnd || '08:30';

    const candidateDate = new Date(scheduledTime);

    if (this.isInQuietHours(quietStart, quietEnd, tz, candidateDate)) {
      const [startH, startM] = quietStart.split(':').map(Number);
      const [endH, endM] = quietEnd.split(':').map(Number);
      const startMinutes = startH * 60 + startM;
      const endMinutes = endH * 60 + endM;

      let localYear = candidateDate.getUTCFullYear();
      let localMonth = candidateDate.getUTCMonth() + 1;
      let localDay = candidateDate.getUTCDate();
      let localHour = candidateDate.getUTCHours();
      let localMinute = candidateDate.getUTCMinutes();

      try {
        const formatter = new Intl.DateTimeFormat('en-US', {
          timeZone: tz,
          year: 'numeric',
          month: 'numeric',
          day: 'numeric',
          hour: 'numeric',
          minute: 'numeric',
          second: 'numeric',
          hour12: false,
        });
        const parts = formatter.formatToParts(candidateDate);
        const getVal = (type: string) => parseInt(parts.find((p) => p.type === type)?.value ?? '0', 10);
        localYear = getVal('year');
        localMonth = getVal('month');
        localDay = getVal('day');
        let h = getVal('hour');
        if (h === 24) h = 0;
        localHour = h;
        localMinute = getVal('minute');
      } catch {
        // Fallback already assigned from UTC
      }

      const currentMinutes = localHour * 60 + localMinute;

      let targetYear = localYear;
      let targetMonth = localMonth;
      let targetDay = localDay;

      if (startMinutes > endMinutes) {
        // Midnight-crossing quiet hours window (e.g. 23:30 to 08:30)
        // If candidate time in tz is before midnight (>= startMinutes), quiet hours ends tomorrow morning in tz.
        // Use Date.UTC to normalize month-end / year-end rollovers cleanly.
        if (currentMinutes >= startMinutes) {
          const rolled = new Date(Date.UTC(localYear, localMonth - 1, localDay + 1));
          targetYear = rolled.getUTCFullYear();
          targetMonth = rolled.getUTCMonth() + 1;
          targetDay = rolled.getUTCDate();
        }
      }

      const quietEndEpoch = this.zonedTimeToUtcMs(targetYear, targetMonth, targetDay, endH, endM, 0, tz);
      const morningJitterMs = Math.floor(Math.random() * 20 * 60 * 1000) + 300000; // 5 to 25 mins
      scheduledTime = quietEndEpoch + morningJitterMs;
    }

    return scheduledTime;
  }

  /**
   * Generates a realistic human keystroke typing delay for Playwright.
   * Typical humans type 40-70 words per minute (approx 4-6 chars per second with variance).
   */
  getRandomTypingDelayMs(): number {
    // 50ms - 150ms per keystroke
    return Math.floor(Math.random() * 100) + 50;
  }
}

export const rateLimiter = new RateLimiter();
