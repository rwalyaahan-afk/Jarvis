import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_APPS,
  DEFAULT_PANEL_STATES,
  DEFAULT_ROUTINES,
  applyPanelAction,
  computeWaveformSimilarity,
  deleteMemoryByKey,
  describeWeatherCode,
  executeToolCall,
  extractWakeWordCommand,
  matchApp,
  matchRoutine,
  recallMemory,
  resolvePanelId,
  resolvePersona,
  resolveTheme,
  sanitizeExternalUrl,
  searchMemories,
  upsertMemory,
} from './jarvisCore';

const baseStats = {
  platform: 'Linux',
  userAgent: 'TestAgent',
  cpuCores: 8,
  deviceMemoryGb: 16,
  batteryLevel: 88,
  batteryCharging: true,
  batterySupported: true,
  networkOnline: true,
  connectionType: '4g',
  downlinkMbps: 100,
  screenResolution: '1440x900',
  viewportSize: '1440x900',
  timezone: 'America/Los_Angeles',
  language: 'en-US',
};

test('sanitizeExternalUrl accepts safe http/https URLs and blocks unsafe schemes', () => {
  assert.equal(sanitizeExternalUrl('https://github.com'), 'https://github.com/');
  assert.equal(sanitizeExternalUrl('linear.app'), 'https://linear.app/');
  assert.equal(sanitizeExternalUrl('http://example.org/path'), 'http://example.org/path');
  assert.equal(sanitizeExternalUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeExternalUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(sanitizeExternalUrl('not-a-domain'), null);
});

test('matchApp matches exact names, aliases, and suggests close misspellings', () => {
  const exact = matchApp('YouTube', DEFAULT_APPS);
  assert.equal(exact.matched, true);
  assert.equal(exact.app?.id, 'youtube');

  const alias = matchApp('music', DEFAULT_APPS);
  assert.equal(alias.matched, true);
  assert.equal(alias.app?.id, 'spotify');

  const typo = matchApp('spotfy', DEFAULT_APPS);
  assert.equal(typo.matched, false);
  assert.equal(typo.suggestions[0]?.app.id, 'spotify');

  const unknown = matchApp('zzzzqqqqxxxx', DEFAULT_APPS);
  assert.equal(unknown.matched, false);
  assert.equal(unknown.suggestions.length, 0);
});

test('memory CRUD helpers upsert, recall, search, and delete cleanly', () => {
  const step1 = upsertMemory([], 'Favorite Game', 'GTA V', '2026-12-19T10:00:00.000Z');
  assert.equal(step1.replaced, false);
  assert.equal(step1.item.key, 'favorite_game');

  const step2 = upsertMemory(step1.memories, 'favorite game', 'Cyberpunk 2077', '2026-12-19T10:05:00.000Z');
  assert.equal(step2.replaced, true);
  assert.equal(step2.item.value, 'Cyberpunk 2077');

  assert.equal(recallMemory(step2.memories, 'fav game')?.key, 'favorite_game');
  assert.equal(searchMemories(step2.memories, 'cyber').length, 1);

  const deleted = deleteMemoryByKey(step2.memories, 'favorite_game');
  assert.equal(deleted.removed?.key, 'favorite_game');
  assert.equal(deleted.memories.length, 0);
});

test('wake word extraction parses Hey JARVIS phrases', () => {
  assert.equal(extractWakeWordCommand('Hey JARVIS, what time is it?'), 'what time is it?');
  assert.equal(extractWakeWordCommand('jarvis'), '');
  assert.equal(extractWakeWordCommand('just talking normally'), null);
});

test('themes, routines, panels, and timer/todo tool calls execute cleanly', () => {
  assert.equal(resolveTheme('switch to iron man red and gold'), 'ironman');
  assert.equal(resolveTheme('stealth dark please'), 'stealth');
  assert.equal(resolveTheme('default cyan'), 'cyan');
  assert.equal(matchRoutine('gaming mode', DEFAULT_ROUTINES)?.id, 'gaming_mode');
  assert.equal(resolvePanelId('to-do notes'), 'todos');
  assert.equal(resolvePanelId('pomodoro timer'), 'timers');

  const ctx: {
    memories: import('./types').MemoryItem[];
    apps: typeof DEFAULT_APPS;
    todos: import('./types').TodoItem[];
    routines: typeof DEFAULT_ROUTINES;
    theme: 'cyan' | 'ultron';
    persona: 'jarvis' | 'ultron';
    systemStats: typeof baseStats;
    weather: null;
    panelStates: typeof DEFAULT_PANEL_STATES;
    currentTimeIso: string;
  } = {
    memories: [],
    apps: DEFAULT_APPS,
    todos: [],
    routines: DEFAULT_ROUTINES,
    theme: 'cyan',
    persona: 'jarvis',
    systemStats: baseStats,
    weather: null,
    panelStates: { ...DEFAULT_PANEL_STATES },
    currentTimeIso: '2026-12-19T18:30:00.000Z',
  };

  assert.equal(resolvePersona('switch to ultron mode'), 'ultron');
  assert.equal(resolvePersona('roast me'), 'roast');
  assert.equal(resolvePersona('study buddy'), 'study_buddy');

  const ultronRes = executeToolCall('set_persona', { persona: 'ultron' }, ctx);
  assert.equal(ultronRes.result.ok, true);
  assert.ok(ultronRes.actions.some((a) => a.type === 'SET_PERSONA' && a.persona === 'ultron'));
  assert.ok(ultronRes.actions.some((a) => a.type === 'SET_THEME' && a.theme === 'ultron'));

  const partyRes = executeToolCall('house_party_protocol', {}, ctx);
  assert.equal(partyRes.result.ok, true);
  assert.ok(partyRes.actions.some((a) => a.type === 'HOUSE_PARTY_PROTOCOL'));

  const routineRes = executeToolCall('activate_routine', { name: 'Study Mode' }, ctx);
  assert.equal(routineRes.result.ok, true);
  assert.ok(routineRes.actions.some((a) => a.type === 'SET_THEME' && a.theme === 'stealth'));
  assert.ok(routineRes.actions.some((a) => a.type === 'START_TIMER' && a.durationSeconds === 1500));

  const addRes = executeToolCall('add_todo', { text: 'Biology revision' }, ctx);
  assert.equal(addRes.result.ok, true);
  assert.equal(ctx.todos.length, 1);

  const doneRes = executeToolCall('complete_todo', { query: 'biology' }, ctx);
  assert.equal(doneRes.result.ok, true);
  assert.equal(ctx.todos[0].done, true);

  const closedMem = applyPanelAction(DEFAULT_PANEL_STATES, 'memory', 'close');
  assert.equal(closedMem.memory, 'closed');
});

test('weather description and waveform similarity scoring work deterministically', () => {
  assert.equal(describeWeatherCode(0), 'Clear Sky');
  assert.equal(describeWeatherCode(61), 'Rain');
  assert.equal(computeWaveformSimilarity([0.2, 0.8, 0.4], [0.2, 0.8, 0.4]), 100);
  assert.equal(computeWaveformSimilarity([0.0, 1.0], [1.0, 0.0]), 0);
});
