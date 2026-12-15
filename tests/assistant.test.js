import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { assistantServer } from '../routes/assistant.routes.js';
import { topicAnswer, makePdf, passages, saveDocument } from '../services/assistant.service.js';
import { previewStorage } from '../services/preview-storage.js';
import { extractPdfText } from '../services/pdf-text.js';
import { parseCommand } from '../src/utils/driveCommands.js';

test('preview storage uses the existing file endpoint and preserves the selected folder', async () => {
  const storage = previewStorage('Bearer test-only', async (url, options) => {
    assert.equal(url, 'https://cloud-storage-system-1-7h4r.onrender.com/api/v1/files/upload');
    assert.equal(options.headers.Authorization, 'Bearer test-only');
    assert.equal(options.redirect, 'error');
    assert.equal(options.body.get('folderId'), 'research');
    const pdf = options.body.get('files');
    assert.equal(pdf.name, 'Science.pdf');
    assert.match(await extractPdfText(Buffer.from(await pdf.arrayBuffer())), /Energy/);
    return Response.json({ data: [{ id: 'saved', name: pdf.name }] });
  });
  const file = await saveDocument('test', { title: 'Science', text: 'Energy', format: 'pdf', folderId: 'research' }, storage);
  assert.equal(file.id, 'saved');
});

test('voice tasks separate local questions, public lookups and named providers', () => {
  const parse = text => parseCommand('Hey Drive, ' + text);
  assert.equal(parse('create folder Research').name, 'Research');
  assert.equal(parse('write a note Finish the slides').text, 'Finish the slides');
  assert.equal(parse('what is in this file').action, 'document');
  assert.equal(parse('what does this PDF say about gravity').question, 'gravity');
  assert.equal(parse('list files in folder Research').target, 'Research');
  assert.equal(parse('open ChatGPT').url, 'https://chatgpt.com/');
  assert.equal(parse('save it as a PDF').format, 'pdf');
  assert.equal(parse('ask Claude to explain gravity').provider, 'claude');
  assert.deepEqual(parse('create a PDF about solar energy in folder Research'), {
    action: 'topic', provider: 'wikipedia', question: 'solar energy', format: 'pdf', destination: 'Research'
  });
  assert.deepEqual(parse('ask ChatGPT to explain gravity and save it as a PDF in folder Physics'), {
    action: 'topic', provider: 'openai', question: 'explain gravity', format: 'pdf', destination: 'Physics'
  });
});

test('MCP client can discover tools, invalid requests fail before storage access', async t => {
  const [left, right] = InMemoryTransport.createLinkedPair();
  const server = assistantServer('test-user');
  const client = new Client({ name: 'test', version: '1.0.0' });
  t.after(async () => { await client.close(); await server.close(); });
  await server.connect(left);
  await client.connect(right);
  const names = (await client.listTools()).tools.map(tool => tool.name).sort();
  assert.deepEqual(names, ['ask_topic', 'create_folder', 'folder_contents', 'list_folders', 'read_document', 'save_document']);
  const invalid = await client.callTool({ name: 'save_document', arguments: { format: 'exe' } });
  assert.ok(invalid.isError);
});

test('generated PDF has selectable text and local passages match keywords', async () => {
  const data = await makePdf('Science', 'Clouds contain water. Solar panels produce electricity.');
  const text = await extractPdfText(data);
  assert.match(text, /Science/);
  assert.match(passages(text, 'what about electricity'), /Solar panels/);
  assert.equal(passages(text, 'volcano'), '');
});

test('AI integrations send only the question and use provider-specific responses', async () => {
  const env = { OPENAI_API_KEY: 'test', OPENAI_MODEL: 'model', ANTHROPIC_API_KEY: 'test', ANTHROPIC_MODEL: 'model' };
  for (const provider of ['openai', 'claude']) {
    const request = async (url, options) => {
      const body = JSON.parse(options.body);
      assert.equal(body.input || body.messages[0].content, 'topic');
      assert.ok(!options.body.includes('private data'));
      const part = { type: provider === 'openai' ? 'output_text' : 'text', text: 'Sample answer' };
      return { ok: true, json: async () => ({ content: [part], output: [{ content: [part] }] }) };
    };
    const task = { provider, question: 'topic', document: 'private data' };
    assert.equal((await topicAnswer(task, request, env)).text, 'Sample answer');
    await assert.rejects(topicAnswer(task, request, {}), /not configured/);
  }
});
