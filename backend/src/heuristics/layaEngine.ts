import { CalibratedLayaEngine } from '../../../shared/layaEngine';
import type { Contact, LayaDecisionMatrix, Message } from '../types';
import { isPrivateOrLoopbackHost } from '../middleware/validation';

export class LayaDecisionEngine extends CalibratedLayaEngine {
  public async analyze(
    incomingText: string,
    recentHistory: Message[] = [],
    contact?: Contact,
    layaEndpointUrl?: string
  ): Promise<LayaDecisionMatrix> {
    const configuredUrl = process.env.LAYA_SERVICE_URL?.trim();
    const endpoint = layaEndpointUrl?.trim() || configuredUrl;
    let prediction: unknown;

    if (endpoint) {
      try {
        const url = new URL(endpoint);
        const trustedService = endpoint === configuredUrl;
        const validProtocol = url.protocol === 'http:' || url.protocol === 'https:';
        if (validProtocol && (trustedService || !isPrivateOrLoopbackHost(url.hostname))) {
          url.pathname = `${url.pathname.replace(/\/+$/, '')}/predict`;
          const headers: Record<string, string> = { 'Content-Type': 'application/json' };
          if (trustedService && process.env.VIBE_API_KEY) {
            headers['X-Vibe-Api-Key'] = process.env.VIBE_API_KEY;
          }

          const response = await fetch(url, {
            method: 'POST',
            headers,
            body: JSON.stringify({ incomingText, recentHistory: recentHistory.slice(-30), contact }),
            redirect: 'error',
            signal: AbortSignal.timeout(900),
          });
          if (response.ok) {
            prediction = await response.json();
          }
        }
      } catch {
        // A timed-out or unavailable prediction leaves local calibration in charge.
      }
    }

    return this.evaluate(incomingText, recentHistory, contact, prediction);
  }
}

export const layaEngine = new LayaDecisionEngine();
