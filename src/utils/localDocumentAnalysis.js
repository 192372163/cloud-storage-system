import { analyzeWriting, simplifyWriting } from '../../utils/writingAnalysis.js';

function summarize(text) {
  const lines = text.split(/\n+/).map(line => line.trim()).filter(Boolean);
  const normalized = text.replace(/\s+/g, ' ').trim();
  const sentenceParts = normalized.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [];
  const sentences = (sentenceParts.length < 3 && lines.length > 1 ? lines : sentenceParts)
    .map(sentence => sentence.trim()).filter(Boolean);
  const bounded = value => value.length <= 1200 ? value : value.slice(0, 1200).replace(/\s+\S*$/, '') + '…';
  if (sentences.length <= 4) return bounded(sentences.join(' '));
  const counts = new Map();
  const words = value => value.toLowerCase().match(/\b[a-z]{5,}\b/g) || [];
  words(text).forEach(word => counts.set(word, (counts.get(word) || 0) + 1));
  return sentences.map((sentence, index) => ({ sentence, index,
    score: words(sentence).reduce((sum, word) => sum + (counts.get(word) || 0), 0) / Math.max(1, words(sentence).length) + (index < 2 ? 2 : 0)
  })).sort((a, b) => b.score - a.score).slice(0, 4).sort((a, b) => a.index - b.index)
    .map(entry => entry.sentence).join(' ').slice(0, 1200);
}

async function readPdf(file) {
  const pdfjs = await import('pdfjs-dist');
  const { default: worker } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const document = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  try {
    const pages = [];
    for (let index = 1; index <= document.numPages; index++) {
      const page = await document.getPage(index);
      const content = await page.getTextContent();
      pages.push(content.items.filter(item => typeof item.str === 'string')
        .map(item => item.str + (item.hasEOL ? '\n' : ' ')).join(''));
    }
    return pages.join('\n\n');
  } finally { await document.destroy(); }
}

async function readOffice(file, extension) {
  const { unzipSync, strFromU8 } = await import('fflate');
  const select = extension === 'docx' ? /^word\/document\.xml$/
    : extension === 'pptx' ? /^ppt\/slides\/slide\d+\.xml$/
      : /^xl\/(sharedStrings\.xml|worksheets\/sheet\d+\.xml)$/;
  const entries = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: entry => select.test(entry.name) && entry.originalSize < 20_000_000 });
  const names = Object.keys(entries).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const parser = new DOMParser();
  const shared = entries['xl/sharedStrings.xml']
    ? Array.from(parser.parseFromString(strFromU8(entries['xl/sharedStrings.xml']), 'application/xml').getElementsByTagNameNS('*', 'si'), node => node.textContent)
    : [];
  return names.map(name => {
    const xml = parser.parseFromString(strFromU8(entries[name]), 'application/xml');
    if (extension === 'xlsx' && name.includes('worksheets/')) {
      return Array.from(xml.getElementsByTagNameNS('*', 'row'), row =>
        Array.from(row.getElementsByTagNameNS('*', 'c'), cell => {
          const value = cell.getElementsByTagNameNS('*', 'v')[0]?.textContent || cell.getElementsByTagNameNS('*', 't')[0]?.textContent || '';
          return cell.getAttribute('t') === 's' ? shared[Number(value)] || '' : value;
        }).join('\t')
      ).join('\n');
    }
    if (name === 'xl/sharedStrings.xml') return '';
    const tags = extension === 'xlsx' && !name.includes('sharedStrings') ? ['v', 't'] : ['t'];
    return tags.flatMap(tag => Array.from(xml.getElementsByTagNameNS('*', tag), node => node.textContent)).join(' ');
  }).join('\n\n');
}

export async function analyzeLocalDocument(file) {
  if (file.size > 50 * 1024 * 1024) throw new Error('Files over 50 MB are not supported here.');
  const extension = file.name.split('.').pop().toLowerCase();
  let text;
  if (extension === 'pdf') text = await readPdf(file);
  else if (['docx', 'pptx', 'xlsx'].includes(extension)) text = await readOffice(file, extension);
  else if (file.type.startsWith('text/') || ['txt', 'md', 'csv', 'json', 'log'].includes(extension)) text = await file.text();
  else throw new Error('Unsupported format. Choose a text, PDF, DOCX, PPTX or XLSX file.');
  if (!text.trim()) throw new Error('No readable text found. Scanned PDFs and images need OCR.');
  return { text, summary: summarize(text), analysis: analyzeWriting(text), plainText: simplifyWriting(text) };
}
