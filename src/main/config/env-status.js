import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { WORKSPACE_ROOT } from '../paths.js';

const REQUIRED_KEYS = ['EMAIL', 'PASSWORD'];
const DEFAULT_DOWNLOAD_PATH = './lms-bot/downloads';

const ENV_KEYS = ['BASE_URL', 'EMAIL', 'PASSWORD', 'DOWNLOAD_PATH', 'STATE_PATH', 'INCLUDE_FUTURE_LECTURES', 'COURSE_INDEX'];

function readEnvFile() {
  const envPath = path.join(WORKSPACE_ROOT, '.env');
  if (!fs.existsSync(envPath)) return {};
  // Same parser the bot uses, so quotes and comments behave identically.
  return dotenv.parse(fs.readFileSync(envPath));
}

/**
 * Re-applies .env to process.env, overriding stale values and clearing keys
 * that were removed. Call before every job so edits apply without a restart.
 */
export function reloadEnv() {
  const values = readEnvFile();
  for (const key of ENV_KEYS) {
    if (typeof values[key] === 'string' && values[key].trim() !== '') process.env[key] = values[key];
    else delete process.env[key];
  }
}

/**
 * Reads the project's .env and returns a renderer-safe summary.
 * Secrets are never returned, only whether they are set.
 */
export function getEnvStatus() {
  const envPath = path.join(WORKSPACE_ROOT, '.env');
  const exists = fs.existsSync(envPath);
  const values = readEnvFile();
  const missing = REQUIRED_KEYS.filter((key) => !String(values[key] || '').trim());

  return {
    envPath,
    exists,
    missing,
    values: {
      BASE_URL: values.BASE_URL || '',
      DOWNLOAD_PATH: values.DOWNLOAD_PATH || DEFAULT_DOWNLOAD_PATH,
      COURSE_INDEX: values.COURSE_INDEX || '4',
      INCLUDE_FUTURE_LECTURES: /^(1|true|yes|on)$/i.test(values.INCLUDE_FUTURE_LECTURES || ''),
      EMAIL_SET: Boolean(values.EMAIL),
      PASSWORD_SET: Boolean(values.PASSWORD),
    },
  };
}

/** Absolute download root, used to restrict which folders the UI may open. */
export function getDownloadRoot() {
  const { values } = getEnvStatus();
  return path.resolve(WORKSPACE_ROOT, values.DOWNLOAD_PATH);
}
