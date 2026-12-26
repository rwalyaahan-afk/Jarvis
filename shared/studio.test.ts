import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cosineSimilarity,
  extractGroundedPlaces,
  float32ToPcm16Base64,
  normalizeDecisionResponse,
  pcm16Base64ToFloat32,
  rankBySimilarity,
  sanitizeChatModel,
} from './studio.ts';

test('sanitizeChatModel allows only free-tier configured models', () => {
  assert.equal(sanitizeChatModel('gemini-helium'), 'gemini-helium');
  assert.equal(sanitizeChatModel('gemini-3.5-flash-lite'), 'gemini-3.5-flash-lite');
  assert.equal(sanitizeChatModel('gemini-4-carbon'), 'gemini-3.5-flash-lite');
  assert.equal(sanitizeChatModel(undefined), 'gemini-3.5-flash-lite');
});

test('cosineSimilarity handles identical, orthogonal, opposite, and empty vectors', () => {
  assert.ok(Math.abs(cosineSimilarity([1, 2, 3], [1, 2, 3]) - 1) < 1e-9);
  assert.ok(Math.abs(cosineSimilarity([1, 0], [0, 1])) < 1e-9);
  assert.ok(Math.abs(cosineSimilarity([1, 0], [-1, 0]) + 1) < 1e-9);
  assert.equal(cosineSimilarity([], []), 0);
  assert.equal(cosineSimilarity([1, 2], [1]), 0);
});

test('rankBySimilarity orders results descending and respects limit', () => {
  const ranked = rankBySimilarity(
    [1, 0],
    [
      { item: { id: 'a', kind: 'memory', title: 'A', text: 'a' }, vector: [0, 1] },
      { item: { id: 'b', kind: 'todo', title: 'B', text: 'b' }, vector: [0.95, 0.05] },
      { item: { id: 'c', kind: 'chat', title: 'C', text: 'c' }, vector: [0.5, 0.5] },
    ],
    2
  );
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].id, 'b');
  assert.equal(ranked[1].id, 'c');
});

test('normalizeDecisionResponse formats noul, choice, and score payloads', () => {
  const noul = normalizeDecisionResponse('noul', 'Urgent?', { probability: 0.88 });
  assert.equal(noul.label, 'YES');
  assert.equal(noul.confidenceLabel, 'Very high');

  const choice = normalizeDecisionResponse(
    'choice',
    'Route?',
    { probabilities: [0.2, 0.6, 0.2] },
    ['Billing', 'Engineering', 'Support']
  );
  assert.equal(choice.label, 'Engineering');
  assert.equal(choice.options?.[0].label, 'Engineering');

  const score = normalizeDecisionResponse(
    'score',
    'Quality?',
    { probabilities: [0.05, 0.1, 0.15, 0.3, 0.4] },
    undefined,
    4
  );
  assert.equal(score.maxScore, 4);
  assert.ok((score.expectedScore ?? 0) > 2.5);
});

test('extractGroundedPlaces deduplicates google_maps_result and place_citation entries', () => {
  const places = extractGroundedPlaces({
    steps: [
      {
        type: 'google_maps_result',
        results: [
          { title: 'Coffee Lab', url: 'https://maps.google.com/?cid=1', place_id: 'p1', snippet: 'Great espresso' },
          { title: 'Bad Link', url: 'javascript:alert(1)' },
        ],
      },
      {
        type: 'model_output',
        content: [
          {
            type: 'text',
            annotations: [
              { type: 'place_citation', name: 'Coffee Lab', url: 'https://maps.google.com/?cid=1', place_id: 'p1' },
              { type: 'place_citation', name: 'Tech Cafe', url: 'https://maps.google.com/?cid=2', place_id: 'p2' },
            ],
          },
        ],
      },
    ],
  });
  assert.equal(places.length, 2);
  assert.equal(places[0].title, 'Coffee Lab');
  assert.equal(places[1].title, 'Tech Cafe');
});

test('PCM16 base64 round-trip stays within quantization tolerance', () => {
  const samples = new Float32Array([0, 0.5, -0.5, 0.99, -0.99]);
  const b64 = float32ToPcm16Base64(samples);
  const decoded = pcm16Base64ToFloat32(b64);
  assert.equal(decoded.length, samples.length);
  for (let i = 0; i < samples.length; i += 1) {
    assert.ok(Math.abs(decoded[i] - samples[i]) < 0.001);
  }
});
