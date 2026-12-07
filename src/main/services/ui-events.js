import { getMainWindow } from '../window.js';

export const EVENT_CHANNEL = 'run:event';

/** Pushes a timestamped event to the renderer, if the window is still alive. */
export function sendUiEvent(payload) {
  const win = getMainWindow();
  if (win && !win.isDestroyed()) {
    win.webContents.send(EVENT_CHANNEL, { at: new Date().toISOString(), ...payload });
  }
}
