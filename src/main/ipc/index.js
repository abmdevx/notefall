import { ipcMain } from 'electron';
import { getEnvStatus } from '../config/env-status.js';
import { startDownloadRun } from '../services/download-service.js';
import { openDownloadFolder } from '../services/folder-service.js';
import { listSubjects, scanCourses } from '../services/subjects-service.js';
import { CHANNELS } from './channels.js';

export function registerIpcHandlers() {
  ipcMain.handle(CHANNELS.ENV_STATUS, () => getEnvStatus());
  ipcMain.handle(CHANNELS.SUBJECTS_LIST, (_e, options) => listSubjects(options || {}));
  ipcMain.handle(CHANNELS.SUBJECTS_SCAN, (_e, options) => scanCourses(options || {}));
  ipcMain.handle(CHANNELS.RUN_START, (_e, options) => startDownloadRun(options || {}));
  ipcMain.handle(CHANNELS.PATH_OPEN, (_e, targetPath) => openDownloadFolder(targetPath));
}
