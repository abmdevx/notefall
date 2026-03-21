import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import dotenv from 'dotenv';
dotenv.config();

import { CONFIG } from './config.js';
import { SELECTORS } from './selectors.js';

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

function normalizeKeyPart(value) {
  return String(value || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

function buildLectureKey(courseIndex, sectionNumber, lectureTitle) {
  const sectionPart = sectionNumber == null ? 'default' : sectionNumber;
  return `v7|${courseIndex}|${sectionPart}|${normalizeKeyPart(lectureTitle)}`;
}

function toDateKey(dateIso) {
  if (!dateIso) {
    return 'no-date';
  }

  const d = new Date(dateIso);
  if (Number.isNaN(d.getTime())) {
    return 'invalid-date';
  }

  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function detectWeekNumberFromLecture(lecture, fallbackWeek = null) {
  const raw = String(lecture?.rawText || lecture?.title || '');
  const href = String(lecture?.href || '');
  const decodedRaw = (() => {
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  })();
  const decodedHref = (() => {
    try {
      return decodeURIComponent(href);
    } catch {
      return href;
    }
  })();

  // For lab files, lab number usually maps to week number in this LMS.
  const labWeek = decodedRaw.match(/\blab\s*(\d{1,2})\b/i) || decodedHref.match(/\blab\s*(\d{1,2})\b/i);
  if (labWeek) {
    return Number.parseInt(labWeek[1], 10);
  }

  if (Number.isInteger(lecture?.weekNumber) && lecture.weekNumber > 0) {
    return lecture.weekNumber;
  }

  const explicitWeek = raw.match(/week\s*no\s*:?\s*(\d+)/i) || raw.match(/week\s*(\d+)/i);
  if (explicitWeek) {
    return Number.parseInt(explicitWeek[1], 10);
  }

  return fallbackWeek;
}

function normalizeLectureIdentity(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/%20/g, ' ')
    .replace(/\b\d{8,}-/g, '')
    .replace(/\.(pdf|pptx|ppt|docx|doc|xlsx|zip)\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getLectureIdentity(lecture) {
  const href = String(lecture?.href || '');
  let fromHref = href;
  try {
    fromHref = decodeURIComponent(href);
  } catch {
    // Keep raw href.
  }

  const fileTokenMatch = fromHref.match(/downloadlessons\w*\/(.+?)\/(pdf|pptx|ppt|docx|doc|xlsx|zip)\b/i);
  const fileToken = fileTokenMatch ? fileTokenMatch[1] : fromHref;
  const normalizedFileToken = normalizeLectureIdentity(fileToken);
  if (normalizedFileToken) {
    return normalizedFileToken;
  }

  return normalizeLectureIdentity(lecture?.title || lecture?.rawText || lecture?.uid || '');
}

function dedupeLecturesByIdentity(lectures) {
  const bestByIdentity = new Map();

  for (const lecture of lectures) {
    const identity = getLectureIdentity(lecture);
    const key = identity || `idx-${lecture.index}`;
    const existing = bestByIdentity.get(key);

    if (!existing) {
      bestByIdentity.set(key, lecture);
      continue;
    }

    const currentDate = lecture.publishedAt ? new Date(lecture.publishedAt).getTime() : 0;
    const existingDate = existing.publishedAt ? new Date(existing.publishedAt).getTime() : 0;
    if (currentDate > existingDate) {
      bestByIdentity.set(key, lecture);
      continue;
    }

    if (currentDate === existingDate && lecture.index < existing.index) {
      bestByIdentity.set(key, lecture);
    }
  }

  return Array.from(bestByIdentity.values()).sort((a, b) => a.index - b.index);
}

function buildStableLectureToken(sectionOrdinal, lecture) {
  const identity = getLectureIdentity(lecture) || lecture.uid || lecture.title || `idx-${lecture.index}`;
  return [
    identity,
    `section-${sectionOrdinal}`,
    toDateKey(lecture.publishedAt),
  ].join('|');
}

function groupLecturesByLocalWeek(lectures) {
  const grouped = new Map();
  for (const lecture of lectures) {
    const localWeek = detectWeekNumberFromLecture(lecture, 1) || 1;
    if (!grouped.has(localWeek)) {
      grouped.set(localWeek, []);
    }
    grouped.get(localWeek).push(lecture);
  }

  return Array.from(grouped.entries()).sort((a, b) => a[0] - b[0]);
}

function ensureUniquePath(targetPath) {
  if (!fs.existsSync(targetPath)) {
    return targetPath;
  }

  const ext = path.extname(targetPath);
  const name = path.basename(targetPath, ext);
  const dir = path.dirname(targetPath);

  let counter = 1;
  while (true) {
    const candidate = path.join(dir, `${name}-${counter}${ext}`);
    if (!fs.existsSync(candidate)) {
      return candidate;
    }
    counter += 1;
  }
}

function moveToWeekFolder(downloadedFilePath, baseDir, sectionPrefix, sectionIndex, weekNumber) {
  if (!downloadedFilePath || !fs.existsSync(downloadedFilePath)) {
    return downloadedFilePath;
  }

  const safeSectionNumber = sectionIndex == null ? 1 : sectionIndex;
  const safeWeekNumber = weekNumber == null ? 1 : weekNumber;
  const sectionDir = path.join(baseDir, `${sectionPrefix || 'section'}${safeSectionNumber}`);
  const weekLabel = `week-${safeWeekNumber}`;
  const weekDir = path.join(sectionDir, weekLabel);
  if (!fs.existsSync(weekDir)) {
    fs.mkdirSync(weekDir, { recursive: true });
  }

  const fileName = path.basename(downloadedFilePath);
  const finalPath = path.join(weekDir, fileName);
  if (fs.existsSync(finalPath)) {
    fs.unlinkSync(downloadedFilePath);
    return finalPath;
  }

  const destinationPath = ensureUniquePath(finalPath);
  fs.renameSync(downloadedFilePath, destinationPath);
  return destinationPath;
}

function getSectionDir(baseDir, sectionPrefix, sectionIndex) {
  const safeSectionNumber = sectionIndex == null ? 1 : sectionIndex;
  return path.join(baseDir, `${sectionPrefix || 'section'}${safeSectionNumber}`);
}

function appendSectionErrorLog(baseDir, sectionPrefix, sectionIndex, lectureTitle, reason) {
  const sectionDir = getSectionDir(baseDir, sectionPrefix, sectionIndex);
  if (!fs.existsSync(sectionDir)) {
    fs.mkdirSync(sectionDir, { recursive: true });
  }

  const logPath = path.join(sectionDir, 'download-errors.txt');
  const line = `[${new Date().toISOString()}] ${lectureTitle} -> ${reason}\n`;
  fs.appendFileSync(logPath, line, 'utf-8');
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

  const downloadDir = path.isAbsolute(config.DOWNLOAD_PATH)
    ? config.DOWNLOAD_PATH
    : path.resolve(process.cwd(), config.DOWNLOAD_PATH);
  const statePath = path.isAbsolute(config.STATE_PATH)
    ? config.STATE_PATH
    : path.resolve(process.cwd(), config.STATE_PATH);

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
    console.log(`ℹ️ Sections found: ${sectionPlan.length}`);
    emit('sections-detected', { count: sectionPlan.length });

    const state = loadState(statePath);
    state.downloadedLectureKeys = state.downloadedLectureKeys.filter((key) => key.startsWith('v7|'));
    const downloadedSet = new Set(state.downloadedLectureKeys);

    const today = new Date();
    today.setHours(23, 59, 59, 999);
    let totalDownloaded = 0;
    let totalUpToDate = 0;
    let totalNotYetAvailable = 0;
    let globalWeekOffset = 0;

    for (let sectionIdx = 0; sectionIdx < sectionPlan.length; sectionIdx += 1) {
      const sectionEntry = sectionPlan[sectionIdx];
      const sectionOrdinal = sectionIdx + 1;
      if (sectionEntry.source !== 'single') {
        await selectSection(page, selectors, sectionEntry);
      }

      console.log(`ℹ️ Checking section${sectionOrdinal}`);
      emit('section-started', { sectionOrdinal });

      let lectures = await getLecturesInCurrentSection(page, selectors);
      if (!lectures.length) {
        await page.waitForTimeout(2500);
        lectures = await getLecturesInCurrentSection(page, selectors);
      }

      if (!lectures.length) {
        console.log(`ℹ️ No lectures visible in section${sectionOrdinal}`);
        emit('section-empty', { sectionOrdinal });
        continue;
      }

      const byWeek = groupLecturesByLocalWeek(lectures);
      if (!byWeek.length) {
        console.log(`ℹ️ No week groups found in section${sectionOrdinal}`);
        emit('section-no-weeks', { sectionOrdinal });
        continue;
      }

      console.log(`ℹ️ Weeks found in section${sectionOrdinal}: ${byWeek.length}`);
      emit('weeks-detected', { sectionOrdinal, weeks: byWeek.length });

      let sectionMaxWeek = globalWeekOffset;
      for (let weekIdx = 0; weekIdx < byWeek.length; weekIdx += 1) {
        const [localWeek, weekLectures] = byWeek[weekIdx];
        const globalWeek = Number.isInteger(localWeek) && localWeek > 0
          ? localWeek
          : (globalWeekOffset + weekIdx + 1);
        sectionMaxWeek = Math.max(sectionMaxWeek, globalWeek);

        const dedupedWeekLectures = dedupeLecturesByIdentity(weekLectures);

        const pendingLectures = [];
        let weekUpToDate = 0;
        let weekNotYetAvailable = 0;

        for (const lecture of dedupedWeekLectures) {
          const lectureDate = lecture.publishedAt ? new Date(lecture.publishedAt) : null;
          const dateEligible = !lectureDate || (lectureDate <= today);
          if (!dateEligible) {
            weekNotYetAvailable += 1;
            continue;
          }

          const stableLectureToken = buildStableLectureToken(sectionOrdinal, lecture);
          const lectureKey = buildLectureKey(runtimeCourseIndex, sectionOrdinal, stableLectureToken);
          if (downloadedSet.has(lectureKey)) {
            weekUpToDate += 1;
            continue;
          }

          pendingLectures.push(lecture);
        }

        totalUpToDate += weekUpToDate;
        totalNotYetAvailable += weekNotYetAvailable;
        summary.totalUpToDate = totalUpToDate;
        summary.totalNotYetAvailable = totalNotYetAvailable;

        emit('week-queued', {
          sectionOrdinal,
          week: globalWeek,
          pendingCount: pendingLectures.length,
          upToDateCount: weekUpToDate,
          notYetAvailableCount: weekNotYetAvailable,
        });

        if (!pendingLectures.length) {
          if (weekUpToDate > 0 || weekNotYetAvailable > 0) {
            console.log(`ℹ️ section${sectionOrdinal}/week-${globalWeek}: up-to-date=${weekUpToDate}, future=${weekNotYetAvailable}`);
          } else {
            console.log(`ℹ️ No new lectures in section${sectionOrdinal}/week-${globalWeek}`);
          }
          continue;
        }

        console.log(`ℹ️ Missing lectures in section${sectionOrdinal}/week-${globalWeek}: ${pendingLectures.length}`);

        for (const lecture of pendingLectures) {
          console.log(`ℹ️ Downloading [section${sectionOrdinal}/week-${globalWeek}] ${lecture.title}`);
          emit('lecture-started', {
            sectionOrdinal,
            week: globalWeek,
            lectureTitle: lecture.title,
          });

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

                downloadedPath = await saveDownload(page, subjectDownloadDir, {
                  click: () => clickLectureByIndex(page, selectors, lecture.index),
                });
              }
            } else {
              const { lecturePage, openedInPopup } = await openLectureByIndex(page, selectors, lecture.index);
              const downloadButton = await clickDownloadFromIframe(lecturePage, selectors);
              downloadedPath = await saveDownload(lecturePage, subjectDownloadDir, downloadButton);

              if (openedInPopup) {
                await lecturePage.close().catch(() => {});
              }
            }

            const finalPath = moveToWeekFolder(
              downloadedPath,
              subjectDownloadDir,
              config.SECTION_FOLDER_PREFIX,
              sectionOrdinal,
              globalWeek
            );

            const stableLectureToken = buildStableLectureToken(sectionOrdinal, lecture);
            const lectureKey = buildLectureKey(runtimeCourseIndex, sectionOrdinal, stableLectureToken);

            downloadedSet.add(lectureKey);
            state.downloadedLectureKeys = Array.from(downloadedSet);
            saveState(statePath, state);

            totalDownloaded += 1;
            summary.totalDownloaded = totalDownloaded;

            console.log(`✅ Saved to: ${finalPath}`);
            emit('lecture-downloaded', {
              sectionOrdinal,
              week: globalWeek,
              lectureTitle: lecture.title,
              finalPath,
              totalDownloaded,
            });
          } catch (lectureErr) {
            const msg = String(lectureErr?.message || lectureErr || 'Unknown error');
            if (/\b500\b|server error/i.test(msg)) {
              appendSectionErrorLog(
                subjectDownloadDir,
                config.SECTION_FOLDER_PREFIX,
                sectionOrdinal,
                lecture.title,
                msg
              );
              console.log(`⚠️ Skipped due to server error: ${lecture.title}`);
              emit('lecture-skipped', {
                sectionOrdinal,
                week: globalWeek,
                lectureTitle: lecture.title,
                reason: msg,
              });
              continue;
            }

            throw lectureErr;
          }
        }
      }

      globalWeekOffset = sectionMaxWeek;
    }

    if (!totalDownloaded) {
      if (totalUpToDate > 0) {
        console.log(`ℹ️ All eligible lectures are already up to date (${totalUpToDate}).`);
      } else {
        console.log('ℹ️ No new lectures found up to current date.');
      }
    } else {
      console.log(`✅ Downloaded ${totalDownloaded} new lecture(s) up to current date.`);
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

  const statePath = path.isAbsolute(config.STATE_PATH)
    ? config.STATE_PATH
    : path.resolve(process.cwd(), config.STATE_PATH);

  const state = loadState(statePath);
  state.downloadedLectureKeys = state.downloadedLectureKeys.filter((key) => key.startsWith('v7|'));
  const downloadedSet = new Set(state.downloadedLectureKeys);

  const browser = await chromium.launch({ headless });
  const context = await browser.newContext({ acceptDownloads: false });
  const page = await context.newPage();

  const today = new Date();
  today.setHours(23, 59, 59, 999);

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

    for (let sectionIdx = 0; sectionIdx < sectionPlan.length; sectionIdx += 1) {
      const sectionEntry = sectionPlan[sectionIdx];
      const sectionOrdinal = sectionIdx + 1;
      if (sectionEntry.source !== 'single') {
        await selectSection(page, selectors, sectionEntry);
      }

      let lectures = await getLecturesInCurrentSection(page, selectors);
      if (!lectures.length) {
        await page.waitForTimeout(2500);
        lectures = await getLecturesInCurrentSection(page, selectors);
      }

      if (!lectures.length) {
        continue;
      }

      const dedupedLectures = dedupeLecturesByIdentity(lectures);
      result.lecturesSeen += dedupedLectures.length;

      for (const lecture of dedupedLectures) {
        const lectureDate = lecture.publishedAt ? new Date(lecture.publishedAt) : null;
        const dateEligible = !lectureDate || (lectureDate <= today);
        if (!dateEligible) {
          result.notYetAvailableCount += 1;
          continue;
        }

        const stableLectureToken = buildStableLectureToken(sectionOrdinal, lecture);
        const lectureKey = buildLectureKey(runtimeCourseIndex, sectionOrdinal, stableLectureToken);
        if (downloadedSet.has(lectureKey)) {
          result.upToDateCount += 1;
        } else {
          result.missingCount += 1;
        }
      }
    }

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