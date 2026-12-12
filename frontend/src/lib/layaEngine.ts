import { CalibratedLayaEngine, isLayaDecisionMatrix } from '../../../shared/layaEngine';
import type { Contact, LayaDecisionMatrix, Message } from '../types';
import { getVpsEndpoint, getAuthHeaders } from './supabase';

export class LayaDecisionEngine extends CalibratedLayaEngine {
  public async analyze(
    incomingText: string,
    recentHistory: Message[] = [],
    contact?: Contact
  ): Promise<LayaDecisionMatrix> {
    try {
      const response = await fetch(`${getVpsEndpoint()}/api/suggest/analyze-laya`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ text: incomingText, history: recentHistory.slice(-30), contact }),
        redirect: 'error',
        signal: AbortSignal.timeout(2000),
      });
      if (response.ok) {
        const body = await response.json();
        const matrix: unknown = body?.data ?? body;
        if (isLayaDecisionMatrix(matrix)) {
          return matrix;
        }
      }
    } catch {
      // A timed-out or unavailable backend leaves local calibration in charge.
    }

    return this.evaluateCalibratedLocal(incomingText, recentHistory, contact);
  }
}

export const layaEngine = new LayaDecisionEngine();

export function analyzeLayaDecisionMatrix(
  text: string,
  history: Message[] = [],
  contact?: Contact
): Promise<LayaDecisionMatrix> {
  return layaEngine.analyze(text, history, contact);
}
