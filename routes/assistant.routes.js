import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { authenticate } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { config } from '../config/env.js';
import { previewStorage } from '../services/preview-storage.js';
import { topicAnswer, readDocument, saveDocument } from '../services/assistant.service.js';
import { createFolder, listContents, navigationFolders } from '../services/folder.service.js';

const id = z.string().regex(/^[A-Za-z0-9_-]{1,150}$/);
const title = z.string().trim().min(1).max(255);
const question = z.string().trim().min(1).max(1200);

export function assistantServer(uid, storage) {
  const server = new McpServer({ name: 'cloudspace-drive', version: '1.0.0' });
  function tool(name, description, inputSchema, execute) {
    server.registerTool(name, { description, inputSchema }, async args => {
      try {
        const result = await execute(args);
        return { content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result };
      } catch (error) {
        const message = error.isOperational ? error.message : 'The operation failed. Check the service configuration and retry.';
        return { isError: true, content: [{ type: 'text', text: message }] };
      }
    });
  }
  tool('list_folders', 'List owned folders for navigation.', {}, async () => ({ folders: await navigationFolders(uid) }));
  tool('folder_contents', 'List file and folder names.', { folderId: id.optional() }, async ({ folderId }) => {
    const { files, folders } = await listContents(uid, folderId || null);
    return { files: files.map(file => file.name), folders: folders.map(folder => folder.name) };
  });
  tool('create_folder', 'Create a new folder in Drive.', { name: title, parentId: id.optional() }, args => createFolder(uid, args));
  tool('read_document', 'Summarize an accessible PDF or text file, or retrieve matching passages locally.',
    { fileId: id, question: question.optional() }, args => readDocument(uid, args, storage));
  tool('ask_topic', 'Send only the supplied topic to the named external provider.',
    { provider: z.enum(['wikipedia', 'openai', 'claude']), question }, args => topicAnswer(args));
  tool('save_document', 'Create a new encrypted Drive document.',
    { title, text: z.string().trim().min(1).max(12000), format: z.enum(['txt', 'pdf']), folderId: id.optional() },
    args => saveDocument(uid, args, storage));
  return server;
}

const router = Router();
const allowedOrigins = new Set([config.webAppUrl, ...config.corsOrigin.split(',')].map(value => value.trim().replace(/\/$/, '')));
router.post('/', (req, res, next) => {
  const origin = req.get('origin');
  if (origin && !allowedOrigins.has(origin) && !(config.nodeEnv !== 'production' && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin))) {
    return res.status(403).json({ message: 'Origin not allowed' });
  }
  next();
}, authenticate, rateLimit({
  windowMs: 60000, limit: 30, keyGenerator: req => req.user.uid,
  message: { message: 'Please wait a minute before using Hey Drive again.' }
}), asyncHandler(async (req, res) => {
  const storage = config.nodeEnv === 'development' && process.env.CLOUDSPACE_RENDER_STORAGE === 'true'
    && config.firebase.projectId === 'cloud-file-storage-a979d'
    ? previewStorage(req.get('authorization')) : undefined;
  const server = assistantServer(req.user.uid, storage);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.once('close', () => { server.close().catch(() => {}); });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
}));
router.all('/', (req, res) => res.sendStatus(405));
export default router;
