import { loadThemeMode } from '../utils/theme.js';

export function createInitialState() {
  return {
    view: 'library',
    theme: loadThemeMode(),
    headless: false,

    bridgeReady: true,
    env: null,
    busy: { loading: false, running: false, scanning: false },
    status: { text: 'Ready', tone: 'ready' },

    subjects: [],
    subjectsLoaded: false,
    query: '',
    filter: 'all',

    run: { courseIndex: null, subject: '', path: '', sections: 0, downloaded: 0, upToDate: 0, skipped: 0 },
    scan: { position: 0, total: 0, label: '' },

    logs: [],
    logFilter: 'all',
    toasts: [],
  };
}
