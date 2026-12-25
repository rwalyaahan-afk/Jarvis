import test from 'node:test';
import assert from 'node:assert/strict';
import {
  POWER_PRESETS,
  computeSatellitePass,
  projectGeoToEquirect,
  rebalancePowerAllocation,
  sanitizeCitationSources,
} from './intel';

const sumAlloc = (a: Record<string, number>) =>
  Object.values(a).reduce((acc, v) => acc + v, 0);

test('all power presets sum cleanly to 100%', () => {
  for (const preset of POWER_PRESETS) {
    assert.equal(sumAlloc(preset.allocation), 100, `preset ${preset.id} must total 100`);
  }
});

test('rebalancePowerAllocation preserves 100% total across edge cases', () => {
  const base = POWER_PRESETS[0].allocation;
  const boosted = rebalancePowerAllocation(base, 'repulsors', 60);
  assert.equal(boosted.repulsors, 60);
  assert.equal(sumAlloc(boosted), 100);

  const maxed = rebalancePowerAllocation(boosted, 'aiCore', 100);
  assert.equal(maxed.aiCore, 100);
  assert.equal(maxed.repulsors, 0);
  assert.equal(sumAlloc(maxed), 100);

  const recovered = rebalancePowerAllocation(maxed, 'aiCore', 20);
  assert.equal(recovered.aiCore, 20);
  assert.equal(sumAlloc(recovered), 100);

  const clamped = rebalancePowerAllocation(base, 'shields', 150);
  assert.equal(clamped.shields, 100);
  assert.equal(sumAlloc(clamped), 100);
});

test('sanitizeCitationSources filters unsafe URLs and deduplicates', () => {
  const cleaned = sanitizeCitationSources([
    { url: 'https://www.reuters.com/tech', title: 'Reuters Tech' },
    { url: 'https://www.reuters.com/tech', title: 'Duplicate' },
    { url: 'javascript:alert(1)', title: 'Evil' },
    { url: 'not-a-url', title: 'Bad' },
    { url: 'http://example.org/news' },
  ]);
  assert.equal(cleaned.length, 2);
  assert.equal(cleaned[0].title, 'Reuters Tech');
  assert.equal(cleaned[1].title, 'example.org');
});

test('orbital projection and pass stay within valid bounds', () => {
  const origin = projectGeoToEquirect(0, 0, 360, 180);
  assert.equal(origin.x, 180);
  assert.equal(origin.y, 90);

  const sat = computeSatellitePass(42);
  assert.ok(sat.lat >= -51.6 && sat.lat <= 51.6);
  assert.ok(sat.lon >= -180 && sat.lon <= 180);
  assert.ok(sat.elevationDeg >= 20 && sat.elevationDeg <= 90);
});
