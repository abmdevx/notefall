const STORAGE_KEY = 'notefall.theme';
export const THEME_MODES = ['system', 'light', 'dark'];

const prefersLight = () => window.matchMedia?.('(prefers-color-scheme: light)').matches;

export function loadThemeMode() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (THEME_MODES.includes(saved)) return saved;
  } catch { /* storage unavailable */ }
  return 'system';
}

export function resolveTheme(mode) {
  if (mode === 'light' || mode === 'dark') return mode;
  return prefersLight() ? 'light' : 'dark';
}

export function applyTheme(mode) {
  document.documentElement.dataset.theme = resolveTheme(mode);
  try { localStorage.setItem(STORAGE_KEY, mode); } catch { /* ignore */ }
}

/** Calls back when the OS theme changes. Returns an unsubscribe function. */
export function watchSystemTheme(callback) {
  const query = window.matchMedia?.('(prefers-color-scheme: light)');
  query?.addEventListener('change', callback);
  return () => query?.removeEventListener('change', callback);
}
