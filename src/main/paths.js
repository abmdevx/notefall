import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

/** Absolute path of the project root (two levels above src/main). */
export const WORKSPACE_ROOT = path.resolve(here, '..', '..');
export const LMS_BOT_DIR = path.join(WORKSPACE_ROOT, 'lms-bot');
export const RENDERER_DIR = path.join(WORKSPACE_ROOT, 'src', 'renderer');
export const PRELOAD_PATH = path.join(WORKSPACE_ROOT, 'src', 'preload', 'index.cjs');
export const APP_ICON_PATH = path.join(RENDERER_DIR, 'assets', 'icon.png');
