import { h } from '../utils/dom.js';
import { Badge } from '../components/badge.js';
import { Button } from '../components/button.js';
import { LogList } from '../components/log-list.js';
import { Progress } from '../components/progress.js';
import { Segmented } from '../components/segmented.js';

const LOG_FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'warn', label: 'Warnings' },
  { value: 'error', label: 'Errors' },
];

function Metric(label) {
  const value = h('div', { class: 'metric__value' }, '0');
  return { el: h('div', { class: 'metric' }, h('div', { class: 'metric__label' }, label), value), set: (v) => { value.textContent = String(v); } };
}

export function ActivityView({ actions }) {
  const title = h('h2', { class: 'run-hero__title' });
  const sub = h('p', { class: 'run-hero__sub' });
  const badgeSlot = h('span');
  const progress = Progress();
  const metrics = { sections: Metric('Table pages'), downloaded: Metric('Downloaded'), upToDate: Metric('Up to date'), skipped: Metric('Skipped') };
  const pathText = h('span');
  const openSlot = h('span');
  const pathRow = h('div', { class: 'run-hero__path' }, pathText, openSlot);
  const log = LogList();
  const segmented = Segmented({ options: LOG_FILTERS, value: 'all', label: 'Filter activity', onChange: actions.ui.setLogFilter });
  const clearSlot = h('span');

  const el = h('section', { class: 'view' },
    h('div', { class: 'card run-hero' },
      h('div', { class: 'row' }, h('div', {}, title, sub), h('span', { class: 'spacer' }), badgeSlot),
      progress.el,
      h('div', { class: 'metrics' }, Object.values(metrics).map((m) => m.el)),
      pathRow,
    ),
    h('div', { class: 'stack' },
      h('div', { class: 'section-head' }, h('h2', {}, 'Activity log'), h('div', { class: 'row' }, segmented.el, clearSlot)),
      log.el,
    ),
  );

  function update(state) {
    const { busy, run, scan } = state;
    const mode = busy.running || busy.loading ? 'indeterminate' : busy.scanning ? 'determinate' : 'idle';
    progress.update({ mode, value: scan.total ? scan.position / scan.total : 0 });

    if (busy.running) {
      title.textContent = `Fetching ${run.subject || 'lectures'}`;
      sub.textContent = 'Lectures are saved into section and week folders.';
      badgeSlot.replaceChildren(Badge({ text: 'Downloading', tone: 'info', iconName: 'loader', busy: true }));
    } else if (busy.scanning) {
      title.textContent = `Scanning ${scan.label || 'subjects'}`;
      sub.textContent = `${scan.position} of ${scan.total} subjects checked. Nothing is downloaded during a scan.`;
      badgeSlot.replaceChildren(Badge({ text: 'Scanning', tone: 'info', iconName: 'loader', busy: true }));
    } else if (busy.loading) {
      title.textContent = 'Syncing subjects';
      sub.textContent = 'Signing in and reading your course list.';
      badgeSlot.replaceChildren(Badge({ text: 'Syncing', tone: 'info', iconName: 'loader', busy: true }));
    } else {
      title.textContent = run.subject ? `Last run: ${run.subject}` : 'No active job';
      sub.textContent = run.subject ? 'Finished. Open the folder to see your files.' : 'Start a scan or fetch from the Library to see live progress here.';
      badgeSlot.replaceChildren(Badge({ text: 'Idle', iconName: 'clock' }));
    }

    metrics.sections.set(run.sections);
    metrics.downloaded.set(run.downloaded);
    metrics.upToDate.set(run.upToDate);
    metrics.skipped.set(run.skipped);

    pathRow.hidden = !run.path;
    pathText.textContent = run.path;
    pathText.title = run.path;
    openSlot.replaceChildren(Button({ label: 'Open folder', iconName: 'folder', size: 'sm', onClick: () => actions.openFolder(run.path) }));

    segmented.update(state.logFilter);
    log.update(state.logs, state.logFilter);
    clearSlot.replaceChildren(Button({ label: 'Clear', iconName: 'trash', size: 'sm', variant: 'ghost', disabled: !state.logs.length, onClick: actions.ui.clearLogs }));
  }

  return { el, update };
}
