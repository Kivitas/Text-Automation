import { randomUUID } from 'crypto';
import { AsyncMutex, platformAutomator } from '../browser/automator';
import { db } from '../db';
import { Contact, Message } from '../types';
import { logger } from '../utils/logger';
import { wsServer } from '../websocket/wsServer';
import { rateLimiter } from './rateLimiter';

type DeliveryResult = {
  status: 200 | 403 | 409 | 429 | 502;
  error?: string;
  message?: Message;
};

interface DeliveryOptions {
  id?: string;
  signal?: AbortSignal;
  beforeSend?: () => Promise<boolean>;
}

const deliveryMutex = new AsyncMutex();

export function deliverMessage(
  contact: Contact,
  text: string,
  { id = randomUUID(), signal, beforeSend }: DeliveryOptions = {}
): Promise<DeliveryResult> {
  const isStopped = () => Boolean(signal?.aborted) || rateLimiter.isEmergencyStopped();
  return deliveryMutex.runExclusive(async () => {
    const existing = await db.getMessageById(id);
    if (existing) {
      if (existing.sender !== 'me' || existing.contactId !== contact.id ||
          existing.platform !== contact.platform || existing.text !== text) {
        return { status: 409, error: 'Delivery ID already belongs to another message.' };
      }
      if (existing.status === 'sent') return { status: 200, message: existing };
      if (existing.status === 'failed') {
        return { status: 502, error: 'This delivery attempt failed.', message: existing };
      }
      return {
        status: 409,
        error: 'Delivery could not be confirmed. Check the conversation before sending again.',
        message: existing,
      };
    }

    if (isStopped() || (await db.getSettings()).emergencyStop) return { status: 403, error: 'Message delivery is stopped or cancelled.' };
    if (beforeSend && !(await beforeSend())) {
      return { status: 429, error: 'The automatic send limit has been reached.' };
    }
    if (isStopped()) return { status: 403, error: 'Message delivery is stopped or cancelled.' };

    // Reserve the attempt before interacting with Chromium. If execution is interrupted,
    // a future request with this ID must wait for the user to check the conversation.
    const attempt = await db.addMessage({
      id,
      contactId: contact.id,
      platform: contact.platform,
      sender: 'me',
      text,
      timestamp: new Date().toISOString(),
      status: 'delivery_uncertain',
    });

    let outcome: 'sent' | 'failed' | 'delivery_uncertain' = 'delivery_uncertain';
    try {
      if (isStopped()) {
        outcome = 'failed';
      } else if (process.env.SIMULATE_SEND === 'true') {
        outcome = 'sent';
      } else {
        outcome = await platformAutomator.sendMessage(contact.platform, text, contact, signal);
      }
    } catch (err) {
      logger.error('[Delivery] Browser result could not be confirmed.', { id, error: err });
    }

    let message = attempt;
    try {
      if (outcome !== 'delivery_uncertain') {
        message = (await db.updateMessageStatus(id, outcome)) ?? attempt;
      }
    } catch (err) {
      logger.error('[Delivery] Could not save browser result.', { id, error: err });
    }

    const success = message.status === 'sent';
    wsServer.broadcast({
      type: 'message_sent',
      payload: { message, contactName: contact.name, success },
      timestamp: new Date().toISOString(),
    });
    if (success) return { status: 200, message };
    if (message.status === 'delivery_uncertain') {
      return {
        status: 409,
        error: 'Delivery could not be confirmed. Check the conversation before sending again.',
        message,
      };
    }
    return {
      status: isStopped() ? 403 : 502,
      error: isStopped() ? 'Message delivery is stopped or cancelled.' : 'Failed to deliver message via platform automator.',
      message,
    };
  });
}
