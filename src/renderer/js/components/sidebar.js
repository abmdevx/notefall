import { h } from '../utils/dom.js';
import { icon } from '../utils/icons.js';

const NAV = [
  { id: 'library', label: 'Library', iconName: 'library' },
  { id: 'activity', label: 'Activity', iconName: 'activity' },
  { id: 'settings', label: 'Settings', iconName: 'settings' },
];

export function Sidebar({ onNavigate }) {
  const badges = {};
  const items = NAV.map((item) => {
    badges[item.id] = h('span', { class: 'nav__badge', hidden: true });
    return h('button', { type: 'button', class: 'nav__item', dataset: { view: item.id }, onClick: () => onNavigate(item.id) },
      icon(item.iconName), item.label, badges[item.id]);
  });

  const dot = h('span', { class: 'session__dot' });
  const title = h('div', { class: 'session__title' });
  const sub = h('div', { class: 'session__sub' });

  const el = h('aside', { class: 'sidebar' },
    h('div', { class: 'brand' },
      h('img', { class: 'brand__mark', src: './assets/logo.svg', alt: 'Notefall logo' }),
      h('div', {}, h('div', { class: 'brand__name' }, 'Notefall'), h('div', { class: 'brand__tag' }, 'Lecture notes, delivered.')),
    ),
    h('nav', { class: 'nav', 'aria-label': 'Main' }, h('div', { class: 'nav__label' }, 'Workspace'), items),
    h('div', { class: 'sidebar__footer' },
      h('div', { class: 'session' }, dot, h('div', { class: 'session__text' }, title, sub)),
    ),
  );

  function update(state) {
    for (const item of items) item.toggleAttribute('aria-current', false);
    for (const item of items) {
      if (item.dataset.view === state.view) item.setAttribute('aria-current', 'page');
      else item.removeAttribute('aria-current');
    }

    const busy = Object.values(state.busy).some(Boolean);
    setBadge(badges.library, state.subjects.length ? String(state.subjects.length) : '');
    setBadge(badges.activity, busy ? 'Live' : '', busy);

    const toneMap = { ready: 'ready', busy: 'busy', error: 'error' };
    dot.dataset.tone = toneMap[state.status.tone] || 'ready';
    title.textContent = busy ? 'Working' : state.status.tone === 'error' ? 'Needs attention' : 'Idle';
    sub.textContent = state.status.text;
    sub.title = state.status.text;
  }

  return { el, update };
}

function setBadge(el, text, live = false) {
  el.hidden = !text;
  el.textContent = text;
  el.classList.toggle('nav__badge--live', live);
}
