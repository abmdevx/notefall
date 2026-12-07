import { plural } from '../utils/format.js';

const freshScanFields = { scanState: 'idle', missingCount: 0, upToDateCount: 0, notYetAvailableCount: 0 };

export function normalizeSubjects(list) {
  return (Array.isArray(list) ? list : []).map((subject) => ({ ...subject, ...freshScanFields }));
}

export function createSubjectActions({ store, bridge, ui }) {
  const isBusy = () => Object.values(store.get().busy).some(Boolean);

  function patchSubject(index, patch) {
    store.set((s) => ({
      subjects: s.subjects.map((subject) => (subject.index === index ? { ...subject, ...patch } : subject)),
    }));
  }

  async function envBlocked() {
    // Always re-read .env so edits made while the app is open are picked up.
    const env = await bridge.getEnvStatus();
    store.set({ env });
    if (env?.missing?.length) {
      const message = `Add ${env.missing.join(' and ')} to your .env file first.`;
      ui.setStatus(message, 'error');
      ui.toast(message, 'error');
      ui.log(`Cannot continue. Missing .env values: ${env.missing.join(', ')}`, 'error');
      return true;
    }
    return false;
  }

  async function loadSubjects() {
    if (isBusy() || await envBlocked()) return;

    ui.setBusy({ loading: true });
    ui.setStatus('Syncing subjects…', 'busy');
    ui.log('Syncing subjects from the LMS…');

    try {
      const result = await bridge.listSubjects({ headless: store.get().headless });
      if (!result.ok) throw new Error(result.error || 'Could not load subjects.');

      store.set({ subjects: normalizeSubjects(result.subjects), subjectsLoaded: true });
      const message = `Synced ${plural(result.subjects.length, 'subject')}.`;
      ui.setStatus(message, 'ready');
      ui.toast(message, 'success');
    } catch (err) {
      const message = String(err?.message || err);
      store.set({ subjects: [], subjectsLoaded: true });
      ui.setStatus(message, 'error');
      ui.toast(message, 'error');
      ui.log(`Subject sync failed: ${message}`, 'error');
    } finally {
      ui.setBusy({ loading: false });
    }
  }

  async function scan(label, courseIndexes) {
    if (isBusy() || await envBlocked()) return;
    if (!courseIndexes.length) {
      ui.log(`No subjects to scan for ${label}.`, 'warn');
      return;
    }

    for (const index of courseIndexes) patchSubject(index, { scanState: 'pending' });
    store.set({ scan: { position: 0, total: courseIndexes.length, label } });
    ui.setBusy({ scanning: true });
    ui.setStatus(`Scanning ${label}…`, 'busy');
    ui.log(`Scan started for ${label} (${plural(courseIndexes.length, 'subject')}).`);

    try {
      const result = await bridge.scanSubjects({ semester: label, courseIndexes, headless: store.get().headless });
      if (!result.ok) throw new Error(result.error || 'Scan failed.');
    } catch (err) {
      const message = String(err?.message || err);
      for (const index of courseIndexes) patchSubject(index, { scanState: 'failed' });
      ui.setStatus(message, 'error');
      ui.toast(message, 'error');
      ui.log(message, 'error');
    } finally {
      ui.setBusy({ scanning: false });
    }
  }

  async function fetchLectures(courseIndex) {
    if (isBusy() || await envBlocked()) return;

    const subject = store.get().subjects.find((s) => s.index === courseIndex);
    store.set({
      run: { courseIndex, subject: subject?.title || '', path: '', sections: 0, downloaded: 0, upToDate: 0, skipped: 0 },
    });
    ui.setBusy({ running: true });
    ui.setStatus(`Fetching ${subject?.title || 'lectures'}…`, 'busy');
    ui.log(`Fetching lectures: ${subject?.title || `course ${courseIndex}`}`);
    ui.setView('activity');

    try {
      const result = await bridge.startRun({ headless: store.get().headless, courseIndex });
      if (!result.ok) throw new Error(result.error || 'Could not start the download.');
    } catch (err) {
      const message = String(err?.message || err);
      ui.setStatus(message, 'error');
      ui.toast(message, 'error');
      ui.log(message, 'error');
    } finally {
      ui.setBusy({ running: false });
    }
  }

  return { loadSubjects, scan, fetchLectures, patchSubject };
}
