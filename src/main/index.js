import { app, BrowserWindow } from 'electron';
import { APP_NAME } from './config/app-info.js';
import { registerIpcHandlers } from './ipc/index.js';
import { WORKSPACE_ROOT } from './paths.js';
import { createMainWindow } from './window.js';

// The bot engine reads .env relative to the working directory.
process.chdir(WORKSPACE_ROOT);

app.setName(APP_NAME);
if (process.platform === 'win32') app.setAppUserModelId('dev.notefall.app');

app.whenReady().then(() => {
  registerIpcHandlers();
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
