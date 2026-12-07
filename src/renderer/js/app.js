import { createActions } from './actions/index.js';
import { Sidebar } from './components/sidebar.js';
import { ToastHost } from './components/toast-host.js';
import { Topbar } from './components/topbar.js';
import { createEventHandler } from './events/backend-events.js';
import { createInitialState } from './state/initial-state.js';
import { createStore } from './state/store.js';
import { h } from './utils/dom.js';
import { applyTheme, watchSystemTheme } from './utils/theme.js';
import { ActivityView } from './views/activity-view.js';
import { LibraryView } from './views/library-view.js';
import { SettingsView } from './views/settings-view.js';

/** Composition root: wires store, actions, backend events and views together. */
export async function startApp({ root, bridge }) {
  const store = createStore(createInitialState());
  const actions = createActions({ store, bridge });
  applyTheme(store.get().theme);
  watchSystemTheme(() => {
    if (store.get().theme === 'system') { applyTheme('system'); store.set({}); }
  });

  const sidebar = Sidebar({ onNavigate: actions.ui.setView });
  const topbar = Topbar({ actions });
  const toasts = ToastHost({ onDismiss: actions.ui.dismissToast });
  const views = {
    library: LibraryView({ actions }),
    activity: ActivityView({ actions }),
    settings: SettingsView({ actions }),
  };

  root.replaceChildren(
    h('div', { class: 'app' },
      sidebar.el,
      h('div', { class: 'main' }, topbar.el, h('main', { class: 'main__scroll' }, Object.values(views).map((v) => v.el))),
    ),
    toasts.el,
  );

  const render = (state) => {
    sidebar.update(state);
    topbar.update(state);
    toasts.update(state.toasts);
    for (const [name, view] of Object.entries(views)) {
      view.el.hidden = name !== state.view;
      if (name === state.view) view.update(state);
    }
  };

  store.subscribe(render);
  render(store.get());

  bridge.onEvent(createEventHandler({ store, actions }));

  // Pick up .env edits when the user returns to the window.
  window.addEventListener('focus', () => { actions.refreshEnv().catch(() => {}); });

  try {
    const env = await actions.refreshEnv();
    if (!env.missing.length) await actions.subjects.loadSubjects();
    else actions.ui.setView('settings');
  } catch (err) {
    actions.ui.log(`Environment check failed: ${String(err?.message || err)}`, 'error');
  }
}
