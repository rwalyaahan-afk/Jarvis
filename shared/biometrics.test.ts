import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addAdaptiveFaceTemplate,
  buildVoiceWaveformSignature,
  compareFaceAgainstProfile,
  compareFaceSignatures,
  compareVoiceSignatures,
  extractFaceSignatureFromRgba,
  type BiometricProfile,
} from './biometrics';

function makeSyntheticFace(
  width: number,
  height: number,
  options: { offsetX?: number; brightness?: number; invert?: boolean; mirror?: boolean } = {}
): Uint8ClampedArray {
  const { offsetX = 0, brightness = 1, invert = false, mirror = false } = options;
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const sx = mirror ? width - 1 - x : x;
      const idx = (y * width + x) * 4;
      const dist = Math.abs(sx - (8 + offsetX)) + Math.abs(y - 6);
      const base = invert
        ? Math.min(240, 20 + dist * 20)
        : Math.max(20, 230 - dist * 18);
      const scaled = Math.max(0, Math.min(255, Math.round(base * brightness)));
      buf[idx] = invert ? Math.round(scaled * 0.4) : scaled;
      buf[idx + 1] = invert ? Math.round(scaled * 0.5) : Math.round(scaled * 0.9);
      buf[idx + 2] = invert ? scaled : Math.round(scaled * 0.8);
      buf[idx + 3] = 255;
    }
  }
  return buf;
}

test('buildVoiceWaveformSignature downsamples and clamps to [0, 1]', () => {
  const sig = buildVoiceWaveformSignature([0.1, 0.9, 1.4, -0.2, 0.5, 0.5], 4);
  assert.equal(sig.length, 4);
  assert.ok(sig.every((v) => v >= 0 && v <= 1));
});

test('compareVoiceSignatures scores identical waveforms high and mismatched waveforms low', () => {
  const enrolled = [0.2, 0.75, 0.3, 0.85, 0.25, 0.8];
  const close = [0.22, 0.72, 0.33, 0.82, 0.28, 0.78];
  const opposite = [0.8, 0.25, 0.7, 0.15, 0.75, 0.2];

  assert.equal(compareVoiceSignatures(enrolled, enrolled), 100);
  assert.ok(compareVoiceSignatures(enrolled, close) >= 85);
  assert.ok(compareVoiceSignatures(enrolled, opposite) < 40);
});

test('face signature matching handles identical, brighter, shifted, and mirrored same-person frames while rejecting inverted frames', () => {
  const width = 16;
  const height = 12;

  const enrolled = extractFaceSignatureFromRgba(makeSyntheticFace(width, height), width, height);
  const shifted = extractFaceSignatureFromRgba(makeSyntheticFace(width, height, { offsetX: 1.8 }), width, height);
  const dimmer = extractFaceSignatureFromRgba(makeSyntheticFace(width, height, { brightness: 0.55 }), width, height);
  const mirrored = extractFaceSignatureFromRgba(makeSyntheticFace(width, height, { offsetX: 1.2, mirror: true }), width, height);
  const inverted = extractFaceSignatureFromRgba(makeSyntheticFace(width, height, { invert: true }), width, height);

  assert.equal(enrolled.signature.length, 48);
  assert.equal(enrolled.histogram.length, 12);
  assert.equal(
    compareFaceSignatures(enrolled.signature, enrolled.histogram, enrolled.signature, enrolled.histogram),
    100
  );
  assert.ok(
    compareFaceSignatures(enrolled.signature, enrolled.histogram, shifted.signature, shifted.histogram) >= 75,
    'shifted face should still match strongly'
  );
  assert.ok(
    compareFaceSignatures(enrolled.signature, enrolled.histogram, dimmer.signature, dimmer.histogram) >= 70,
    'dimmer lighting should still match strongly'
  );
  assert.ok(
    compareFaceSignatures(enrolled.signature, enrolled.histogram, mirrored.signature, mirrored.histogram) >= 75,
    'mirrored webcam vs upload should still match strongly'
  );
  assert.ok(
    compareFaceSignatures(enrolled.signature, enrolled.histogram, inverted.signature, inverted.histogram) < 45,
    'completely different inverted frame must score low'
  );
});

test('adaptive profile learning stores up to 3 templates and matches best template', () => {
  const width = 16;
  const height = 12;
  const base = extractFaceSignatureFromRgba(makeSyntheticFace(width, height), width, height);
  const night = extractFaceSignatureFromRgba(makeSyntheticFace(width, height, { brightness: 0.4 }), width, height);
  const profile: BiometricProfile = {
    label: 'Authorized User',
    faceSignature: base.signature,
    faceHistogram: base.histogram,
    faceThumbnailDataUrl: null,
    faceMethod: 'camera',
    enrolledAt: new Date().toISOString(),
  };

  let adapted = addAdaptiveFaceTemplate(profile, night.signature, night.histogram);
  adapted = addAdaptiveFaceTemplate(adapted, base.signature, base.histogram);
  adapted = addAdaptiveFaceTemplate(adapted, night.signature, night.histogram);
  adapted = addAdaptiveFaceTemplate(adapted, base.signature, base.histogram);

  assert.equal(adapted.extraTemplates?.length, 3);
  assert.equal(compareFaceAgainstProfile(adapted, night.signature, night.histogram), 100);
});
