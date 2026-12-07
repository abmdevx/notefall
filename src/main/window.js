import { BrowserWindow, nativeTheme, shell } from 'electron';
import path from 'node:path';
import { APP_NAME } from './config/app-info.js';
import { APP_ICON_PATH, PRELOAD_PATH, RENDERER_DIR } from './paths.js';

let mainWindow = null;

export function getMainWindow() {
  return mainWindow;
}

export function createMainWindow() {
  mainWindow = new BrowserWindow({
    title: APP_NAME,
    width: 1280,
    height: 860,
    minWidth: 1020,
    minHeight: 700,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#09110d' : '#f5f6f2',
    icon: APP_ICON_PATH,
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once('ready-to-show', () => mainWindow?.show());
  mainWindow.on('closed', () => { mainWindow = null; });

  // Never let the app navigate away or spawn windows; send links to the OS browser.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event) => event.preventDefault());

  mainWindow.loadFile(path.join(RENDERER_DIR, 'index.html'));
  return mainWindow;
}
