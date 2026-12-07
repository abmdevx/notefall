export function formatTime(iso) {
  const date = iso ? new Date(iso) : new Date();
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
}

export function plural(count, singular, pluralForm = `${singular}s`) {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

/** Two-letter avatar text from a course code ("CS-101" -> "CS") or title. */
export function initials(subject) {
  const code = String(subject.courseCode || '').match(/[A-Za-z]+/);
  if (code) return code[0].slice(0, 3).toUpperCase();
  const words = String(subject.title || '?').split(/\s+/).filter(Boolean);
  return words.slice(0, 2).map((w) => w[0]).join('').toUpperCase();
}
