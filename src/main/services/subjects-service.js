import { getEnvStatus, reloadEnv } from '../config/env-status.js';
import { errorMessage } from '../utils/errors.js';
import { withTimeout } from '../utils/with-timeout.js';
import { importBotModule } from './lms-loader.js';
import { jobState } from './job-state.js';
import { sendUiEvent } from './ui-events.js';

const LOGIN_TIMEOUT_MS = 60_000;
const LIST_TIMEOUT_MS = 45_000;
const SCAN_TIMEOUT_MS = 120_000;

function missingEnvError() {
  reloadEnv();
  const { missing } = getEnvStatus();
  return missing.length ? `Missing required .env values: ${missing.join(', ')}` : null;
}

export async function listSubjects(options = {}) {
  sendUiEvent({ type: 'subjects-load-started' });

  const envError = missingEnvError();
  if (envError) {
    sendUiEvent({ type: 'subjects-load-failed', error: envError });
    return { ok: false, error: envError };
  }

  let browser;
  let context;
  try {
    const { chromium } = await import('playwright');
    const { CONFIG } = await importBotModule('config');
    const { SELECTORS } = await importBotModule('selectors');
    const { login, listCourses } = await importBotModule('utils');

    browser = await chromium.launch({ headless: Boolean(options.headless ?? true) });
    context = await browser.newContext();
    const page = await context.newPage();

    sendUiEvent({ type: 'subjects-load-progress', step: 'login-started' });
    await withTimeout(login(page, CONFIG, SELECTORS), LOGIN_TIMEOUT_MS, 'Login timed out while loading subjects.');
    sendUiEvent({ type: 'subjects-load-progress', step: 'login-success' });

    sendUiEvent({ type: 'subjects-load-progress', step: 'courses-fetch-started' });
    const subjects = await withTimeout(
      listCourses(page, SELECTORS),
      LIST_TIMEOUT_MS,
      'Loading the subject list timed out. Check selectors or your network.',
    );

    sendUiEvent({ type: 'subjects-list-ready', subjects });
    sendUiEvent({ type: 'subjects-load-success', count: subjects.length });
    return { ok: true, subjects };
  } catch (err) {
    const error = errorMessage(err, 'Could not load subjects');
    sendUiEvent({ type: 'subjects-load-failed', error });
    return { ok: false, error };
  } finally {
    await context?.close().catch(() => {});
    await browser?.close().catch(() => {});
  }
}

export async function scanCourses(options = {}) {
  if (jobState.running) return { ok: false, error: 'Cannot scan while a download is active.' };
  if (jobState.scanning) return { ok: false, error: 'A scan is already in progress.' };

  const envError = missingEnvError();
  if (envError) return { ok: false, error: envError };

  const courseIndexes = (Array.isArray(options.courseIndexes) ? options.courseIndexes : [])
    .map((v) => Number.parseInt(String(v), 10))
    .filter(Number.isInteger);
  if (!courseIndexes.length) return { ok: false, error: 'No courses were provided to scan.' };

  const total = courseIndexes.length;
  const semester = options.semester || '';

  jobState.setScanning(true);
  sendUiEvent({ type: 'subjects-scan-started', total, semester });

  try {
    const { getCourseLectureStatus } = await importBotModule('downloader');

    for (const [i, courseIndex] of courseIndexes.entries()) {
      const base = { type: 'subjects-scan-progress', courseIndex, position: i + 1, total };
      sendUiEvent({ ...base, stage: 'started' });

      try {
        const status = await withTimeout(
          getCourseLectureStatus({ courseIndex, headless: Boolean(options.headless ?? true) }),
          SCAN_TIMEOUT_MS,
          `Status scan timed out for course ${courseIndex}.`,
        );
        sendUiEvent({
          ...base,
          stage: 'done',
          missingCount: status.missingCount,
          upToDateCount: status.upToDateCount,
          notYetAvailableCount: status.notYetAvailableCount,
        });
      } catch (scanErr) {
        sendUiEvent({ ...base, stage: 'failed', error: errorMessage(scanErr, 'Unknown scan error') });
      }
    }

    sendUiEvent({ type: 'subjects-scan-finished', total, semester });
    return { ok: true };
  } catch (err) {
    sendUiEvent({ type: 'subjects-scan-finished', total, semester });
    return { ok: false, error: errorMessage(err, 'Scan failed') };
  } finally {
    jobState.setScanning(false);
  }
}
