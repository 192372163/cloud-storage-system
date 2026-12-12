import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';

export async function extractPdfText(buffer) {
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    isEvalSupported: false,
    useSystemFonts: true
  });
  const document = await loadingTask.promise;

  try {
    const pages = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      pages.push(content.items
        .filter((item) => typeof item.str === 'string')
        .map((item) => `${item.str}${item.hasEOL ? '\n' : ''}`)
        .join(' '));
    }
    return pages.join('\n');
  } finally {
    await document.destroy();
  }
}
