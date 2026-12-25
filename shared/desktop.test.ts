import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSafeWhatsAppUrl,
  buildSearchUrl,
  buildVsCodeUri,
  buildWindowsAgentFiles,
  detectSensitiveSecret,
  filterLocalEntries,
  sanitizeFileName,
} from './desktop.ts';

test('detectSensitiveSecret blocks passwords, API keys, OTPs, and card numbers', () => {
  assert.equal(detectSensitiveSecret('wifi_password', 'hunter2').blocked, true);
  assert.equal(detectSensitiveSecret('openai', 'sk-1234567890abcdefghijklmnop').blocked, true);
  assert.equal(detectSensitiveSecret('note', 'otp: 482913').blocked, true);
  assert.equal(detectSensitiveSecret('card', '4532 1234 5678 9010').blocked, true);
  assert.equal(detectSensitiveSecret('favorite_editor', 'VS Code').blocked, false);
  assert.equal(detectSensitiveSecret('project_path', 'C:\\Users\\Aahan\\jarvis').blocked, false);
});

test('safe URL builders construct valid URLs and block path traversal', () => {
  assert.equal(buildSearchUrl('jarvis hud', 'google'), 'https://www.google.com/search?q=jarvis%20hud');
  assert.equal(buildSearchUrl('iron man', 'youtube'), 'https://www.youtube.com/results?search_query=iron%20man');
  assert.equal(buildSafeWhatsAppUrl('+1 (555) 123-4567', 'Hello sir'), 'https://wa.me/15551234567?text=Hello%20sir');
  assert.equal(buildSafeWhatsAppUrl('', 'Running 5m late'), 'https://web.whatsapp.com/send?text=Running%205m%20late');
  assert.equal(buildVsCodeUri('C:\\Projects\\JARVIS'), 'vscode://file/C:/Projects/JARVIS');
  assert.equal(buildVsCodeUri('../secret'), null);
});

test('sanitizeFileName strips forbidden Windows characters', () => {
  assert.equal(sanitizeFileName('report:2026?.txt'), 'report_2026_.txt');
  assert.equal(sanitizeFileName('..\\notes.md'), '__notes.md');
});

test('filterLocalEntries matches natural-language file queries', () => {
  const entries = [
    { path: 'docs/report.pdf', name: 'report.pdf', kind: 'file' as const },
    { path: 'screenshots/hud.png', name: 'hud.png', kind: 'file' as const },
    { path: 'projects/jarvis', name: 'jarvis', kind: 'directory' as const },
  ];
  assert.equal(filterLocalEntries(entries, 'find my hud png').length, 1);
  assert.equal(filterLocalEntries(entries, 'open folder jarvis')[0].name, 'jarvis');
  assert.equal(filterLocalEntries(entries, '').length, 3);
});

test('buildWindowsAgentFiles includes SQLite, secret guard, and confirmation checks', () => {
  const files = buildWindowsAgentFiles();
  assert.ok(files.agentPy.includes('sqlite3'));
  assert.ok(files.agentPy.includes('verify_token'));
  assert.ok(files.agentPy.includes('SECRET_KEY_RE'));
  assert.ok(files.agentPy.includes('Confirmation required'));
  assert.ok(files.requirementsTxt.includes('fastapi'));
  assert.ok(files.startBat.includes('jarvis_windows_agent.py'));
});
