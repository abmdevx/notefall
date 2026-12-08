import { normalizeSubjects } from '../actions/subject-actions.js';
import { plural } from '../utils/format.js';

/**
 * Maps events streamed from the main process (and the LMS engine) onto
 * state changes and activity-log lines. One handler per event type.
 */
export function createEventHandler({ store, actions }) {
  const { ui, subjects } = actions;
  const patchRun = (patch) => store.set((s) => ({ run: { ...s.run, ...patch } }));

  const handlers = {
    'ui-run-starting': () => ui.log('Preparing download run…'),

    'subjects-load-started': () => ui.setStatus('Connecting to the LMS…', 'busy'),
    'subjects-load-progress': (e) => {
      const steps = {
        'login-started': ['Signing in…', 'Signing in to the LMS'],
        'login-success': ['Signed in. Loading courses…', 'Signed in successfully'],
        'courses-fetch-started': ['Reading course list…', 'Reading the course list'],
      };
      const [status, line] = steps[e.step] || [];
      if (status) { ui.setStatus(status, 'busy'); ui.log(line); }
    },
    'subjects-list-ready': (e) => store.set({ subjects: normalizeSubjects(e.subjects), subjectsLoaded: true }),
    'subjects-load-success': (e) => ui.log(`Found ${plural(e.count || 0, 'subject')}`, 'success'),
    'subjects-load-failed': (e) => ui.log(`Sync failed: ${e.error || 'Unknown error'}`, 'error'),

    'subjects-scan-started': (e) => store.set((s) => ({ scan: { ...s.scan, total: e.total || s.scan.total } })),
    'subjects-scan-progress': (e) => {
      store.set((s) => ({ scan: { ...s.scan, position: e.stage === 'started' ? (e.position || 1) - 1 : e.position || 0, total: e.total || s.scan.total } }));
      if (e.stage === 'started') subjects.patchSubject(e.courseIndex, { scanState: 'pending' });
      if (e.stage === 'done') {
        subjects.patchSubject(e.courseIndex, {
          scanState: 'done',
          missingCount: e.missingCount || 0,
          upToDateCount: e.upToDateCount || 0,
          notYetAvailableCount: e.notYetAvailableCount || 0,
        });
        ui.log(`Scanned ${e.position}/${e.total}: ${e.missingCount || 0} missing, ${e.upToDateCount || 0} up to date`, 'success');
      }
      if (e.stage === 'failed') {
        subjects.patchSubject(e.courseIndex, { scanState: 'failed' });
        ui.log(`Scan failed for course ${e.courseIndex}: ${e.error || 'Unknown error'}`, 'warn');
      }
    },
    'subjects-scan-finished': (e) => {
      const label = e.semester || 'selection';
      store.set((s) => ({ scan: { ...s.scan, position: s.scan.total } }));
      ui.setStatus(`Scan complete: ${label}`, 'ready');
      ui.log(`Scan complete for ${label}`, 'success');
      ui.toast(`Scan complete: ${label}`, 'success');
    },

    'run-started': (e) => ui.log(`Run started (course ${e.courseIndex})`),
    'login-started': () => ui.setStatus('Signing in…', 'busy'),
    'login-success': () => ui.log('Signed in', 'success'),
    'subject-selected': (e) => {
      patchRun({ subject: e.subjectFolderName || '', path: e.subjectDownloadDir || '' });
      ui.log(`Subject: ${e.subjectFolderName}`);
    },
    'sections-detected': (e) => {
      patchRun({ sections: e.count || 0 });
      ui.log(`Lecture table has ${plural(e.count || 0, 'page')}`);
    },
    'lecture-moved': (e) => ui.log(`Filed ${e.lectureTitle} into week ${e.week}`),
    'lectures-scheduled': (e) => {
      const items = e.items || [];
      ui.log(`${plural(items.length, 'lecture')} dated in the future, not fetched yet. Enable INCLUDE_FUTURE_LECTURES to fetch them.`, 'warn');
      for (const item of items.slice(0, 8)) ui.log(`Week ${item.week} · ${item.title} · ${item.date}`, 'warn');
    },
    'week-queued': (e) => {
      if (Number.isInteger(e.upToDateCount) && e.upToDateCount > 0) {
        store.set((s) => ({ run: { ...s.run, upToDate: s.run.upToDate + e.upToDateCount } }));
      }
    },
    'lecture-downloaded': (e) => {
      store.set((s) => ({ run: { ...s.run, downloaded: Number(e.totalDownloaded || s.run.downloaded + 1) } }));
      ui.log(`Saved: ${e.lectureTitle}`, 'success');
    },
    'lecture-skipped': (e) => {
      store.set((s) => ({ run: { ...s.run, skipped: s.run.skipped + 1 } }));
      ui.log(`Skipped: ${e.lectureTitle}`, 'warn');
    },
    'run-failed': (e) => {
      ui.setStatus(`Run failed: ${e.error || 'Unknown error'}`, 'error');
      ui.log(`Run failed: ${e.error || 'Unknown error'}`, 'error');
      ui.toast(`Run failed: ${e.error || 'Unknown error'}`, 'error');
    },
    'run-finished': (e) => {
      const downloaded = e.totalDownloaded || 0;
      const upToDate = e.totalUpToDate || 0;
      const moved = e.totalMoved || 0;
      const message = downloaded === 0 && upToDate > 0
        ? `Already up to date (${plural(upToDate, 'lecture')})${moved ? `, ${plural(moved, 'file')} re-filed` : ''}`
        : `Saved ${plural(downloaded, 'file')}. ${upToDate} up to date${moved ? `, ${moved} re-filed` : ''}.`;
      ui.setStatus(message, 'ready');
      ui.log(`Run finished. ${message}`, 'success');
      ui.toast(message, 'success');
    },
    'ui-run-ended': () => ui.setBusy({ running: false }),
  };



  return (event) => {
    if (!event?.type) return;
    handlers[event.type]?.(event);
  };
}
