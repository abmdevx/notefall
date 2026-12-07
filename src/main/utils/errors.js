export function errorMessage(err, fallback = 'Unknown error') {
  return String(err?.message || err || fallback);
}
