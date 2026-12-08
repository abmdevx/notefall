import { h } from '../utils/dom.js';
import { Badge } from '../components/badge.js';
import { Segmented } from '../components/segmented.js';
import { Toggle } from '../components/toggle.js';

function Row(label, hint, control) {
  return h('div', { class: 'settings-row' }, h('div', {}, h('div', { class: 'settings-row__label' }, label), hint && h('div', { class: 'settings-row__hint' }, hint)), h('span', { class: 'spacer' }), control);
}

export function SettingsView({ actions }) {
  const theme = Segmented({ options: [{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }], value: 'system', label: 'Theme', onChange: actions.ui.setTheme });
  const headless = Toggle({ label: '', checked: false, onChange: actions.ui.setHeadless });
  const envList = h('div', { class: 'settings-list' });

  const el = h('section', { class: 'view' },
    h('div', { class: 'grid-two' },
      h('div', { class: 'card' },
        h('div', { class: 'card__head' }, h('h2', { class: 'card__title' }, 'Preferences')),
        h('div', { class: 'settings-list' },
          Row('Theme', 'Match your system or pick light or dark.', theme.el),
          Row('Headless browser', 'Run Chromium without showing its window.', headless.el),
        ),
      ),
      h('div', { class: 'card' },
        h('div', { class: 'card__head' }, h('h2', { class: 'card__title' }, 'Environment'), h('span', { class: 'card__hint' }, 'Read from your .env file')),
        envList,
      ),
    ),
    h('div', { class: 'card about' },
      h('img', { class: 'about__mark', src: './assets/logo.svg', alt: '' }),
      h('div', {},
        h('div', { class: 'about__name' }, 'Notefall'),
        h('p', { class: 'about__text' }, 'Notefall signs in to your LMS, finds the lectures you are missing and files them into tidy week folders. Credentials stay in your local .env file.'),
      ),
    ),
  );

  function update(state) {
    theme.update(state.theme);
    headless.update(state.headless, Object.values(state.busy).some(Boolean));

    const env = state.env;
    if (!env) { envList.replaceChildren(h('p', { class: 'card__hint' }, 'Loading…')); return; }
    const ok = (set) => Badge({ text: set ? 'Set' : 'Missing', tone: set ? 'success' : 'danger', iconName: set ? 'check' : 'alert' });
    envList.replaceChildren(
      Row('.env file', null, Badge({ text: env.exists ? 'Found' : 'Missing', tone: env.exists ? 'success' : 'danger', iconName: env.exists ? 'check' : 'alert' })),
      Row('EMAIL', null, ok(env.values.EMAIL_SET)),
      Row('PASSWORD', null, ok(env.values.PASSWORD_SET)),
      Row('BASE_URL', null, h('span', { class: 'settings-row__value', title: env.values.BASE_URL }, env.values.BASE_URL || '(default)')),
      Row('INCLUDE_FUTURE_LECTURES', 'Also fetch lectures dated in the future.', Badge({ text: env.values.INCLUDE_FUTURE_LECTURES ? 'On' : 'Off', tone: env.values.INCLUDE_FUTURE_LECTURES ? 'success' : 'neutral' })),
      Row('DOWNLOAD_PATH', null, h('span', { class: 'settings-row__value', title: env.values.DOWNLOAD_PATH }, env.values.DOWNLOAD_PATH)),
    );
  }
  return { el, update };
}
