'use strict';
const { contextBridge, ipcRenderer } = require('electron');

// Keep in sync with src/main/ipc/channels.js (a sandboxed preload cannot import ESM).
const CHANNELS = {
  ENV_STATUS: 'env:status',
  SUBJECTS_LIST: 'subjects:list',
  SUBJECTS_SCAN: 'subjects:scan',
  RUN_START: 'run:start',
  PATH_OPEN: 'path:open',
  RUN_EVENT: 'run:event',
};

contextBridge.exposeInMainWorld('notefall', {
  getEnvStatus: () => ipcRenderer.invoke(CHANNELS.ENV_STATUS),
  listSubjects: (options) => ipcRenderer.invoke(CHANNELS.SUBJECTS_LIST, options || {}),
  scanSubjects: (options) => ipcRenderer.invoke(CHANNELS.SUBJECTS_SCAN, options || {}),
  startRun: (options) => ipcRenderer.invoke(CHANNELS.RUN_START, options || {}),
  openPath: (targetPath) => ipcRenderer.invoke(CHANNELS.PATH_OPEN, targetPath),
  onEvent: (handler) => {
    const listener = (_event, payload) => handler(payload);
    ipcRenderer.on(CHANNELS.RUN_EVENT, listener);
    return () => ipcRenderer.removeListener(CHANNELS.RUN_EVENT, listener);
  },
});
