/** Process-wide guards so only one long job runs at a time. */
const state = { running: false, scanning: false };

export const jobState = {
  get running() { return state.running; },
  get scanning() { return state.scanning; },
  setRunning(value) { state.running = Boolean(value); },
  setScanning(value) { state.scanning = Boolean(value); },
};
