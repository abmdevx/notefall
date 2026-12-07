import path from 'node:path';
import { shell } from 'electron';
import { getDownloadRoot } from '../config/env-status.js';

/** Opens a folder, but only inside the configured downloads directory. */
export async function openDownloadFolder(targetPath) {
  if (!targetPath || typeof targetPath !== 'string') {
    return { ok: false, error: 'A folder path is required.' };
  }

  const root = getDownloadRoot();
  const resolved = path.resolve(targetPath);
  const relative = path.relative(root, resolved);
  const inside = relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
  if (!inside) return { ok: false, error: 'That folder is outside your downloads directory.' };

  const failure = await shell.openPath(resolved);
  return failure ? { ok: false, error: failure } : { ok: true };
}
