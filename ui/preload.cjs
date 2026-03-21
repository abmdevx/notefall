const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('botApi', {
  getEnvStatus: () => ipcRenderer.invoke('env:status'),
  listSubjects: (options) => ipcRenderer.invoke('subjects:list', options || {}),
  scanSemester: (options) => ipcRenderer.invoke('subjects:scan-semester', options || {}),
  startRun: (options) => ipcRenderer.invoke('run:start', options || {}),
  openPath: (targetPath) => ipcRenderer.invoke('path:open', targetPath),
  onRunEvent: (handler) => {
    const listener = (_event, payload) => handler(payload);
    ipcRenderer.on('run:event', listener);
    return () => ipcRenderer.removeListener('run:event', listener);
  },
});
