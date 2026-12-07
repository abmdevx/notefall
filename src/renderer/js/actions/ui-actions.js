import { applyTheme } from '../utils/theme.js';

const MAX_LOGS = 400;
const TOAST_MS = 5000;
let nextId = 1;

export function createUiActions(store) {
  const actions = {
    setView: (view) => store.set({ view }),
    setQuery: (query) => store.set({ query }),
    setFilter: (filter) => store.set({ filter }),
    setLogFilter: (logFilter) => store.set({ logFilter }),
    setHeadless: (headless) => store.set({ headless: Boolean(headless) }),

    setTheme(theme) {
      applyTheme(theme);
      store.set({ theme });
    },

    setStatus: (text, tone = 'ready') => store.set({ status: { text, tone } }),

    log(message, tone = 'info') {
      const entry = { id: nextId++, at: new Date().toISOString(), tone, message };
      store.set((s) => ({ logs: [entry, ...s.logs].slice(0, MAX_LOGS) }));
    },

    clearLogs: () => store.set({ logs: [] }),

    toast(message, tone = 'info') {
      const id = nextId++;
      store.set((s) => ({ toasts: [...s.toasts, { id, message, tone }] }));
      setTimeout(() => actions.dismissToast(id), TOAST_MS);
    },

    dismissToast: (id) => store.set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

    setBusy: (patch) => store.set((s) => ({ busy: { ...s.busy, ...patch } })),
  };

  return actions;
}
