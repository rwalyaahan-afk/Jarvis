import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOverallVerdict,
  detectDiagnosticsCommand,
  evaluateAudioProbe,
  evaluateMemoryProbe,
  evaluateNetworkProbe,
  evaluatePermissionsProbe,
} from './selfTest';

test('detectDiagnosticsCommand matches natural voice and text phrases', () => {
  assert.equal(detectDiagnosticsCommand('run diagnostics'), true);
  assert.equal(detectDiagnosticsCommand('Hey JARVIS, run diagnostics!'), true);
  assert.equal(detectDiagnosticsCommand('please start a system self-test'), true);
  assert.equal(detectDiagnosticsCommand('self test'), true);
  assert.equal(detectDiagnosticsCommand('run health check'), true);
  assert.equal(detectDiagnosticsCommand('play lofi beats'), false);
  assert.equal(detectDiagnosticsCommand('what time is it?'), false);
});

test('evaluateMemoryProbe flags high heap usage and praises healthy memory', () => {
  const high = evaluateMemoryProbe({ deviceMemoryGb: 8, jsHeapUsedMb: 900, jsHeapLimitMb: 1000 });
  assert.equal(high.status, 'warn');
  assert.ok(high.commentary.length > 10);

  const ok = evaluateMemoryProbe({ deviceMemoryGb: 16, jsHeapUsedMb: 120, jsHeapLimitMb: 1000 });
  assert.equal(ok.status, 'pass');
  assert.ok(ok.metric.includes('16 GB RAM'));
});

test('evaluateNetworkProbe handles offline, fast, and slow latencies', () => {
  const off = evaluateNetworkProbe({ online: false, latencyMs: null, downlinkMbps: null, effectiveType: null });
  assert.equal(off.status, 'fail');

  const fast = evaluateNetworkProbe({ online: true, latencyMs: 24, downlinkMbps: 10, effectiveType: '4g' });
  assert.equal(fast.status, 'pass');
  assert.ok(fast.metric.includes('24 ms RTT'));

  const slow = evaluateNetworkProbe({ online: true, latencyMs: 620, downlinkMbps: 1.5, effectiveType: '3g' });
  assert.equal(slow.status, 'warn');
});

test('evaluateAudioProbe and evaluatePermissionsProbe report honest states', () => {
  const audioOk = evaluateAudioProbe({ ttsSupported: true, voiceCount: 12, webAudioSupported: true });
  assert.equal(audioOk.status, 'pass');

  const audioFail = evaluateAudioProbe({ ttsSupported: false, voiceCount: 0, webAudioSupported: false });
  assert.equal(audioFail.status, 'fail');

  const permsBlocked = evaluatePermissionsProbe({ micState: 'denied', camState: 'denied' });
  assert.equal(permsBlocked.status, 'fail');

  const permsMic = evaluatePermissionsProbe({ micState: 'granted', camState: 'prompt' });
  assert.equal(permsMic.status, 'pass');
});

test('buildOverallVerdict summarizes pass, advisory, and offline states', () => {
  const allPass = [
    evaluateMemoryProbe({ deviceMemoryGb: 8, jsHeapUsedMb: 100, jsHeapLimitMb: 1000 }),
    evaluateNetworkProbe({ online: true, latencyMs: 20, downlinkMbps: 10, effectiveType: '4g' }),
    evaluateAudioProbe({ ttsSupported: true, voiceCount: 5, webAudioSupported: true }),
    evaluatePermissionsProbe({ micState: 'granted', camState: 'granted' }),
  ];
  const verdict = buildOverallVerdict(allPass);
  assert.equal(verdict.passCount, 4);
  assert.equal(verdict.scorePercent, 100);
  assert.ok(verdict.headline.includes('4/4'));
});
