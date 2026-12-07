import { createSubjectActions } from './subject-actions.js';
import { createUiActions } from './ui-actions.js';

export function createActions({ store, bridge }) {
  const ui = createUiActions(store);
  const subjects = createSubjectActions({ store, bridge, ui });

  async function refreshEnv() {
    const env = await bridge.getEnvStatus();
    store.set({ env });
    if (env.missing.length) ui.log(`Missing .env values: ${env.missing.join(', ')}`, 'warn');
    return env;
  }

  async function openFolder(targetPath) {
    if (!targetPath) return;
    const result = await bridge.openPath(targetPath);
    if (!result.ok) {
      ui.log(`Could not open folder: ${result.error}`, 'error');
      ui.toast(result.error || 'Could not open folder.', 'error');
    }
  }

  return { ui, subjects, refreshEnv, openFolder };
}
