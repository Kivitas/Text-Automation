import { Message, ReportMetrics } from '../types';

export class ConversationAnalytics {
  /**
   * Computes comprehensive behavioral analytics for a series of messages.
   */
  calculateMetrics(messages: Message[]): ReportMetrics {
    if (messages.length === 0) {
      return {
        totalMessagesIn: 0,
        totalMessagesOut: 0,
        responseLatencyAvgMinutes: 0,
        initiatorRatioPercentage: 50,
        drynessAlertCount: 0,
        chemistryScore: 50,
        dominantTopics: [],
      };
    }

    const inMessages = messages.filter((m) => m.sender === 'them');
    const outMessages = messages.filter((m) => m.sender === 'me');

    // 1. Latency calculation
    let totalLatencyMs = 0;
    let latencyCount = 0;

    for (let i = 1; i < messages.length; i++) {
      const prev = messages[i - 1];
      const curr = messages[i];

      if (prev.sender === 'them' && curr.sender === 'me') {
        const diffMs = new Date(curr.timestamp).getTime() - new Date(prev.timestamp).getTime();
        if (diffMs > 0 && diffMs < 1000 * 60 * 60 * 12) {
          // Exclude huge multi-day gaps
          totalLatencyMs += diffMs;
          latencyCount++;
        }
      }
    }

    const responseLatencyAvgMinutes =
      latencyCount > 0 ? Math.round(totalLatencyMs / latencyCount / 60000) : 15;

    // 2. Initiator Ratio
    let theirInitiations = 0;
    let myInitiations = 0;
    const GAP_THRESHOLD_MS = 1000 * 60 * 60 * 5; // 5 hours gap = new session

    for (let i = 0; i < messages.length; i++) {
      if (i === 0) {
        if (messages[i].sender === 'them') theirInitiations++;
        else myInitiations++;
      } else {
        const gap =
          new Date(messages[i].timestamp).getTime() -
          new Date(messages[i - 1].timestamp).getTime();
        if (gap >= GAP_THRESHOLD_MS) {
          if (messages[i].sender === 'them') theirInitiations++;
          else myInitiations++;
        }
      }
    }

    const totalInitiations = theirInitiations + myInitiations;
    const initiatorRatioPercentage =
      totalInitiations > 0 ? Math.round((theirInitiations / totalInitiations) * 100) : 50;

    // 3. Dryness Alerts
    const dryPatterns = [/^(k|kk|ok|okay|cool|nice|lol|lmao|hmm|hmmm)$/i, /^\s*$/];
    let drynessAlertCount = 0;

    for (const msg of inMessages) {
      const isShort = msg.text.trim().split(/\s+/).length <= 2;
      const matchesDry = dryPatterns.some((p) => p.test(msg.text.trim()));
      if (isShort && matchesDry) {
        drynessAlertCount++;
      }
    }

    // 4. Chemistry Score (0 - 100)
    // Formula components:
    // - Balance ratio between in/out (ideal is ~1:1)
    // - Low dryness count
    // - Moderate latency (10-35 mins is healthy, not desperate, not detached)
    // - Enthusiastic punctuation (!, ?, emojis, haha)
    let balanceFactor = 30;
    const totalCount = inMessages.length + outMessages.length;
    if (totalCount > 4) {
      const ratio = inMessages.length / (outMessages.length || 1);
      if (ratio >= 0.7 && ratio <= 1.4) balanceFactor = 30;
      else if (ratio >= 0.4 && ratio <= 2.2) balanceFactor = 20;
      else balanceFactor = 10;
    }

    let drynessFactor = 30;
    const dryRatio = inMessages.length > 0 ? drynessAlertCount / inMessages.length : 0;
    if (dryRatio < 0.1) drynessFactor = 30;
    else if (dryRatio < 0.25) drynessFactor = 20;
    else drynessFactor = 10;

    let enthusiasmFactor = 20;
    const enthusiasticCount = inMessages.filter((m) =>
      /[!😂✨☕😏💀🥰❤️🔥\?]|haha|lmao/i.test(m.text)
    ).length;
    const enthusRatio = inMessages.length > 0 ? enthusiasticCount / inMessages.length : 0.5;
    enthusiasmFactor = Math.round(enthusRatio * 30);

    let latencyFactor = 10;
    if (responseLatencyAvgMinutes >= 2 && responseLatencyAvgMinutes <= 45) {
      latencyFactor = 10;
    } else {
      latencyFactor = 5;
    }

    const chemistryScore = Math.min(100, Math.max(10, balanceFactor + drynessFactor + enthusiasmFactor + latencyFactor));

    // 5. Dominant Topics
    const topicKeywords: { [key: string]: RegExp } = {
      Coffee: /coffee|matcha|latte|cafe|espresso/i,
      Food: /food|dinner|sushi|tacos|pizza|burger|cook/i,
      Music: /music|song|album|concert|spotify/i,
      Movies: /movie|show|netflix|film|cinema/i,
      Weekend: /weekend|friday|saturday|sunday|drinks|hangout/i,
      Pets: /dog|cat|puppy|mango|pet/i,
      Travel: /flight|trip|travel|vacation|beach/i,
      Fitness: /gym|workout|run|pilates|yoga/i,
    };

    const dominantTopics: string[] = [];
    const allText = messages.map((m) => m.text).join(' ');
    for (const [topic, regex] of Object.entries(topicKeywords)) {
      if (regex.test(allText)) {
        dominantTopics.push(topic);
      }
    }

    return {
      totalMessagesIn: inMessages.length,
      totalMessagesOut: outMessages.length,
      responseLatencyAvgMinutes,
      initiatorRatioPercentage,
      drynessAlertCount,
      chemistryScore,
      dominantTopics: dominantTopics.length > 0 ? dominantTopics.slice(0, 4) : ['Casual banter', 'Life updates'],
    };
  }
}

export const conversationAnalytics = new ConversationAnalytics();
