import { h } from '../utils/dom.js';
import { resolveTheme } from '../utils/theme.js';
import { Button } from './button.js';
import { Toggle } from './toggle.js';

const TITLES = {
  library: ['Library', 'Your subjects, semester by semester.'],
  activity: ['Activity', 'Live progress and history.'],
  settings: ['Settings', 'Appearance, behaviour and environment.'],
};

export function Topbar({ actions }) {
  const title = h('h1', { class: 'topbar__title' });
  const sub = h('p', { class: 'topbar__sub' });
  const headless = Toggle({ label: 'Headless', checked: false, onChange: actions.ui.setHeadless });
  const syncSlot = h('span');
  const themeSlot = h('span');

  const el = h('header', { class: 'topbar' }, h('div', {}, title, sub), h('div', { class: 'topbar__actions' }, headless.el, themeSlot, syncSlot));

  function update(state) {
    const [t, s] = TITLES[state.view] || TITLES.library;
    title.textContent = t;
    sub.textContent = s;

    const busy = Object.values(state.busy).some(Boolean);
    const dark = resolveTheme(state.theme) === 'dark';
    themeSlot.replaceChildren(Button({
      iconName: dark ? 'sun' : 'moon',
      variant: 'ghost',
      title: dark ? 'Switch to light mode' : 'Switch to dark mode',
      onClick: () => actions.ui.setTheme(dark ? 'light' : 'dark'),
    }));
    headless.update(state.headless, busy);
    syncSlot.replaceChildren(Button({
      label: state.subjectsLoaded ? 'Re-sync subjects' : 'Sync subjects',
      iconName: 'refresh',
      variant: 'primary',
      loading: state.busy.loading,
      disabled: busy,
      onClick: actions.subjects.loadSubjects,
    }));
  }
  return { el, update };
}
