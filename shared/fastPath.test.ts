import test from 'node:test';
import assert from 'node:assert/strict';
import { buildInstantToolReply, matchFastPathCommand } from './fastPath';

const fixedNow = new Date('2026-12-26T14:30:00.000Z');

test('matchFastPathCommand handles time, date, timer, todo, weather, and theme instantly', () => {
  const timeRes = matchFastPathCommand('what time is it?', { weather: null, todos: [], now: fixedNow });
  assert.ok(timeRes?.reply.includes("It's "));

  const dateRes = matchFastPathCommand("Hey JARVIS, what's today's date?", {
    weather: null,
    todos: [],
    now: fixedNow,
  });
  assert.ok(dateRes?.reply.includes('2026'));

  const timerRes = matchFastPathCommand('set a 5 minute timer', { weather: null, todos: [], now: fixedNow });
  assert.equal(timerRes?.actions[0]?.type, 'START_TIMER');
  if (timerRes?.actions[0]?.type === 'START_TIMER') {
    assert.equal(timerRes.actions[0].durationSeconds, 300);
  }

  const todoRes = matchFastPathCommand('add todo buy chamomile tea', {
    weather: null,
    todos: [],
    now: fixedNow,
  });
  assert.equal(todoRes?.actions[0]?.type, 'ADD_TODO');

  const themeRes = matchFastPathCommand('switch to iron man theme', {
    weather: null,
    todos: [],
    now: fixedNow,
  });
  assert.equal(themeRes?.actions[0]?.type, 'SET_THEME');

  assert.equal(matchFastPathCommand('explain quantum entanglement simply', { weather: null, todos: [] }), null);
});

test('buildInstantToolReply skips second LLM round-trip for self-contained tools', () => {
  assert.ok(buildInstantToolReply([{ name: 'play_video', result: { ok: true, query: 'jazz' } }])?.includes('Video playing'));
  assert.equal(buildInstantToolReply([{ name: 'set_timer', result: { ok: true, label: 'Tea', durationSeconds: 300 } }]), 'Tea started (5 min).');
  assert.equal(buildInstantToolReply([{ name: 'recall_memory', result: { ok: true } }]), null);
  assert.equal(buildInstantToolReply([{ name: 'set_timer', result: { ok: false } }]), null);
});
