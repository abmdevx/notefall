import { h } from '../utils/dom.js';
import { Button } from './button.js';

function Status({ scanState, missingCount, upToDateCount }) {
  const make = (cls, text) => h('span', { class: `status ${cls}`.trim() }, text);
  switch (scanState) {
    case 'pending': return make('status--pending', 'Checking…');
    case 'failed': return make('status--fail', 'Status unavailable');
    case 'done':
      return missingCount > 0
        ? make('status--warn', `${missingCount} new to fetch`)
        : make('status--ok', `Up to date · ${upToDateCount}`);
    default: return make('', 'Not scanned');
  }
}

export function SubjectRow({ subject, locked, active, semesterLabel, onScan, onFetch }) {
  return h('div', { class: `subject${active ? ' is-active' : ''}`, role: 'row' },
    h('div', {},
      h('div', { class: 'subject__title' }, subject.title),
      h('div', { class: 'subject__meta' }, [subject.courseCode, `#${subject.index}`].filter(Boolean).join(' · ')),
    ),
    Status(subject),
    h('div', { class: 'subject__actions' },
      Button({ label: 'Scan', size: 'sm', disabled: locked, onClick: () => onScan(`${semesterLabel} / ${subject.title}`, [subject.index]) }),
      Button({ label: 'Fetch', iconName: 'download', size: 'sm', variant: 'primary', disabled: locked, onClick: () => onFetch(subject.index) }),
    ),
  );
}
