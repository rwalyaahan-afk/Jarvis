import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SUPPORTED_DOC_MIMES,
  estimateBase64Bytes,
  formatFileSize,
  getDocFormatLabel,
  resolveDocumentMimeType,
  validateDocumentUpload,
} from './docs.ts';

test('resolveDocumentMimeType maps PDF, DOCX, XLSX, and PPTX including fallback from octet-stream', () => {
  assert.equal(resolveDocumentMimeType('brief.pdf', 'application/pdf'), SUPPORTED_DOC_MIMES['.pdf']);
  assert.equal(
    resolveDocumentMimeType('proposal.docx', 'application/octet-stream'),
    SUPPORTED_DOC_MIMES['.docx']
  );
  assert.equal(resolveDocumentMimeType('budget.XLSX', ''), SUPPORTED_DOC_MIMES['.xlsx']);
  assert.equal(
    resolveDocumentMimeType('deck.pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'),
    SUPPORTED_DOC_MIMES['.pptx']
  );
  assert.equal(resolveDocumentMimeType('malware.exe', 'application/x-msdownload'), null);
});

test('validateDocumentUpload enforces supported types and 20MB limit', () => {
  const ok = validateDocumentUpload({ name: 'notes.pdf', mimeType: 'application/pdf', sizeBytes: 1024 });
  assert.equal(ok.ok, true);

  const badType = validateDocumentUpload({ name: 'archive.zip', mimeType: 'application/zip', sizeBytes: 512 });
  assert.equal(badType.ok, false);

  const tooBig = validateDocumentUpload({
    name: 'huge.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 25 * 1024 * 1024,
  });
  assert.equal(tooBig.ok, false);

  const empty = validateDocumentUpload({ name: 'empty.docx', mimeType: '', sizeBytes: 0 });
  assert.equal(empty.ok, false);
});

test('formatFileSize, getDocFormatLabel, and estimateBase64Bytes behave deterministically', () => {
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(2048), '2.0 KB');
  assert.equal(formatFileSize(3 * 1024 * 1024), '3.00 MB');
  assert.equal(getDocFormatLabel(SUPPORTED_DOC_MIMES['.xlsx']), 'Excel (.xlsx)');
  assert.equal(estimateBase64Bytes('SGVsbG8='), 5);
  assert.equal(estimateBase64Bytes('YQ=='), 1);
});
