import { app, BrowserWindow, ipcMain, shell } from 'electron';
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const workspaceRoot = path.resolve(__dirname, '..');

let mainWindow = null;
let running = false;
let scanRunning = false;

function sendUiEvent(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('run:event', payload);
  }
}

function withTimeout(promise, timeoutMs, message) {
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      setTimeout(() => reject(new Error(message)), timeoutMs);
    }),
  ]);
}

function parseEnvStatus() {
  const envPath = path.join(workspaceRoot, '.env');
  const values = {};

  if (fs.existsSync(envPath)) {
    const raw = fs.readFileSync(envPath, 'utf-8');
    for (const line of raw.split(/\r?\n/)) {
      const clean = line.trim();
      if (!clean || clean.startsWith('#')) {
        continue;
      }

      const idx = clean.indexOf('=');
      if (idx < 0) {
        continue;
      }

      const key = clean.slice(0, idx).trim();
      const val = clean.slice(idx + 1).trim();
      values[key] = val;
    }
  }

  const required = ['EMAIL', 'PASSWORD'];
  const missing = required.filter((key) => !String(values[key] || '').trim());

  return {
    envPath,
    exists: fs.existsSync(envPath),
    missing,
    values: {
      BASE_URL: values.BASE_URL || '',
      DOWNLOAD_PATH: values.DOWNLOAD_PATH || './lms-bot/downloads',
      COURSE_INDEX: values.COURSE_INDEX || '4',
      SECTION_FOLDER_PREFIX: values.SECTION_FOLDER_PREFIX || 'section',
      EMAIL_SET: Boolean(values.EMAIL),
      PASSWORD_SET: Boolean(values.PASSWORD),
    },
  };
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 860,
    minWidth: 980,
    minHeight: 700,
    backgroundColor: '#f5efe6',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.loadFile(path.join(__dirname, 'index.html'));
}

ipcMain.handle('env:status', async () => parseEnvStatus());

ipcMain.handle('run:start', async (_event, options = {}) => {
  if (running) {
    return { ok: false, error: 'A run is already in progress.' };
  }

  const envStatus = parseEnvStatus();
  if (envStatus.missing.length > 0) {
    return { ok: false, error: `Missing required env values: ${envStatus.missing.join(', ')}` };
  }

  running = true;
  const sendEvent = (payload) => sendUiEvent(payload);

  sendEvent({ type: 'ui-run-starting', at: new Date().toISOString() });

  try {
    const modulePath = path.join(workspaceRoot, 'lms-bot', 'downloader.js');
    const { runDownloader } = await import(pathToFileURL(modulePath).href);

    const selectedCourseIndex = Number.parseInt(String(options.courseIndex ?? ''), 10);
    const hasCustomCourseIndex = Number.isInteger(selectedCourseIndex);

    const result = await runDownloader({
      onEvent: sendEvent,
      headless: Boolean(options.headless),
      courseIndex: hasCustomCourseIndex ? selectedCourseIndex : undefined,
    });

    return { ok: true, result };
  } catch (err) {
    return {
      ok: false,
      error: String(err?.message || err || 'Unknown run error'),
    };
  } finally {
    running = false;
    sendEvent({ type: 'ui-run-ended', at: new Date().toISOString() });
  }
});

ipcMain.handle('subjects:list', async (_event, options = {}) => {
  sendUiEvent({ type: 'subjects-load-started', at: new Date().toISOString() });

  const envStatus = parseEnvStatus();
  if (envStatus.missing.length > 0) {
    sendUiEvent({
      type: 'subjects-load-failed',
      at: new Date().toISOString(),
      error: `Missing required env values: ${envStatus.missing.join(', ')}`,
    });
    return { ok: false, error: `Missing required env values: ${envStatus.missing.join(', ')}` };
  }

  const configPath = path.join(workspaceRoot, 'lms-bot', 'config.js');
  const selectorsPath = path.join(workspaceRoot, 'lms-bot', 'selectors.js');
  const utilsPath = path.join(workspaceRoot, 'lms-bot', 'utils.js');

  const { chromium } = await import('playwright');
  const { CONFIG } = await import(pathToFileURL(configPath).href);
  const { SELECTORS } = await import(pathToFileURL(selectorsPath).href);
  const { login, listCourses } = await import(pathToFileURL(utilsPath).href);

  const browser = await chromium.launch({ headless: Boolean(options.headless ?? true) });
  const context = await browser.newContext();
  const page = await context.newPage();

  try {
    sendUiEvent({ type: 'subjects-load-progress', at: new Date().toISOString(), step: 'login-started' });
    await withTimeout(
      login(page, CONFIG, SELECTORS),
      60000,
      'Login timed out while loading subjects.'
    );
    sendUiEvent({ type: 'subjects-load-progress', at: new Date().toISOString(), step: 'login-success' });

    sendUiEvent({ type: 'subjects-load-progress', at: new Date().toISOString(), step: 'courses-fetch-started' });
    const subjects = await withTimeout(
      listCourses(page, SELECTORS),
      45000,
      'Loading subject list timed out. Check selectors/network.'
    );
    sendUiEvent({
      type: 'subjects-list-ready',
      at: new Date().toISOString(),
      subjects,
    });

    sendUiEvent({
      type: 'subjects-load-success',
      at: new Date().toISOString(),
      count: subjects.length,
    });

    return { ok: true, subjects };
  } catch (err) {
    sendUiEvent({
      type: 'subjects-load-failed',
      at: new Date().toISOString(),
      error: String(err?.message || err || 'Could not load subjects'),
    });
    return {
      ok: false,
      error: String(err?.message || err || 'Could not load subjects'),
    };
  } finally {
    await context.close();
    await browser.close();
  }
});

ipcMain.handle('subjects:scan-semester', async (_event, options = {}) => {
  if (running) {
    return { ok: false, error: 'Cannot scan while a download run is active.' };
  }
  if (scanRunning) {
    return { ok: false, error: 'A semester scan is already in progress.' };
  }

  const envStatus = parseEnvStatus();
  if (envStatus.missing.length > 0) {
    return { ok: false, error: `Missing required env values: ${envStatus.missing.join(', ')}` };
  }

  const courseIndexes = Array.isArray(options.courseIndexes)
    ? options.courseIndexes
      .map((v) => Number.parseInt(String(v), 10))
      .filter((v) => Number.isInteger(v))
    : [];

  if (!courseIndexes.length) {
    return { ok: false, error: 'No course indexes provided for semester scan.' };
  }

  scanRunning = true;
  sendUiEvent({
    type: 'subjects-scan-started',
    at: new Date().toISOString(),
    total: courseIndexes.length,
    semester: options.semester || '',
  });

  try {
    const downloaderPath = path.join(workspaceRoot, 'lms-bot', 'downloader.js');
    const { getCourseLectureStatus } = await import(pathToFileURL(downloaderPath).href);

    for (let i = 0; i < courseIndexes.length; i += 1) {
      const courseIndex = courseIndexes[i];
      sendUiEvent({
        type: 'subjects-scan-progress',
        at: new Date().toISOString(),
        courseIndex,
        position: i + 1,
        total: courseIndexes.length,
        stage: 'started',
      });

      try {
        const status = await withTimeout(
          getCourseLectureStatus({
            courseIndex,
            headless: Boolean(options.headless ?? true),
          }),
          120000,
          `Status scan timed out for course index ${courseIndex}.`
        );

        sendUiEvent({
          type: 'subjects-scan-progress',
          at: new Date().toISOString(),
          courseIndex,
          position: i + 1,
          total: courseIndexes.length,
          stage: 'done',
          missingCount: status.missingCount,
          upToDateCount: status.upToDateCount,
          notYetAvailableCount: status.notYetAvailableCount,
        });
      } catch (scanErr) {
        sendUiEvent({
          type: 'subjects-scan-progress',
          at: new Date().toISOString(),
          courseIndex,
          position: i + 1,
          total: courseIndexes.length,
          stage: 'failed',
          error: String(scanErr?.message || scanErr || 'Unknown scan error'),
        });
      }
    }

    sendUiEvent({
      type: 'subjects-scan-finished',
      at: new Date().toISOString(),
      total: courseIndexes.length,
      semester: options.semester || '',
    });

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: String(err?.message || err || 'Semester scan failed'),
    };
  } finally {
    scanRunning = false;
  }
});

ipcMain.handle('path:open', async (_event, targetPath) => {
  if (!targetPath) {
    return { ok: false, error: 'Path is required.' };
  }

  const result = await shell.openPath(targetPath);
  if (result) {
    return { ok: false, error: result };
  }

  return { ok: true };
});

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
