import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { LMS_BOT_DIR } from '../paths.js';

/**
 * Loads a module from /lms-bot lazily. config.js validates credentials on
 * import, so we only import the engine once the .env has been checked.
 */
export function importBotModule(name) {
  return import(pathToFileURL(path.join(LMS_BOT_DIR, `${name}.js`)).href);
}
