import test from 'node:test';
import assert from 'node:assert/strict';
import { extractPdfText } from '../services/pdf-text.js';

function createPdf(text) {
  const escapedText = text.replace(/([\\()])/g, '\\$1');
  const content = `BT /F1 18 Tf 20 100 Td (${escapedText}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const [index, object] of objects.entries()) {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  pdf += offsets.slice(1).map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  pdf += `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(pdf);
}

test('extracts selectable text from PDF pages', async () => {
  const result = await extractPdfText(createPdf('PDF summary test text.'));
  assert.match(result, /PDF summary test text\./);
});

test('returns empty text for PDFs without selectable text', async () => {
  assert.equal(await extractPdfText(createPdf('')), '');
});

test('rejects invalid PDF data', async () => {
  await assert.rejects(extractPdfText(Buffer.from('not a PDF')));
});
