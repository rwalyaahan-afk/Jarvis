import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_WORKSHOP_PROJECTS,
  buildOrderSpec,
  computePartMetrics,
  generateGCodeLine,
  matchWorkshopProject,
} from './workshop';

test('computePartMetrics scales weight, cost, and raises PLA thermal warnings on boots', () => {
  const boot = DEFAULT_WORKSHOP_PROJECTS[0].spec;
  const paddle = DEFAULT_WORKSHOP_PROJECTS[1].spec;
  const tiMetrics = computePartMetrics(boot, 1, 3.4, 'titanium');
  const plaMetrics = computePartMetrics(boot, 1, 1.0, 'pla');
  const paddleMetrics = computePartMetrics(paddle, 1, 2.2, 'carbon_fiber');

  assert.ok(tiMetrics.weightGrams > plaMetrics.weightGrams);
  assert.ok(tiMetrics.estimatedFabricationCostUsd > plaMetrics.estimatedFabricationCostUsd);
  assert.equal(paddleMetrics.safetyRating, 'Nominal');
  assert.equal(tiMetrics.safetyRating, 'Caution');
  assert.equal(plaMetrics.safetyRating, 'Critical');
  assert.ok(plaMetrics.structuralWarnings.length >= 2);
});

test('matchWorkshopProject recalls saved schematics by partial natural phrases', () => {
  const foundBoots = matchWorkshopProject(
    'pull up everything on Iron Man boots',
    DEFAULT_WORKSHOP_PROJECTS
  );
  const foundPaddle = matchWorkshopProject('pickleball paddle', DEFAULT_WORKSHOP_PROJECTS);
  const foundDume = matchWorkshopProject('fire bot', DEFAULT_WORKSHOP_PROJECTS);
  const missing = matchWorkshopProject('submarine periscope', DEFAULT_WORKSHOP_PROJECTS);

  assert.equal(foundBoots?.id, 'iron_man_magnetic_boots');
  assert.equal(foundPaddle?.id, 'pickleball_paddle_v2');
  assert.equal(foundDume?.id, 'dume_fire_bot');
  assert.equal(missing, null);
});

test('buildOrderSpec and generateGCodeLine produce valid deterministic outputs', () => {
  const paddle = DEFAULT_WORKSHOP_PROJECTS[1].spec;
  const metrics = computePartMetrics(paddle);
  const order = buildOrderSpec(paddle, metrics, 5, '±0.05 mm');
  const gcode = generateGCodeLine(42, paddle);

  assert.equal(order.status, 'draft');
  assert.equal(order.quantity, 5);
  assert.ok(order.estimatedPriceUsd > 0);
  assert.ok(gcode.startsWith('G1 X'));
});
