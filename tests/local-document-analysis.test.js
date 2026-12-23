import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeLocalDocument } from '../src/utils/localDocumentAnalysis.js';

test('summarizes long unpunctuated tables without returning the entire document', async () => {
  const text = Array.from({ length: 500 }, (_, index) => `Item ${index},Quantity ${index}`).join('\n');
  const result = await analyzeLocalDocument(new File([text], 'inventory.csv', { type: 'text/csv' }));
  assert.ok(result.summary.length <= 1200);
  assert.ok(result.summary.length < result.text.length);
  assert.equal(result.text, text);
});

test('returns a plain-language version and an explicitly uncertain style estimate', async () => {
  const result = await analyzeLocalDocument(new File(['We utilize tools in order to start.'], 'notes.txt'));
  assert.equal(result.plainText, 'We use tools to start.');
  assert.equal(result.analysis.estimate, 'Insufficient text');
});

test('reports unsupported and empty files', async () => {
  await assert.rejects(analyzeLocalDocument(new File(['image'], 'photo.png')), /Unsupported format/);
  await assert.rejects(analyzeLocalDocument(new File(['  '], 'empty.txt')), /No readable text/);
});
