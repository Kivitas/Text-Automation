import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layaCases } from '../../../shared/test/layaCases';
import { layaEngine } from '../heuristics/layaEngine';

const learned = {
  intent: { choice: 'making_plans', confidence: 0.88, probabilities: { making_plans: 1 } },
  situation: { choice: 'casual_catchup', confidence: 0.91, probabilities: { casual_catchup: 1 } },
  routing: { engine: 'laya-neural-router', model: 'fixture/checkpoint', latencyMs: 12.5 },
};

for (const fixture of layaCases) {
  test(`Backend calibrated Laya handles ${fixture.name}`, () => {
    const matrix = layaEngine.evaluateCalibratedLocal(fixture.text, fixture.history);
    assert.equal(matrix.intent.choice, fixture.expectedIntent);
    assert.equal(matrix.situation.choice, fixture.expectedSituation);
    assert.equal(matrix.pragmaticSignals?.subtext, fixture.expectedSubtext);
    assert.equal(matrix.structuredPlan?.intent.primary, fixture.expectedIntent);
  });
}

test('Python choices retain their routing and produce a complete decision matrix', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json(learned));
  const matrix = await layaEngine.analyze('Maybe we can find an open spot.', [], undefined, 'https://laya.example.com');
  assert.deepEqual(matrix.routing, learned.routing);
  assert.equal(matrix.intent.choice, learned.intent.choice);
  assert.equal(matrix.situation.choice, learned.situation.choice);
  assert.equal(matrix.structuredPlan?.intent.primary, learned.intent.choice);
  assert.equal(matrix.structuredPlan?.context.situation, learned.situation.choice);
  assert.equal(typeof matrix.emotionalSeriousness.score, 'number');
});

test('Python choices preserve local review for genuine distress', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json(learned));
  const fixture = layaCases.find((item) => item.expectedIntent === 'serious_distress')!;
  const matrix = await layaEngine.analyze(fixture.text, fixture.history, undefined, 'https://laya.example.com');
  assert.equal(matrix.routing.engine, 'laya-contextual-calibrated');
  assert.equal(matrix.intent.choice, 'serious_distress');
  assert.equal(matrix.structuredPlan?.delivery.requires_approval, true);
});

test('Python fallback, invalid choices and request timeout use calibrated routing', async (t) => {
  const endpoint = 'https://laya.example.com';
  const fallbackResponse = { fallback: true };
  const invalidPrediction = { ...learned, situation: { choice: 'invalid' } };
  const timeoutController = new AbortController();
  timeoutController.abort(new DOMException('Prediction timed out', 'TimeoutError'));
  t.mock.method(AbortSignal, 'timeout', () => timeoutController.signal);
  const responses = [Response.json(fallbackResponse), Response.json(invalidPrediction)];
  const request = t.mock.method(globalThis, 'fetch', async (_url: URL, init: RequestInit) => {
    const response = responses.shift();
    if (response) return response;
    init.signal?.throwIfAborted();
    return Response.json({}, { status: 500 });
  });

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const fixture = layaCases[0];
    const matrix = await layaEngine.analyze(fixture.text, fixture.history, undefined, endpoint);
    assert.equal(matrix.routing.engine, 'laya-contextual-calibrated');
    assert.equal(matrix.intent.choice, fixture.expectedIntent);
  }
  assert.equal(request.mock.calls[2].arguments[1].signal, timeoutController.signal);
});
