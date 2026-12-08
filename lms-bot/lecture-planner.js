/**
 * Pure planning logic for lecture downloads (no browser, no disk access).
 *
 * Rules, learned from the real LMS table:
 *  - A file is identified by the numeric ID the LMS puts in front of every file
 *    name ("1788259255-Chapter-1.pptx"). Two rows can share a file NAME but
 *    are different uploads, so the name alone must never be used as identity.
 *  - The week comes only from the "Week No :N" header row above the lecture.
 *    Never from the file name (Lab 8 can sit in week 9).
 *  - The lecture table is paginated and one week can span two pages, so
 *    lectures are planned across ALL pages together.
 */

const FILE_EXT = '(?:pdf|pptx|ppt|docx|doc|xlsx|zip)';

function safeDecode(value) {
  const raw = String(value || '');
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/** Numeric LMS file ID, or null when the lecture does not carry one. */
export function extractFileId(lecture) {
  const href = safeDecode(lecture?.href);
  const token = href.match(new RegExp(`downloadl+essons?\\w*/(.+?)/${FILE_EXT}\\b`, 'i'));
  const fromToken = token ? token[1].match(/^(\d{6,})-/) : null;
  if (fromToken) return fromToken[1];

  const fromTitle = safeDecode(lecture?.title).match(/\b(\d{8,})-/);
  if (fromTitle) return fromTitle[1];

  const fromRow = safeDecode(lecture?.rawText).match(/\b(\d{8,})-\S/);
  return fromRow ? fromRow[1] : null;
}

function normalizeName(value) {
  return safeDecode(value)
    .toLowerCase()
    .replace(new RegExp(`\\.${FILE_EXT}\\b`, 'g'), '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Stable identity of a lecture file: the LMS file ID, else its name. */
export function getLectureFileKey(lecture) {
  const id = extractFileId(lecture);
  if (id) return `id:${id}`;
  return `name:${normalizeName(lecture?.title || lecture?.href || lecture?.uid || `idx-${lecture?.index}`)}`;
}

/** Week number from the table's "Week No" header, or null when unknown. */
export function resolveWeek(lecture) {
  const week = lecture?.weekNumber;
  return Number.isInteger(week) && week > 0 ? week : null;
}

/** Sortable folder name: week-01 ... week-16 (never "week-1" after "week-10"). */
export function weekFolderName(week) {
  return week == null ? 'unsorted' : `week-${String(week).padStart(2, '0')}`;
}

export function endOfToday(now = new Date()) {
  const d = new Date(now);
  d.setHours(23, 59, 59, 999);
  return d;
}

export function isReleased(lecture, today, includeFuture = false) {
  if (includeFuture) return true;
  if (!lecture?.publishedAt) return true;
  const date = new Date(lecture.publishedAt);
  return Number.isNaN(date.getTime()) || date <= today;
}

/**
 * Splits lectures into pending / upToDate / scheduled, grouped by week.
 *
 * @param {object[]} lectures lectures from every page of the lecture table
 * @param {{today?: Date, includeFuture?: boolean, isDownloaded?: (key:string, lecture:object)=>boolean}} options
 */
export function planLectures(lectures, options = {}) {
  const { today = endOfToday(), includeFuture = false, isDownloaded = () => false } = options;

  // Same file listed twice (e.g. re-rendered page): keep one, prefer the one with a known week.
  const unique = new Map();
  for (const lecture of lectures) {
    const key = getLectureFileKey(lecture);
    const existing = unique.get(key);
    if (!existing || (resolveWeek(existing) == null && resolveWeek(lecture) != null)) {
      unique.set(key, lecture);
    }
  }

  const weeks = new Map();
  const totals = { total: 0, pending: 0, upToDate: 0, scheduled: 0 };

  for (const [key, lecture] of unique) {
    const week = resolveWeek(lecture);
    if (!weeks.has(week)) weeks.set(week, { week, pending: [], upToDate: [], scheduled: [] });
    const bucket = weeks.get(week);
    totals.total += 1;

    if (isDownloaded(key, lecture)) {
      bucket.upToDate.push(lecture);
      totals.upToDate += 1;
    } else if (!isReleased(lecture, today, includeFuture)) {
      bucket.scheduled.push(lecture);
      totals.scheduled += 1;
    } else {
      bucket.pending.push(lecture);
      totals.pending += 1;
    }
  }

  const ordered = [...weeks.values()].sort((a, b) => (a.week ?? Infinity) - (b.week ?? Infinity));
  return { weeks: ordered, totals };
}
