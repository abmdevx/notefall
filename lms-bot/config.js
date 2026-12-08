import dotenv from 'dotenv';

dotenv.config();

function readEnv(name, fallback = '') {
  const value = process.env[name];
  if (typeof value === 'string' && value.trim()) {
    return value.trim();
  }
  return fallback;
}

function requireEnv(name) {
  const value = readEnv(name);
  if (!value) {
    throw new Error(`Missing ${name} in .env`);
  }
  return value;
}

/**
 * CONFIG is read live: every property looks at process.env at access time,
 * so edits to .env (re-applied by the Electron app before each job) take
 * effect without restarting. Nothing is cached at import time.
 */
export const CONFIG = {
  get BASE_URL() { return readEnv('BASE_URL', 'https://tufportal.com/login'); },
  get EMAIL() { return requireEnv('EMAIL'); },
  get PASSWORD() { return requireEnv('PASSWORD'); },

  get DOWNLOAD_PATH() { return readEnv('DOWNLOAD_PATH', './lms-bot/downloads'); },
  get STATE_PATH() { return readEnv('STATE_PATH', './lms-bot/download-state.json'); },

  // Lectures the LMS dates in the future are held back unless this is on.
  get INCLUDE_FUTURE_LECTURES() { return /^(1|true|yes|on)$/i.test(readEnv('INCLUDE_FUTURE_LECTURES')); },

  get COURSE_INDEX() { return Number.parseInt(readEnv('COURSE_INDEX', '4'), 10); },
};
