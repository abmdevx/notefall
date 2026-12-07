import fs from 'node:fs';
import path from 'node:path';
import { WORKSPACE_ROOT } from '../paths.js';

const REQUIRED_KEYS = ['EMAIL', 'PASSWORD'];
const DEFAULT_DOWNLOAD_PATH = './lms-bot/downloads';

function parseEnvFile(raw) {
  const values = {};
  for (const line of raw.split(/\r?\n/)) {
    const clean = line.trim();
    if (!clean || clean.startsWith('#')) continue;
    const idx = clean.indexOf('=');
    if (idx < 0) continue;
    values[clean.slice(0, idx).trim()] = clean.slice(idx + 1).trim();
  }
  return values;
}

/**
 * Reads the project's .env and returns a renderer-safe summary.
 * Secrets are never returned, only whether they are set.
 */
export function getEnvStatus() {
  const envPath = path.join(WORKSPACE_ROOT, '.env');
  const exists = fs.existsSync(envPath);
  const values = exists ? parseEnvFile(fs.readFileSync(envPath, 'utf-8')) : {};
  const missing = REQUIRED_KEYS.filter((key) => !String(values[key] || '').trim());

  return {
    envPath,
    exists,
    missing,
    values: {
      BASE_URL: values.BASE_URL || '',
      DOWNLOAD_PATH: values.DOWNLOAD_PATH || DEFAULT_DOWNLOAD_PATH,
      COURSE_INDEX: values.COURSE_INDEX || '4',
      SECTION_FOLDER_PREFIX: values.SECTION_FOLDER_PREFIX || 'section',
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
