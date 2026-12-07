/** IPC channel names. Mirrored in src/preload/index.cjs (sandboxed, cannot import ESM). */
export const CHANNELS = Object.freeze({
  ENV_STATUS: 'env:status',
  SUBJECTS_LIST: 'subjects:list',
  SUBJECTS_SCAN: 'subjects:scan',
  RUN_START: 'run:start',
  PATH_OPEN: 'path:open',
  RUN_EVENT: 'run:event',
});
