import test from 'node:test';
import assert from 'node:assert/strict';
import {
  QUICK_ACTION_CATALOG,
  createCustomPromptAction,
  getDefaultQuickActions,
  moveQuickAction,
  sanitizeQuickActions,
  togglePinnedQuickAction,
} from './quickActions';

test('default quick actions resolve cleanly and contain 4 items', () => {
  const defaults = getDefaultQuickActions();
  assert.equal(defaults.length, 4);
  assert.equal(defaults[0].label, 'Morning Brief');
});

test('togglePinnedQuickAction adds, removes, and protects last remaining item', () => {
  const initial = getDefaultQuickActions();
  const workshop = QUICK_ACTION_CATALOG.find((a) => a.id === 'ws-workshop')!;
  const added = togglePinnedQuickAction(initial, workshop);
  assert.equal(added.length, 5);
  assert.ok(added.some((a) => a.id === 'ws-workshop'));

  const removed = togglePinnedQuickAction(added, workshop);
  assert.equal(removed.length, 4);
  assert.ok(!removed.some((a) => a.id === 'ws-workshop'));

  const single = [initial[0]];
  const protectedSingle = togglePinnedQuickAction(single, initial[0]);
  assert.equal(protectedSingle.length, 1);
});

test('moveQuickAction reorders items within bounds', () => {
  const initial = getDefaultQuickActions();
  const moved = moveQuickAction(initial, initial[0].id, 1);
  assert.equal(moved[1].id, initial[0].id);
  const unchanged = moveQuickAction(initial, initial[0].id, -1);
  assert.equal(unchanged[0].id, initial[0].id);
});

test('createCustomPromptAction and sanitizeQuickActions validate inputs cleanly', () => {
  assert.equal(createCustomPromptAction('', 'hello'), null);
  assert.equal(createCustomPromptAction('Test', ''), null);

  const custom = createCustomPromptAction('Check Fuel', 'Report battery and system status', 'amber');
  assert.ok(custom);
  assert.equal(custom.label, 'Check Fuel');
  assert.equal(custom.accent, 'amber');
  assert.equal(custom.isCustom, true);

  const sanitized = sanitizeQuickActions([
    custom,
    custom, // duplicate ID ignored
    { id: 'bad', label: '', kind: 'prompt', target: 'x' },
    { id: 'bad2', label: 'Bad', kind: 'unknown', target: 'x' },
  ]);
  assert.equal(sanitized.length, 1);
  assert.equal(sanitized[0].id, custom.id);
});
