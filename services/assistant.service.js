import PDFDocument from 'pdfkit';
import AppError from '../utils/AppError.js';
import { requireAccess } from './access.service.js';
import { documentText, summarizeFile, uploadFiles } from './file.service.js';

export async function topicAnswer({ provider, question }, request = fetch, env = process.env) {
  const signal = AbortSignal.timeout(30000);
  if (provider === 'wikipedia') {
    const params = new URLSearchParams({
      action: 'query', generator: 'search', gsrsearch: question, gsrlimit: '1',
      prop: 'extracts', exintro: '1', explaintext: '1', format: 'json'
    });
    const response = await request('https://en.wikipedia.org/w/api.php?' + params, {
      headers: { 'User-Agent': 'CloudSpaceDrive/1.0 (https://cloud-storage-system-one.vercel.app)' }, signal
    });
    if (!response.ok) throw new AppError('Wikipedia is unavailable. Try again later.', 502);
    const page = Object.values((await response.json()).query?.pages || {})[0];
    if (!page?.extract?.trim()) throw new AppError('No article found. Try a shorter topic.', 404);
    const source = 'https://en.wikipedia.org/?curid=' + page.pageid;
    return { title: page.title, text: page.extract.trim().slice(0, 6000) +
      '\n\nSource: Wikipedia contributors, “' + page.title + '”\n' + source +
      '\nExcerpt under CC BY-SA 4.0 · https://creativecommons.org/licenses/by-sa/4.0/', source };
  }

  const claude = provider === 'claude';
  const key = claude ? env.ANTHROPIC_API_KEY : env.OPENAI_API_KEY;
  const model = claude ? env.ANTHROPIC_MODEL : env.OPENAI_MODEL;
  if (!key || !model) throw new AppError('This AI provider is not configured. Try a Wikipedia topic instead.', 503);
  const instruction = 'Answer in plain text with short paragraphs. Do not claim to have opened files, executed actions or searched the web.';
  const response = await request(claude ? 'https://api.anthropic.com/v1/messages' : 'https://api.openai.com/v1/responses', {
    method: 'POST', signal, redirect: 'error',
    headers: {
      'Content-Type': 'application/json',
      ...(claude ? { 'x-api-key': key, 'anthropic-version': '2023-06-01' } : { Authorization: 'Bearer ' + key })
    },
    body: JSON.stringify(claude
      ? { model, system: instruction, max_tokens: 1400, messages: [{ role: 'user', content: question }] }
      : { model, store: false, instructions: instruction, input: question, max_output_tokens: 1400 })
  });
  if (!response.ok) throw new AppError('AI request failed. Check model access, billing and API settings.', 502);
  const result = await response.json();
  const parts = claude ? result.content : result.output?.flatMap(item => item.content || []);
  const text = parts?.filter(part => ['output_text', 'text'].includes(part.type)).map(part => part.text).join('\n').trim();
  if (!text) throw new AppError('No answer was returned. Try a shorter question.', 502);
  return { title: question.slice(0, 100), text: text.slice(0, 11000) };
}

export function passages(text, question) {
  const words = value => value.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  const terms = new Set(words(question).filter(word => !/^(what|when|where|how|does|the|are|and|this|for|about|from|is|in|to|a|of|my|it|say|which|document|file|pdf)$/.test(word)));
  return text.split(/(?<=[.!?])\s+|\n+/).map(line => {
    const score = [...new Set(words(line))].filter(word => terms.has(word)).length;
    return { line, score };
  }).filter(row => row.score).sort((a, b) => b.score - a.score)
    .slice(0, 5).map(row => row.line.trim()).join('\n\n').slice(0, 4000);
}

export async function readDocument(uid, { fileId, question }, storage) {
  const { resource } = await requireAccess('file', fileId, uid, 'viewer');
  if (resource.isDeleted) throw new AppError('That document is in Trash.', 404);
  if (!question) {
    const result = storage ? await storage.summarize(fileId) : await summarizeFile(resource);
    return { title: resource.name, text: result.summary };
  }
  const text = passages(await documentText(resource, storage?.readEncrypted), question);
  if (!text) throw new AppError('No matching passages. Try a keyword or a PDF with selectable text.', 404);
  return { title: resource.name, text };
}

export function makePdf(title, text) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 54, info: { Title: title } });
    const chunks = [];
    doc.on('data', chunk => chunks.push(chunk));
    doc.on('error', reject);
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.font('Helvetica-Bold').fontSize(10).fillColor('#385dcc').text('CLOUDSPACE    /    HEY DRIVE');
    doc.moveDown(1.6).fontSize(22).fillColor('#17233d').text(title);
    doc.moveDown(.8).font('Helvetica').fontSize(12).fillColor('#33435a').text(text, { lineGap: 4 });
    doc.end();
  });
}

export async function saveDocument(uid, { title, text, format, folderId = null }, storage) {
  const pdf = format === 'pdf';
  if (pdf && /[^\x09\x0a\x0d\x20-\x7e\xa0-\xff\u2010-\u2026]/u.test(title + text)) {
    throw new AppError('This answer includes characters the PDF font cannot display. Save as a text file instead.', 422);
  }
  const buffer = pdf ? await makePdf(title, text) : Buffer.from(text, 'utf8');
  const originalname = title.replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').trim().slice(0, 100) + '.' + format;
  const upload = { buffer, originalname, size: buffer.length, mimetype: pdf ? 'application/pdf' : 'text/plain' };
  const [file] = storage ? await storage.upload(upload, folderId) : await uploadFiles(uid, folderId, [upload]);
  return { id: file.id, name: file.name, folderId };
}
