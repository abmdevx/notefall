import { h } from '../utils/dom.js';
import { plural } from '../utils/format.js';
import { Button } from './button.js';
import { SubjectRow } from './subject-row.js';

export function SemesterGroup({ name, subjects, locked, activeIndex, onScan, onFetch }) {
  const indexes = subjects.map((s) => s.index);
  return h('section', { class: 'semester' },
    h('div', { class: 'semester__head' },
      h('h2', { class: 'semester__title' }, name),
      h('span', { class: 'semester__count' }, plural(subjects.length, 'subject')),
      h('span', { class: 'spacer' }),
      Button({ label: 'Scan semester', iconName: 'scan', size: 'sm', disabled: locked, onClick: () => onScan(name, indexes) }),
    ),
    h('div', { class: 'table', role: 'table' },
      h('div', { class: 'table__head', role: 'row' }, h('span', {}, 'Subject'), h('span', {}, 'Status'), h('span', {}, 'Actions')),
      subjects.map((subject) => SubjectRow({ subject, locked, active: subject.index === activeIndex, semesterLabel: name, onScan, onFetch })),
    ),
  );
}

/** Groups subjects by semester, newest semester first. */
export function groupBySemester(subjects) {
  const groups = new Map();
  for (const subject of subjects) {
    const key = subject.semester || 'Unassigned';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(subject);
  }
  const rank = (list) => (Number.isInteger(list[0]?.semesterNumber) ? list[0].semesterNumber : -1);
  return [...groups.entries()].sort((a, b) => rank(b[1]) - rank(a[1]) || String(a[0]).localeCompare(String(b[0])));
}
