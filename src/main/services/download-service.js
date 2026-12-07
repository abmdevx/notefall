import { getEnvStatus, reloadEnv } from '../config/env-status.js';
import { errorMessage } from '../utils/errors.js';
import { importBotModule } from './lms-loader.js';
import { jobState } from './job-state.js';
import { sendUiEvent } from './ui-events.js';

export async function startDownloadRun(options = {}) {
  if (jobState.running) return { ok: false, error: 'A download is already in progress.' };
  if (jobState.scanning) return { ok: false, error: 'Wait for the running scan to finish first.' };

  const { missing } = getEnvStatus();
  if (missing.length) return { ok: false, error: `Missing required .env values: ${missing.join(', ')}` };

  reloadEnv();
  jobState.setRunning(true);
  sendUiEvent({ type: 'ui-run-starting' });

  try {
    const { runDownloader } = await importBotModule('downloader');
    const parsed = Number.parseInt(String(options.courseIndex ?? ''), 10);

    const result = await runDownloader({
      onEvent: sendUiEvent,
      headless: Boolean(options.headless),
      courseIndex: Number.isInteger(parsed) ? parsed : undefined,
    });
    return { ok: true, result };
  } catch (err) {
    return { ok: false, error: errorMessage(err, 'Unknown run error') };
  } finally {
    jobState.setRunning(false);
    sendUiEvent({ type: 'ui-run-ended' });
  }
}
