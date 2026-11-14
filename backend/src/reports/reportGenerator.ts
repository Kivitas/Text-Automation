import { Contact, ContactReport, Message } from '../types';
import { conversationAnalytics } from './analytics';

export class ReportGenerator {
  /**
   * Generates a ContactReport for daily, weekly, monthly, or yearly periods.
   */
  generateReport(
    contact: Contact,
    messages: Message[],
    period: 'daily' | 'weekly' | 'monthly' | 'yearly' = 'weekly'
  ): Omit<ContactReport, 'id' | 'createdAt'> {
    const now = new Date();
    const periodDays = period === 'daily' ? 1 : period === 'weekly' ? 7 : period === 'monthly' ? 30 : 365;
    const startDate = new Date(now.getTime() - periodDays * 24 * 60 * 60 * 1000).toISOString();
    const endDate = now.toISOString();

    const periodMessages = messages.filter((m) => {
      const t = new Date(m.timestamp).getTime();
      return t >= new Date(startDate).getTime() && t <= now.getTime();
    });

    const metrics = conversationAnalytics.calculateMetrics(periodMessages);

    if (periodMessages.length === 0) {
      return {
        contactId: contact.id,
        period,
        startDate,
        endDate,
        metrics,
        aiNarrative: `No messages were exchanged with ${contact.name} during this ${period} period.`,
        keyMilestones: ['No recorded activity in this period.'],
        coachingTips: ['Send a light, playful opener or callback to restart conversational momentum.'],
      };
    }

    // AI Coaching Tips & Narrative
    const coachingTips: string[] = [];
    const milestones: string[] = [];

    if (metrics.drynessAlertCount > 2) {
      coachingTips.push(
        'Detected dry responses. Use playful challenges or intriguing open loops rather than matching their brevity.'
      );
    } else {
      coachingTips.push('Great conversational momentum! The banter balance is strong and playful.');
    }

    if (metrics.initiatorRatioPercentage < 35) {
      coachingTips.push(
        'You are initiating significantly more often. Give conversations breathing room to allow them to reach out first.'
      );
    } else if (metrics.initiatorRatioPercentage > 60) {
      milestones.push('High reciprocal interest: They initiated the majority of conversation threads.');
    }

    if (metrics.chemistryScore >= 80) {
      milestones.push('High Chemistry Zone: Consistent playful banter and mutual humor detected.');
      coachingTips.push('Consider transitioning from text to an in-person hangout or spontaneous call.');
    } else if (metrics.chemistryScore < 55) {
      coachingTips.push('Chemistry is currently neutral. Inject more unexpected playful teasing to break standard patterns.');
    }

    const narrative = `In this ${period} period with ${contact.name}, you exchanged ${metrics.totalMessagesIn + metrics.totalMessagesOut} messages. Chemistry is rated at ${metrics.chemistryScore}/100 with an average response latency of ${metrics.responseLatencyAvgMinutes} minutes. ${
      metrics.dominantTopics.length > 0
        ? `Primary talking points revolved around ${metrics.dominantTopics.join(', ')}.`
        : ''
    }`;

    return {
      contactId: contact.id,
      period,
      startDate,
      endDate,
      metrics,
      aiNarrative: narrative,
      keyMilestones: milestones.length > 0 ? milestones : ['Consistent communication maintained.'],
      coachingTips,
    };
  }
}

export const reportGenerator = new ReportGenerator();
