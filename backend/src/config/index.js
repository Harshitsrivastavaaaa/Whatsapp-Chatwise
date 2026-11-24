const path = require('path');

const ROOT_DIR = path.join(__dirname, '..', '..', '..');
const STORAGE_DIR = process.env.STORAGE_DIR || path.join(ROOT_DIR, 'storage');
const DATA_DIR = process.env.DATA_DIR || path.join(STORAGE_DIR, 'data');

module.exports = {
  PORT: process.env.PORT || 3000,
  // The dashboard has no login, so by default only this computer can reach it
  HOST: process.env.HOST || '127.0.0.1',
  OLLAMA_URL: process.env.OLLAMA_URL || 'http://127.0.0.1:11434',
  ROOT_DIR,
  FRONTEND_DIR: path.join(ROOT_DIR, 'frontend'),
  STORAGE_DIR,
  DATA_DIR,
  UPLOADS_DIR: process.env.DATA_DIR ? path.join(DATA_DIR, 'uploads') : path.join(STORAGE_DIR, 'uploads'),
  SESSION_DIR: path.join(STORAGE_DIR, 'whatsapp-session'),
  MODELS_DIR: process.env.STUDIO_MODELS_DIR || path.join(ROOT_DIR, 'models')
};
