import dotenv from 'dotenv';

dotenv.config();

function readEnv(name, fallback = '') {
  const value = process.env[name];
  if (typeof value === 'string' && value.trim()) {
    return value.trim();
  }
  return fallback;
}

const BASE_URL = readEnv('BASE_URL', 'https://tufportal.com/login');
const EMAIL = readEnv('EMAIL');
const PASSWORD = readEnv('PASSWORD');

if (!EMAIL || !PASSWORD) {
  throw new Error('Missing EMAIL or PASSWORD in .env');
}

export const CONFIG = {
  BASE_URL,
  EMAIL,
  PASSWORD,

  DOWNLOAD_PATH: readEnv('DOWNLOAD_PATH', './lms-bot/downloads'),
  STATE_PATH: readEnv('STATE_PATH', './lms-bot/download-state.json'),
  SECTION_FOLDER_PREFIX: readEnv('SECTION_FOLDER_PREFIX', 'section'),

  COURSE_INDEX: Number.parseInt(readEnv('COURSE_INDEX', '4'), 10),
};