import { relayUrls, managedTurnConfigured } from './services/ice.js';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import { config } from './config/env.js';
import { emailConfigured, gmailConfigured, missingGmailSettings, usesTestSender } from './services/email.service.js';
import apiRoutes from './routes/index.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';

const app = express();
if (process.env.RENDER === 'true' && !gmailConfigured()) {
  console.warn('Gmail settings missing or blank:', missingGmailSettings().join(', '));
}
const origins = config.corsOrigin === '*'
  ? '*'
  : config.corsOrigin.split(',').map((origin) => origin.trim());

app.disable('x-powered-by');
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      connectSrc: ["'self'", 'stun:']
    }
  }
}));
app.use(cors({ origin: origins, credentials: origins !== '*' }));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));
app.use(morgan(config.nodeEnv === 'production' ? 'combined' : 'dev'));
app.get('/health', (req, res) => res.json({
  success: true, message: 'Service is healthy',
  data: {
    turnConfigured: relayUrls().length > 0 || managedTurnConfigured(),
    commit: process.env.RENDER_GIT_COMMIT?.slice(0, 12) || null,
    emailConfigured: emailConfigured(),
    emailTestSender: usesTestSender(),
    gmailConfigured: gmailConfigured(),
    openaiConfigured: Boolean(process.env.OPENAI_API_KEY && process.env.OPENAI_MODEL),
    claudeConfigured: Boolean(process.env.ANTHROPIC_API_KEY && process.env.ANTHROPIC_MODEL)
  }
}));
app.use('/api/v1', rateLimit({
  windowMs: 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (req, res) => res.status(429).json({
    success: false,
    message: 'Too many requests',
    data: null,
    error: { code: 'RATE_LIMITED' }
  })
}), apiRoutes);
app.use(notFound);
app.use(errorHandler);

export default app;
