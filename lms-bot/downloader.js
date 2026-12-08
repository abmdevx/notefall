import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import dotenv from 'dotenv';
dotenv.config();

import { CONFIG } from './config.js';
import { SELECTORS } from './selectors.js';
import { getLectureFileKey, planLectures, resolveWeek, weekFolderName } from './lecture-planner.js';
import { adoptExistingFiles, indexFilesById, placeInWeekFolder, pruneEmptyDirs } from './library.js';

import {
  login,
  navigateToCourse,
  openLessons,
  getSectionNumbers,
  selectSection,
  getLecturesInCurrentSection,
  clickLectureByIndex,
  openLectureByIndex,
  clickDownloadFromIframe,
  saveDownload,
  downloadDirectFile
} from './utils.js';

const STATE_VERSION = 'v8';

function loadState(statePath) {
  if (!fs.existsSync(statePath)) {
    return { downloadedLectureKeys: [] };
  }

  try {
    const raw = fs.readFileSync(statePath, 'utf-8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed.downloadedLectureKeys)) {
      return { downloadedLectureKeys: [] };
    }
    return parsed;
  } catch {
    return { downloadedLectureKeys: [] };
  }
}

function saveState(statePath, state) {
  const dirPath = path.dirname(statePath);
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }

  fs.writeFileSync(statePath, JSON.stringify(state, null, 2), 'utf-8');
}

/** State key = course + the LMS file ID. Independent of page, week or date. */
function buildLectureKey(courseIndex, fileKey) {
  return `${STATE_VERSION}|${courseIndex}|${fileKey}`;
}

function loadDownloadedSet(statePath) {
  const state = loadState(statePath);
  // Older keys (v7) depended on page/date and could not be trusted; files on disk are
  // re-recognised by their LMS ID instead, so nothing is downloaded twice.
  state.downloadedLectureKeys = state.downloadedLectureKeys.filter((key) => key.startsWith(`${STATE_VERSION}|`));
  return { state, downloadedSet: new Set(state.downloadedLectureKeys) };
}

function resolvePath(value) {
  return path.isAbsolute(value) ? value : path.resolve(process.cwd(), value);
}

function appendErrorLog(subjectDir, lectureTitle, reason) {
  if (!fs.existsSync(subjectDir)) {
    fs.mkdirSync(subjectDir, { recursive: true });
  }

  const line = `[${new Date().toISOString()}] ${lectureTitle} -> ${reason}\n`;
  fs.appendFileSync(path.join(subjectDir, 'download-errors.txt'), line, 'utf-8');
}

function sanitizeFolderName(name, fallback = 'subject') {
  const raw = String(name || '').trim();

  const withoutBracketedCode = raw
    .replace(/^\s*\(?[A-Za-z]{2,6}[-\s]?\d{2,4}[A-Za-z0-9-]*\)?\s*[:|\-]\s*/i, '')
    .replace(/^\s*\(?[A-Za-z]{2,6}[-\s]?\d{2,4}[A-Za-z0-9-]*\)?\s+/i, '')
    .trim();

  const cleaned = withoutBracketedCode
    .replace(/[\\/:*?"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return cleaned || fallback;
}

/**
 * Reads the lecture table from EVERY page. The table is paginated (25 rows per page)
 * and one week can continue onto the next page, so weeks must be built from all pages
 * together. Each lecture remembers its page so it can be downloaded from there.
 */
async function collectLecturesFromAllPages(page, selectors, sectionPlan) {
  const lectures = [];
  let currentPageIdx = -1;

  for (let pageIdx = 0; pageIdx < sectionPlan.length; pageIdx += 1) {
    const entry = sectionPlan[pageIdx];
    if (entry.source !== 'single') {
      await selectSection(page, selectors, entry);
    }
    currentPageIdx = pageIdx;

    let pageLectures = await getLecturesInCurrentSection(page, selectors);
    if (!pageLectures.length) {
      await page.waitForTimeout(2500);
      pageLectures = await getLecturesInCurrentSection(page, selectors);
    }

    for (const lecture of pageLectures) {
      lectures.push({ ...lecture, pageIdx });
    }
  }

  return { lectures, currentPageIdx };
}

export async function runDownloader(options = {}) {
  const {
    onEvent,
    headless = false,
    courseIndex,
    config = CONFIG,
    selectors = SELECTORS,
  } = options;

  const parsedCourseIndex = Number.parseInt(String(courseIndex ?? ''), 10);
  const runtimeCourseIndex = Number.isInteger(parsedCourseIndex)
    ? parsedCourseIndex
    : config.COURSE_INDEX;

  const emit = (type, payload = {}) => {
    if (typeof onEvent === 'function') {
      onEvent({ type, at: new Date().toISOString(), ...payload });
    }
  };

  const downloadDir = resolvePath(config.DOWNLOAD_PATH);
  const statePath = resolvePath(config.STATE_PATH);
  const includeFuture = Boolean(config.INCLUDE_FUTURE_LECTURES);

  emit('run-started', { downloadDir, statePath, courseIndex: runtimeCourseIndex });

  const browser = await chromium.launch({
    headless,
    downloadsPath: downloadDir,
  });
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();

  const summary = {
    subjectFolderName: '',
    subjectDownloadDir: '',
    totalDownloaded: 0,
    totalUpToDate: 0,
    totalNotYetAvailable: 0,
    totalMoved: 0,
    sectionsFound: 0,
    error: null,
  };

  try {
    emit('login-started');
    await login(page, config, selectors);
    emit('login-success');

    const selectedSubjectName = await navigateToCourse(page, selectors, runtimeCourseIndex);
    const subjectFolderName = sanitizeFolderName(selectedSubjectName, `course-${runtimeCourseIndex + 1}`);
    const subjectDownloadDir = path.join(downloadDir, subjectFolderName);
    if (!fs.existsSync(subjectDownloadDir)) {
      fs.mkdirSync(subjectDownloadDir, { recursive: true });
    }

    summary.subjectFolderName = subjectFolderName;
    summary.subjectDownloadDir = subjectDownloadDir;
    console.log(`ℹ️ Subject folder: ${subjectFolderName}`);
    emit('subject-selected', { subjectFolderName, subjectDownloadDir });

    await openLessons(page, selectors);
    emit('lessons-opened');

    const sections = await getSectionNumbers(page, selectors);
    const sectionPlan = sections.length ? sections : [{ number: 1, source: 'single' }];
    summary.sectionsFound = sectionPlan.length;
    console.log(`ℹ️ Table pages found: ${sectionPlan.length}`);
    emit('sections-detected', { count: sectionPlan.length });

    const { lectures: allLectures, currentPageIdx } = await collectLecturesFromAllPages(page, selectors, sectionPlan);
    if (!allLectures.length) {
      console.log('ℹ️ No lectures visible for this subject.');
      emit('run-finished', { ...summary });
      return summary;
    }

    const { state, downloadedSet } = loadDownloadedSet(statePath);
    const rememberKey = (fileKey) => {
      downloadedSet.add(buildLectureKey(runtimeCourseIndex, fileKey));
      state.downloadedLectureKeys = Array.from(downloadedSet);
    };

    // Files from earlier runs: recognise them by LMS ID and move them to the right week.
    const { moves, presentKeys } = adoptExistingFiles(subjectDownloadDir, allLectures);
    for (const fileKey of presentKeys) rememberKey(fileKey);
    for (const move of moves) {
      console.log(`ℹ️ Moved ${path.basename(move.to)} -> ${weekFolderName(move.week)}`);
      emit('lecture-moved', { lectureTitle: move.title, week: move.week, from: move.from, to: move.to });
    }
    if (moves.length) {
      pruneEmptyDirs(subjectDownloadDir);
      summary.totalMoved = moves.length;
    }
    saveState(statePath, state);

    const plan = planLectures(allLectures, {
      includeFuture,
      isDownloaded: (fileKey) => downloadedSet.has(buildLectureKey(runtimeCourseIndex, fileKey)),
    });

    summary.totalUpToDate = plan.totals.upToDate;
    summary.totalNotYetAvailable = plan.totals.scheduled;

    for (const weekPlan of plan.weeks) {
      emit('week-queued', {
        week: weekPlan.week,
        pendingCount: weekPlan.pending.length,
        upToDateCount: weekPlan.upToDate.length,
        notYetAvailableCount: weekPlan.scheduled.length,
      });
      console.log(
        `ℹ️ ${weekFolderName(weekPlan.week)}: new=${weekPlan.pending.length}, have=${weekPlan.upToDate.length}, scheduled=${weekPlan.scheduled.length}`
      );
    }

    const scheduled = plan.weeks.flatMap((w) => w.scheduled.map((l) => ({
      week: w.week,
      title: l.title,
      date: l.publishedAt ? l.publishedAt.slice(0, 10) : '',
    })));
    if (scheduled.length) {
      emit('lectures-scheduled', { items: scheduled });
    }

    // Files are fetched straight from their links, which works from any table page.
    // A page is only opened if the click fallback is needed (it needs that page on screen).
    const pending = plan.weeks.flatMap((w) => w.pending);
    let shownPageIdx = currentPageIdx;
    let totalDownloaded = 0;

    const showPage = async (pageIdx) => {
      const entry = sectionPlan[pageIdx];
      if (entry.source !== 'single' && shownPageIdx !== pageIdx) {
        await selectSection(page, selectors, entry);
        shownPageIdx = pageIdx;
      }
    };

    for (const lecture of pending) {
      const week = resolveWeek(lecture);
      const folder = weekFolderName(week);
      console.log(`ℹ️ Downloading [${folder}] ${lecture.title}`);
      emit('lecture-started', { week, lectureTitle: lecture.title });

      try {
        let downloadedPath = null;
        if (lecture.isDirectDownload) {
          try {
            downloadedPath = await downloadDirectFile(page, lecture.href, subjectDownloadDir);
          } catch (directErr) {
            const directMsg = String(directErr?.message || directErr || 'Unknown direct download error');
            if (/\b500\b|server error/i.test(directMsg)) {
              throw new Error(`Server error during direct download: ${directMsg}`);
            }

            await showPage(lecture.pageIdx);
            downloadedPath = await saveDownload(page, subjectDownloadDir, {
              click: () => clickLectureByIndex(page, selectors, lecture.index),
            });
          }
        } else {
          await showPage(lecture.pageIdx);
          const { lecturePage, openedInPopup } = await openLectureByIndex(page, selectors, lecture.index);
          const downloadButton = await clickDownloadFromIframe(lecturePage, selectors);
          downloadedPath = await saveDownload(lecturePage, subjectDownloadDir, downloadButton);

          if (openedInPopup) {
            await lecturePage.close().catch(() => {});
          }
        }

        const finalPath = placeInWeekFolder(downloadedPath, subjectDownloadDir, week);

        rememberKey(getLectureFileKey(lecture));
        saveState(statePath, state);

        totalDownloaded += 1;
        summary.totalDownloaded = totalDownloaded;

        console.log(`✅ Saved to: ${finalPath}`);
        emit('lecture-downloaded', { week, lectureTitle: lecture.title, finalPath, totalDownloaded });
      } catch (lectureErr) {
        const msg = String(lectureErr?.message || lectureErr || 'Unknown error');
        if (/\b500\b|server error/i.test(msg)) {
          appendErrorLog(subjectDownloadDir, lecture.title, msg);
          console.log(`⚠️ Skipped due to server error: ${lecture.title}`);
          emit('lecture-skipped', { week, lectureTitle: lecture.title, reason: msg });
          continue;
        }

        throw lectureErr;
      }
    }

    if (!totalDownloaded) {
      if (summary.totalUpToDate > 0) {
        console.log(`ℹ️ All released lectures are already up to date (${summary.totalUpToDate}).`);
      } else {
        console.log('ℹ️ No new lectures found.');
      }
    } else {
      console.log(`✅ Downloaded ${totalDownloaded} new lecture(s).`);
    }
    if (scheduled.length) {
      console.log(`ℹ️ ${scheduled.length} lecture(s) are dated in the future and were not fetched (set INCLUDE_FUTURE_LECTURES=true to fetch them).`);
    }

    emit('run-finished', { ...summary });
    return summary;
  } catch (err) {
    const msg = String(err?.message || err || 'Unknown error');
    summary.error = msg;
    console.error('❌ Error:', msg);
    emit('run-failed', { error: msg, ...summary });
    throw err;
  } finally {
    await context.close();
    await browser.close();
  }
}

export async function getCourseLectureStatus(options = {}) {
  const {
    headless = true,
    courseIndex,
    config = CONFIG,
    selectors = SELECTORS,
  } = options;

  const parsedCourseIndex = Number.parseInt(String(courseIndex ?? ''), 10);
  const runtimeCourseIndex = Number.isInteger(parsedCourseIndex)
    ? parsedCourseIndex
    : config.COURSE_INDEX;

  const downloadDir = resolvePath(config.DOWNLOAD_PATH);
  const statePath = resolvePath(config.STATE_PATH);
  const { downloadedSet } = loadDownloadedSet(statePath);

  const browser = await chromium.launch({ headless });
  const context = await browser.newContext({ acceptDownloads: false });
  const page = await context.newPage();

  const result = {
    courseIndex: runtimeCourseIndex,
    subjectName: '',
    sectionsFound: 0,
    lecturesSeen: 0,
    missingCount: 0,
    upToDateCount: 0,
    notYetAvailableCount: 0,
  };

  try {
    await login(page, config, selectors);
    const subjectName = await navigateToCourse(page, selectors, runtimeCourseIndex);
    result.subjectName = subjectName;

    await openLessons(page, selectors);

    const sections = await getSectionNumbers(page, selectors);
    const sectionPlan = sections.length ? sections : [{ number: 1, source: 'single' }];
    result.sectionsFound = sectionPlan.length;

    const { lectures } = await collectLecturesFromAllPages(page, selectors, sectionPlan);

    // Same rules as a real run, but read-only: files already on disk count as "have".
    const subjectDir = path.join(downloadDir, sanitizeFolderName(subjectName, `course-${runtimeCourseIndex + 1}`));
    const onDisk = indexFilesById(subjectDir);

    const plan = planLectures(lectures, {
      includeFuture: Boolean(config.INCLUDE_FUTURE_LECTURES),
      isDownloaded: (fileKey) =>
        downloadedSet.has(buildLectureKey(runtimeCourseIndex, fileKey))
        || (fileKey.startsWith('id:') && onDisk.has(fileKey.slice(3))),
    });

    result.lecturesSeen = plan.totals.total;
    result.missingCount = plan.totals.pending;
    result.upToDateCount = plan.totals.upToDate;
    result.notYetAvailableCount = plan.totals.scheduled;

    return result;
  } finally {
    await context.close();
    await browser.close();
  }
}

const isDirectRun = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isDirectRun) {
  runDownloader().catch(() => {
    process.exitCode = 1;
  });
}
