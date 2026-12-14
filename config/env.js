import dotenv from 'dotenv';

dotenv.config();

function positiveInteger(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value > 0 ? value : fallback;
}

function bytes(name, fallback) {
  return positiveInteger(name, fallback);
}

export const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: positiveInteger('PORT', 3000),
  corsOrigin: process.env.CORS_ORIGIN || '*',
  storageLimitBytes: bytes('STORAGE_LIMIT_BYTES', 1073741824),
  maxFileSizeBytes: bytes('MAX_FILE_SIZE_BYTES', 52428800),
  maxFilesPerUpload: positiveInteger('MAX_FILES_PER_UPLOAD', 10),
  allowedMimeTypes: (process.env.ALLOWED_MIME_TYPES || '*/*')
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean),
  publicAppUrl: process.env.PUBLIC_APP_URL || process.env.RENDER_EXTERNAL_URL || 'http://localhost:3000',
  webAppUrl: process.env.WEB_APP_URL || (process.env.RENDER_EXTERNAL_URL ? 'https://cloud-storage-system-one.vercel.app' : 'http://localhost:5173'),
  resendApiKey: process.env.RESEND_API_KEY || '',
  fileEncryptionKey: process.env.FILE_ENCRYPTION_KEY || '',
  turnUrls: (process.env.TURN_URLS || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean),
  turnSharedSecret: process.env.TURN_SHARED_SECRET || '',
  turnKeyId: process.env.TURN_KEY_ID?.trim() || '',
  turnKeyToken: process.env.TURN_KEY_API_TOKEN?.trim() || '',
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: positiveInteger('SMTP_PORT', 587),
    secure: process.env.SMTP_SECURE
      ? process.env.SMTP_SECURE.toLowerCase() === 'true'
      : Number(process.env.SMTP_PORT) === 465,
    user: process.env.SMTP_USER || '',
    password: process.env.SMTP_PASSWORD || '',
    from: process.env.SMTP_FROM || ''
  },
  firebase: {
    serviceAccountPath: process.env.FIREBASE_SERVICE_ACCOUNT_PATH,
    serviceAccountJson: process.env.FIREBASE_SERVICE_ACCOUNT_JSON,
    projectId: process.env.FIREBASE_PROJECT_ID,
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
    privateKey: process.env.FIREBASE_PRIVATE_KEY
  },
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    apiKey: process.env.CLOUDINARY_API_KEY,
    apiSecret: process.env.CLOUDINARY_API_SECRET
  }
};
