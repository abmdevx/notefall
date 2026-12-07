import { h, replace } from '../utils/dom.js';
import { icon } from '../utils/icons.js';
import { EmptyState } from '../components/empty-state.js';
import { Button } from '../components/button.js';
import { Segmented } from '../components/segmented.js';
import { groupBySemester, SemesterGroup } from '../components/semester-group.js';
import { StatCard } from '../components/stat-card.js';

const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'missing', label: 'Needs fetch' },
  { value: 'ok', label: 'Up to date' },
  { value: 'idle', label: 'Not scanned' },
];

const FILTER_TESTS = {
  all: () => true,
  missing: (s) => s.scanState === 'done' && s.missingCount > 0,
  ok: (s) => s.scanState === 'done' && s.missingCount === 0,
  idle: (s) => s.scanState === 'idle' || s.scanState === 'failed',
};

export function LibraryView({ actions }) {
  const stats = {
    subjects: StatCard({ label: 'Subjects' }),
    scanned: StatCard({ label: 'Scanned' }),
    missing: StatCard({ label: 'New lectures', tone: 'warning' }),
    upToDate: StatCard({ label: 'Lectures up to date', tone: 'success' }),
  };

  const search = h('input', { type: 'search', placeholder: 'Search subjects or codes', 'aria-label': 'Search subjects', onInput: (e) => actions.ui.setQuery(e.target.value) });
  const segmented = Segmented({ options: FILTERS, value: 'all', label: 'Filter subjects', onChange: actions.ui.setFilter });
  const list = h('div', { class: 'stack', style: 'gap:32px' });

  const el = h('section', { class: 'view' },
    h('div', { class: 'stats' }, Object.values(stats).map((s) => s.el)),
    h('div', { class: 'row row--wrap' }, h('label', { class: 'field' }, icon('search'), search), segmented.el),
    list,
  );

  function update(state) {
    const locked = Object.values(state.busy).some(Boolean);
    const scanned = state.subjects.filter((s) => s.scanState === 'done');
    stats.subjects.update(state.subjects.length);
    stats.scanned.update(`${scanned.length}/${state.subjects.length}`);
    stats.missing.update(scanned.reduce((n, s) => n + s.missingCount, 0));
    stats.upToDate.update(scanned.reduce((n, s) => n + s.upToDateCount, 0));
    segmented.update(state.filter);

    if (state.busy.loading && !state.subjects.length) {
      replace(list, h('div', { class: 'table' }, [1, 2, 3, 4].map(() => h('div', { class: 'skeleton-row' }))));
      return;
    }

    if (!state.subjects.length) {
      replace(list, EmptyState({
        title: state.subjectsLoaded ? 'No subjects found' : 'Bring your subjects in',
        text: state.subjectsLoaded
          ? 'We signed in but found no courses. Check your portal account and try again.'
          : 'Sync once to list your LMS subjects, then scan or fetch lectures per subject or semester.',
        action: Button({ label: 'Sync subjects', iconName: 'refresh', variant: 'primary', disabled: locked, onClick: actions.subjects.loadSubjects }),
      }));
      return;
    }

    const query = state.query.trim().toLowerCase();
    const visible = state.subjects.filter((s) =>
      FILTER_TESTS[state.filter](s) &&
      (!query || [s.title, s.courseCode, s.semester].some((v) => String(v || '').toLowerCase().includes(query))));

    if (!visible.length) {
      replace(list, EmptyState({ title: 'No matches', text: 'Try a different search or filter.' }));
      return;
    }

    replace(list, groupBySemester(visible).map(([name, subjects]) => SemesterGroup({
      name, subjects, locked,
      activeIndex: state.busy.running ? state.run.courseIndex : null,
      onScan: actions.subjects.scan,
      onFetch: actions.subjects.fetchLectures,
    })));
  }

  return { el, update };
}
