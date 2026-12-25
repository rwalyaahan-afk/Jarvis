import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createThread,
  deleteThread,
  deriveThreadTitle,
  filterThreads,
  formatThreadAsMarkdown,
  isSupportedTextFile,
  renameThread,
  sanitizeAccessibilityPrefs,
  sanitizeThreads,
  togglePinThread,
  upsertThread,
} from './threads';

test('deriveThreadTitle trims, strips markdown noise, and caps length', () => {
  assert.equal(deriveThreadTitle('   **Fix** my React hook   '), 'Fix my React hook');
  assert.equal(deriveThreadTitle(''), 'New Chat');
  const long = deriveThreadTitle('Explain quantum entanglement with simple everyday examples for beginners');
  assert.ok(long.length <= 44);
  assert.ok(long.endsWith('...'));
});

test('upsertThread, togglePinThread, renameThread, deleteThread, and filterThreads work cleanly', () => {
  const a = createThread('jarvis', 'balanced', 'Alpha Chat');
  const b = { ...createThread('ultron', 'code', 'Beta Debug'), updatedAt: new Date(Date.now() + 1000).toISOString() };
  let list = upsertThread([], a);
  list = upsertThread(list, b);
  assert.equal(list[0].id, b.id);

  list = togglePinThread(list, a.id);
  assert.equal(list[0].id, a.id);

  list = renameThread(list, b.id, 'TypeScript Fix');
  assert.equal(filterThreads(list, 'typescript').length, 1);

  const md = formatThreadAsMarkdown(list[0]);
  assert.ok(md.includes('# Alpha Chat'));
  assert.ok(md.includes('### JARVIS'));

  list = deleteThread(list, a.id);
  assert.equal(list.length, 1);
  assert.equal(list[0].id, b.id);
});

test('isSupportedTextFile and sanitizers handle valid and malformed inputs safely', () => {
  assert.equal(isSupportedTextFile('notes.md'), true);
  assert.equal(isSupportedTextFile('app.tsx'), true);
  assert.equal(isSupportedTextFile('photo.png'), false);
  assert.equal(isSupportedTextFile('README'), false);

  assert.equal(sanitizeThreads('bad').length, 0);
  const prefs = sanitizeAccessibilityPrefs({ fontScale: 'xlarge', highContrast: true, autoSpeak: false });
  assert.deepEqual(prefs, {
    fontScale: 'xlarge',
    highContrast: true,
    reducedMotion: false,
    autoSpeak: false,
  });
});
