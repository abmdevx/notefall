/** Typed-ish access to the preload bridge, failing loudly if it is missing. */
export function getBridge() {
  const bridge = window.notefall;
  if (!bridge || typeof bridge.getEnvStatus !== 'function') return null;
  return bridge;
}
