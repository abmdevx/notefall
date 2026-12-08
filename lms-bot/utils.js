import dotenv from 'dotenv';
dotenv.config();

import fs from 'fs';
import path from 'path';

function detectExtensionFromContent(filePath) {
  try {
    const fd = fs.openSync(filePath, 'r');
    const header = Buffer.alloc(16);
    fs.readSync(fd, header, 0, 16, 0);
    fs.closeSync(fd);

    if (header[0] === 0x25 && header[1] === 0x50 && header[2] === 0x44 && header[3] === 0x46) {
      return '.pdf';
    }

    const isOle = header[0] === 0xd0 && header[1] === 0xcf && header[2] === 0x11 && header[3] === 0xe0;
    if (isOle) {
      return '.ppt';
    }

    const isZip = header[0] === 0x50 && header[1] === 0x4b && header[2] === 0x03 && header[3] === 0x04;
    if (isZip) {
      const sampleBuffer = fs.readFileSync(filePath);
      if (sampleBuffer.includes(Buffer.from('ppt/'))) return '.pptx';
      if (sampleBuffer.includes(Buffer.from('word/'))) return '.docx';
      if (sampleBuffer.includes(Buffer.from('xl/'))) return '.xlsx';
      return '.zip';
    }
  } catch {
    // Best effort only.
  }

  return '';
}

function ensureDetectedExtension(filePath) {
  const existingExt = path.extname(filePath);
  if (existingExt) {
    return filePath;
  }

  const detectedExt = detectExtensionFromContent(filePath);
  if (!detectedExt) {
    return filePath;
  }

  const updatedPath = `${filePath}${detectedExt}`;
  fs.renameSync(filePath, updatedPath);
  return updatedPath;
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

function inferFileNameFromUrl(fileUrl) {
  try {
    const parsed = new URL(fileUrl);
    const segments = parsed.pathname.split('/').map((s) => decodeURIComponent(s)).filter(Boolean);
    for (let i = segments.length - 1; i >= 0; i -= 1) {
      const part = segments[i];
      if (/\.[a-z0-9]{2,5}$/i.test(part)) {
        return part;
      }
    }
  } catch {
    // Ignore malformed URL and fallback to generic name.
  }

  return `lecture-${Date.now()}`;
}

function inferExtFromContentType(contentType) {
  const type = String(contentType || '').toLowerCase();
  if (type.includes('pdf')) return '.pdf';
  if (type.includes('presentationml')) return '.pptx';
  if (type.includes('ms-powerpoint')) return '.ppt';
  if (type.includes('wordprocessingml')) return '.docx';
  if (type.includes('msword')) return '.doc';
  if (type.includes('spreadsheetml')) return '.xlsx';
  if (type.includes('zip')) return '.zip';
  return '';
}

function normalizeLectureTitle(raw) {
  return String(raw || '').replace(/\s+/g, ' ').trim();
}

function parseCourseMeta(rawText, headingText = '') {
  const allText = normalizeLectureTitle(rawText);
  const heading = normalizeLectureTitle(headingText);

  const codeMatch = allText.match(/\bcourse\s*code\s*:\s*([a-z0-9-]+)/i);
  const courseCode = codeMatch ? normalizeLectureTitle(codeMatch[1]) : '';

  let title = '';
  const titleMatch = allText.match(/\btitle\s*:\s*(.+)$/i);
  if (titleMatch && titleMatch[1]) {
    title = normalizeLectureTitle(
      titleMatch[1]
        .replace(/\b(course\s*code|code|credit\s*hours?|hours?)\s*:.*$/i, '')
    );
  }

  if (!title && heading) {
    title = heading;
  }

  if (!title) {
    title = allText
      .replace(/\bcourse\s*code\s*:\s*[a-z0-9-]+/i, '')
      .trim();
  }

  const semesterMatch = allText.match(/\bsemester\s*:?\s*([a-z0-9\- ]+)/i);
  const semester = semesterMatch
    ? normalizeLectureTitle(semesterMatch[1]).replace(/\b(title|course\s*code|credit\s*hours?)\b.*$/i, '').trim()
    : '';

  const semesterNumberMatch = semester.match(/\b(\d{1,2})\b/);
  const semesterNumber = semesterNumberMatch
    ? Number.parseInt(semesterNumberMatch[1], 10)
    : null;

  return {
    courseCode,
    title: normalizeLectureTitle(title),
    semester,
    semesterNumber,
  };
}

function parseDateFromText(raw) {
  const text = normalizeLectureTitle(raw);
  if (!text) {
    return null;
  }

  const iso = text.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
  if (iso) {
    const parsed = new Date(
      Number.parseInt(iso[1], 10),
      Number.parseInt(iso[2], 10) - 1,
      Number.parseInt(iso[3], 10)
    );
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }

  const dmy = text.match(/\b(\d{1,2})[\/-](\d{1,2})[\/-](\d{2,4})\b/);
  if (dmy) {
    let year = Number.parseInt(dmy[3], 10);
    if (year < 100) {
      year += 2000;
    }

    const parsed = new Date(year, Number.parseInt(dmy[2], 10) - 1, Number.parseInt(dmy[1], 10));
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }

  const monthName = text.match(/\b([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})\b/);
  if (monthName) {
    const parsed = new Date(`${monthName[1]} ${monthName[2]}, ${monthName[3]}`);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }

  return null;
}

async function getLectureLocator(page, selectors) {
  const candidates = [
    page.locator('a[href*="downloadlessons" i], a[href*="downloadllessons" i], a[href*="downloadlesson" i]'),
    page.locator('[onclick*="downloadlessons" i], [onclick*="downloadllessons" i], [onclick*="downloadlesson" i]'),
    page.locator('table a, table button, tbody a, tbody button, .lesson-item a, .lesson-item button'),
    page.locator('[onclick*="lecture" i], [onclick*="lesson" i], [data-lecture-id], [data-id]'),
    page.locator(selectors.lectureItem),
    page.getByRole('link').filter({ hasText: /^$/ }),
    page.locator('table a'),
    page.locator('a, button'),
  ];

  for (const candidate of candidates) {
    if (await candidate.count()) {
      return candidate;
    }
  }

  return null;
}

export async function login(page, config, selectors) {
  await page.goto(config.BASE_URL, { waitUntil: 'domcontentloaded' });

  await page.fill(selectors.emailInput, config.EMAIL);
  await page.fill(selectors.passwordInput, config.PASSWORD);

  await Promise.all([
    page.waitForNavigation(),
    page.click(selectors.loginBtn),
  ]);

  if (page.url().includes('/login')) {
    throw new Error('Login failed. Check email/password or selector changes.');
  }
}

export async function navigateToCourse(page, selectors, index) {
  await page.click(selectors.coursesBtn);

  const courses = page.locator(selectors.courseMoreBtn);
  const targetCourse = courses.nth(index);

  const subjectMeta = await targetCourse.evaluate((el) => {
    const card = el.closest('.card, .course-card, .col, .item, .panel') || el.parentElement;
    if (!card) {
      return { allText: '', headingText: '' };
    }

    const allText = (card.textContent || '').replace(/\s+/g, ' ').trim();
    const heading = card.querySelector('h1, h2, h3, h4, h5, .card-title, .title, .course-title');
    const headingText = heading && heading.textContent
      ? heading.textContent.replace(/\s+/g, ' ').trim()
      : '';

    return { allText, headingText };
  }).catch(() => ({ allText: '', headingText: '' }));

  const parsed = parseCourseMeta(subjectMeta.allText, subjectMeta.headingText);

  await targetCourse.click();
  return normalizeLectureTitle(parsed.title || subjectMeta.headingText || subjectMeta.allText);
}

export async function listCourses(page, selectors) {
  await page.click(selectors.coursesBtn);

  const courses = page.locator(selectors.courseMoreBtn);
  const count = await courses.count();
  const result = [];

  for (let index = 0; index < count; index += 1) {
    const courseButton = courses.nth(index);
    const cardMeta = await courseButton.evaluate((el) => {
      const card = el.closest('.card, .course-card, .col, .item, .panel') || el.parentElement;
      if (!card) {
        return { allText: '', headingText: '', semesterText: '' };
      }

      const getNearestSemesterHeading = (startNode) => {
        const findSemesterInNode = (root) => {
          if (!root || !(root instanceof HTMLElement)) {
            return '';
          }

          const directHeading = root.matches('h6')
            ? root
            : root.querySelector('h6, .text-uppercase, [class*="semester" i]');
          if (!directHeading) {
            return '';
          }

          const text = (directHeading.textContent || '').replace(/\s+/g, ' ').trim();
          return /semester/i.test(text) ? text : '';
        };

        let cursor = startNode;
        for (let hops = 0; hops < 60 && cursor; hops += 1) {
          let sibling = cursor.previousElementSibling;
          while (sibling) {
            const found = findSemesterInNode(sibling);
            if (found) {
              return found;
            }
            sibling = sibling.previousElementSibling;
          }

          cursor = cursor.parentElement;
        }

        const fallbackHeadings = Array.from(document.querySelectorAll('h6, .text-uppercase, [class*="semester" i]'));
        for (const h of fallbackHeadings) {
          const text = (h.textContent || '').replace(/\s+/g, ' ').trim();
          if (/semester/i.test(text)) {
            return text;
          }
        }

        return '';
      };

      const allText = (card.textContent || '').replace(/\s+/g, ' ').trim();
      const heading = card.querySelector('h1, h2, h3, h4, h5, .card-title, .title, .course-title');
      const headingText = heading && heading.textContent
        ? heading.textContent.replace(/\s+/g, ' ').trim()
        : '';
      const semesterText = getNearestSemesterHeading(card);

      return { allText, headingText, semesterText };
    }).catch(() => ({ allText: '', headingText: '', semesterText: '' }));

    const parsed = parseCourseMeta(cardMeta.allText, cardMeta.headingText);
    const title = parsed.title || cardMeta.headingText || `Course ${index + 1}`;
    const semesterLabel = normalizeLectureTitle(cardMeta.semesterText || parsed.semester || 'Unassigned');
    const semesterNumberMatch = semesterLabel.match(/\b(\d{1,2})\b/);
    const semesterNumber = semesterNumberMatch
      ? Number.parseInt(semesterNumberMatch[1], 10)
      : (Number.isInteger(parsed.semesterNumber) ? parsed.semesterNumber : null);

    result.push({
      index,
      courseCode: parsed.courseCode,
      title,
      semester: semesterLabel,
      semesterNumber,
      label: parsed.courseCode
        ? `${parsed.courseCode} - ${title}`
        : title,
    });
  }

  return result;
}

export async function openLessons(page, selectors) {
  const steps = [
    async () => {
      await page.getByRole('link', { name: /lessons\s*❯/i }).click({ timeout: 4000 });
      await page.getByRole('link', { name: /^\s*lessons\s*$/i }).click({ timeout: 4000 });
    },
    async () => {
      await page.locator('a:has-text("Lessons")').first().click({ timeout: 4000 });
      await page.locator('a:has-text("Lessons")').last().click({ timeout: 4000 });
    },
    async () => {
      await page.click(selectors.lessonsMenu, { timeout: 4000 });
      await page.click(selectors.lessonsList, { timeout: 4000 });
    },
  ];

  let opened = false;
  for (const step of steps) {
    try {
      await step();
      opened = true;
      break;
    } catch {
      // Try next strategy.
    }
  }

  if (!opened) {
    throw new Error('Could not navigate to Lessons section.');
  }

  await page.waitForLoadState('domcontentloaded').catch(() => {});

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const lectureCount = await page.locator(selectors.lectureItem).count();
    const sectionCount = await page.locator(selectors.sectionItem).count();
    if (lectureCount > 0 || sectionCount > 0) {
      return;
    }
    await page.waitForTimeout(500);
  }

  throw new Error('Lessons page opened but no lecture/section content became visible.');
}

export async function getSectionNumbers(page, selectors) {
  const sectionControls = page.locator(selectors.sectionItem);
  const sectionCount = await sectionControls.count();

  const numericSections = [];
  for (let i = 0; i < sectionCount; i += 1) {
    const section = sectionControls.nth(i);
    const text = normalizeLectureTitle(await section.innerText().catch(() => ''));
    const match = text.match(/(\d+)/);
    const looksLikeSection = /section|week/i.test(text) || /^\d+$/.test(text);
    if (!match || !looksLikeSection) {
      continue;
    }

    numericSections.push({
      index: i,
      number: Number.parseInt(match[1], 10),
      source: 'selector',
    });
  }

  if (!numericSections.length) {
    const fallbackControls = page.locator('a, button');
    const fallbackCount = await fallbackControls.count();

    for (let i = 0; i < fallbackCount; i += 1) {
      const control = fallbackControls.nth(i);
      const text = normalizeLectureTitle(await control.innerText().catch(() => ''));
      const match = text.match(/(\d+)/);
      const looksLikeSection = /section|week/i.test(text) || /^\d+$/.test(text);
      if (!match || !looksLikeSection) {
        continue;
      }

      numericSections.push({
        index: i,
        number: Number.parseInt(match[1], 10),
        source: 'fallback',
      });
    }
  }

  if (!numericSections.length) {
    return [];
  }

  const uniqueByNumber = new Map();
  for (const section of numericSections) {
    if (!uniqueByNumber.has(section.number)) {
      uniqueByNumber.set(section.number, section);
    }
  }

  return Array.from(uniqueByNumber.values()).sort((a, b) => a.number - b.number);
}

function sectionLabelPattern(sectionEntry) {
  const n = Number.isInteger(sectionEntry?.number) ? sectionEntry.number : null;
  return n == null ? null : new RegExp(`^\\s*(?:section|week)?\\s*${n}\\s*$`, 'i');
}

/**
 * Finds the control for a table page by its LABEL ("2"), not by its position in the DOM.
 * Positions shift whenever the table changes (page 1 has 25 rows, page 2 has fewer), so an
 * index recorded on one page points at a different element once another page is showing.
 */
async function findSectionControl(page, selectors, sectionEntry) {
  const label = sectionLabelPattern(sectionEntry);

  if (label) {
    const scopes = [
      page.locator('.pagination, .dataTables_paginate, [class*="paginat"], [role="navigation"]').locator('a, button'),
      page.locator(selectors.sectionItem),
      page.locator('a, button'),
    ];

    for (const scope of scopes) {
      const matches = scope.filter({ hasText: label });
      const count = await matches.count().catch(() => 0);
      for (let i = 0; i < count; i += 1) {
        const candidate = matches.nth(i);
        if (await candidate.isVisible().catch(() => false)) {
          return candidate;
        }
      }
    }
  }

  // Last resort: the old position-based lookup (only reliable if the page has not changed).
  return sectionEntry.source === 'selector'
    ? page.locator(selectors.sectionItem).nth(sectionEntry.index)
    : page.locator('a, button').nth(sectionEntry.index);
}

export async function selectSection(page, selectors, sectionEntry) {
  if (!sectionEntry) {
    return;
  }

  const control = await findSectionControl(page, selectors, sectionEntry);

  await control.scrollIntoViewIfNeeded().catch(() => {});
  await control.click({ timeout: 5000 }).catch(async () => {
    await control.click({ timeout: 5000, force: true });
  });

  await page.waitForLoadState('domcontentloaded').catch(() => {});
  await page.waitForTimeout(1200);
}

export async function selectLatestSection(page, selectors) {
  const sections = await getSectionNumbers(page, selectors);
  if (!sections.length) {
    return null;
  }

  const latestSection = sections[sections.length - 1];
  await selectSection(page, selectors, latestSection);

  console.log(`ℹ️ Latest section selected: ${latestSection.number}`);
  return latestSection.number;
}

export async function getLecturesInCurrentSection(page, selectors) {
  const lectureLinks = await getLectureLocator(page, selectors);
  if (!lectureLinks) {
    return [];
  }

  const lectureCount = await lectureLinks.count();
  const lectures = [];
  const seen = new Set();

  for (let i = 0; i < lectureCount; i += 1) {
    const link = lectureLinks.nth(i);

    const visible = await link.isVisible().catch(() => false);
    if (!visible) {
      continue;
    }

    const innerText = normalizeLectureTitle(await link.innerText().catch(() => ''));
    const titleAttr = normalizeLectureTitle(await link.getAttribute('title').catch(() => ''));
    const ariaLabel = normalizeLectureTitle(await link.getAttribute('aria-label').catch(() => ''));
    const href = normalizeLectureTitle(await link.getAttribute('href').catch(() => ''));
    const dataId = normalizeLectureTitle(await link.getAttribute('data-id').catch(() => ''));
    const dataLectureId = normalizeLectureTitle(await link.getAttribute('data-lecture-id').catch(() => ''));
    const onClick = normalizeLectureTitle(await link.getAttribute('onclick').catch(() => ''));
    const contextText = normalizeLectureTitle(await link.evaluate((el) => {
      const parent = el.closest('tr, li, .row, .card, .lesson-item, .panel, .accordion-item') || el.parentElement;
      return parent ? parent.textContent || '' : '';
    }).catch(() => ''));

    const rowMeta = await link.evaluate((el) => {
      const row = el.closest('tr');
      if (!row) {
        return { weekNumber: null, rowText: '' };
      }

      // The week is the nearest "Week No :N" header row above this lecture,
      // looking back through the whole table (not just a few siblings).
      const STRICT = /^\s*week\s*(?:no\.?)?\s*:?\s*(\d{1,2})\s*$/i;
      const LOOSE = /week\s*no\s*:?\s*(\d{1,2})/i;
      const table = row.closest('table');
      const rows = table ? Array.from(table.querySelectorAll('tr')) : [];
      const position = rows.indexOf(row);

      const findWeek = (matcher, headersOnly) => {
        for (let i = position - 1; i >= 0; i -= 1) {
          const candidate = rows[i];
          if (headersOnly && candidate.querySelector('a[href]')) {
            continue;
          }

          const text = (candidate.textContent || '').replace(/\s+/g, ' ').trim();
          const m = text.match(matcher);
          if (m) {
            const w = Number.parseInt(m[1], 10);
            if (w > 0 && w <= 60) {
              return w;
            }
          }
        }
        return null;
      };

      const weekNumber = findWeek(STRICT, false) ?? findWeek(LOOSE, true);

      return {
        weekNumber,
        rowText: row.textContent || '',
      };
    }).catch(() => ({ weekNumber: null, rowText: '' }));

    const title = innerText || titleAttr || ariaLabel || href || `lecture-${i + 1}`;

    const looksLikeSectionPager = /^\d+$/.test(title) || /^(next|prev|previous|>|<)$/i.test(title);
    const hasLectureSignal =
      /lecture|lesson|topic|download|class|ppt|pdf/i.test(`${title} ${href} ${onClick}`) ||
      Boolean(dataId) ||
      Boolean(dataLectureId);
    const isNavigationLabel = /^(lessons?|courses?|home|dashboard|next|prev|previous|back|more detail|login)$/i.test(title);

    if (looksLikeSectionPager || isNavigationLabel) {
      continue;
    }

    const hasRowContext = /week|section|lecture|topic|notes|assignment|\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4}/i.test(contextText);
    if (!hasLectureSignal && !hasRowContext && !onClick && !href) {
      continue;
    }

    const isDirectDownload = /downloadlessons|downloadllessons|downloadlesson|\.pdf\b|\.ppt\b|\.pptx\b|\.doc\b|\.docx\b|\.zip\b/i.test(`${href} ${title} ${onClick}`);
    if (!isDirectDownload) {
      continue;
    }

    const stableToken = href || dataLectureId || dataId || onClick || `${title}|${i}`;
    const uid = normalizeLectureTitle(stableToken);
    const parsedDate = parseDateFromText(`${title} ${contextText} ${rowMeta.rowText || ''}`);

    const localKey = `${uid}|${title}|week-${rowMeta.weekNumber || 0}`;
    if (seen.has(localKey)) {
      continue;
    }
    seen.add(localKey);

    let absoluteHref = href;
    if (absoluteHref && !/^https?:\/\//i.test(absoluteHref)) {
      absoluteHref = new URL(absoluteHref, page.url()).toString();
    }

    lectures.push({
      index: i,
      title,
      uid,
      href: absoluteHref || href || onClick,
      isDirectDownload: true,
      rawText: `${contextText} ${normalizeLectureTitle(rowMeta.rowText || '')}`.trim(),
      weekNumber: rowMeta.weekNumber,
      publishedAt: parsedDate ? parsedDate.toISOString() : null,
    });
  }

  return lectures;
}

export async function openLectureByIndex(page, selectors, lectureIndex) {
  const lectureLinks = await getLectureLocator(page, selectors);
  if (!lectureLinks) {
    throw new Error('Lecture link not found in lessons section.');
  }

  const lectureCount = await lectureLinks.count();
  if (!lectureCount) {
    throw new Error('No lecture entries found in lessons section.');
  }

  const safeIndex = Math.max(0, Math.min(lectureIndex, lectureCount - 1));
  const lectureLink = lectureLinks.nth(safeIndex);
  await lectureLink.scrollIntoViewIfNeeded().catch(() => {});
  await lectureLink.waitFor({ state: 'visible', timeout: 15000 });

  const popupPromise = page.waitForEvent('popup', { timeout: 5000 }).catch(() => null);
  await lectureLink.click();

  const popup = await popupPromise;
  const targetPage = popup ?? page;
  await targetPage.waitForLoadState('domcontentloaded').catch(() => {});

  return {
    lecturePage: targetPage,
    openedInPopup: Boolean(popup),
  };
}

export async function clickLectureByIndex(page, selectors, lectureIndex) {
  const lectureLinks = await getLectureLocator(page, selectors);
  if (!lectureLinks) {
    throw new Error('Lecture link not found in lessons section.');
  }

  const lectureCount = await lectureLinks.count();
  if (!lectureCount) {
    throw new Error('No lecture entries found in lessons section.');
  }

  const safeIndex = Math.max(0, Math.min(lectureIndex, lectureCount - 1));
  const lectureLink = lectureLinks.nth(safeIndex);
  await lectureLink.scrollIntoViewIfNeeded().catch(() => {});
  await lectureLink.click({ timeout: 15000 });
}

export async function handlePopup(page, selectors) {
  await selectLatestSection(page, selectors);
  const lectures = await getLecturesInCurrentSection(page, selectors);
  if (!lectures.length) {
    throw new Error('Lecture link not found in lessons section.');
  }

  const latestLecture = lectures[lectures.length - 1];
  const result = await openLectureByIndex(page, selectors, latestLecture.index);
  return result.lecturePage;
}

export async function clickDownloadFromIframe(page, selectors) {
  await page.waitForLoadState('domcontentloaded');

  const revealHiddenControls = async (scope, bodyLocator) => {
    if (bodyLocator) {
      try {
        await bodyLocator.waitFor({ state: 'visible', timeout: 8000 });
        await bodyLocator.hover({ force: true });
      } catch {
        // Continue.
      }

      await bodyLocator.evaluate((el) => {
        const target = el;
        target.scrollTop = Math.max(target.scrollHeight, 100000);
        target.scrollLeft = Math.max(target.scrollWidth, 100000);
      }).catch(() => {});

      await bodyLocator.evaluate(() => {
        const all = Array.from(document.querySelectorAll('*'));
        for (const node of all) {
          if (!(node instanceof HTMLElement)) {
            continue;
          }

          const canScrollY = node.scrollHeight > node.clientHeight;
          const canScrollX = node.scrollWidth > node.clientWidth;
          if (canScrollY) {
            node.scrollTop = Math.max(node.scrollHeight, 100000);
          }
          if (canScrollX) {
            node.scrollLeft = Math.max(node.scrollWidth, 100000);
          }
        }
      }).catch(() => {});
    }
  };

  const findVisibleDownloadControl = async (scope, bodyLocator) => {
    await revealHiddenControls(scope, bodyLocator);

    const candidates = [
      scope.getByRole('button', { name: /download/i }).first(),
      scope.getByRole('menuitem', { name: /download/i }).first(),
      scope.getByRole('link', { name: /download/i }).first(),
      scope.locator(selectors.downloadBtn).first(),
      scope.locator('[aria-label*="download" i], [title*="download" i], [data-tooltip*="download" i], [id*="download" i], [class*="download" i]').first(),
    ];

    for (const candidate of candidates) {
      if (await candidate.count()) {
        try {
          await candidate.scrollIntoViewIfNeeded();
          await candidate.waitFor({ state: 'visible', timeout: 4000 });
          return candidate;
        } catch {
          // Keep trying.
        }
      }
    }

    const menuButtons = [
      scope.getByRole('button', { name: /more|options|menu/i }).first(),
      scope.locator('[aria-label*="more" i], [title*="more" i], [aria-label*="menu" i], [title*="menu" i]').first(),
    ];

    for (const menuButton of menuButtons) {
      if (await menuButton.count()) {
        try {
          await menuButton.click({ timeout: 3000 });
          const downloadFromMenu = scope.getByRole('menuitem', { name: /download/i }).first();
          if (await downloadFromMenu.count()) {
            await downloadFromMenu.waitFor({ state: 'visible', timeout: 4000 });
            return downloadFromMenu;
          }
        } catch {
          // Continue fallback search.
        }
      }
    }

    return null;
  };

  const iframeCount = await page.locator(selectors.lectureIframe).count();
  if (iframeCount > 0) {
    const frame = page.frameLocator(selectors.lectureIframe).first();
    const iframeCandidate = await findVisibleDownloadControl(frame, frame.locator('body'));
    if (iframeCandidate) {
      return iframeCandidate;
    }
  }

  for (const childFrame of page.frames()) {
    if (childFrame === page.mainFrame()) {
      continue;
    }

    const childCandidate = await findVisibleDownloadControl(childFrame, childFrame.locator('body'));
    if (childCandidate) {
      return childCandidate;
    }
  }

  const pageCandidate = await findVisibleDownloadControl(page, page.locator('body'));
  if (pageCandidate) {
    return pageCandidate;
  }

  throw new Error('Download control not found on lecture page (iframe or main page).');
}

export async function saveDownload(page, downloadPath, downloadButton) {
  if (!fs.existsSync(downloadPath)) {
    fs.mkdirSync(downloadPath, { recursive: true });
  }

  let download;
  const context = page.context();
  const beforeClickFiles = new Set(fs.readdirSync(downloadPath));

  const findNewDownloadedFile = () => {
    const files = fs.readdirSync(downloadPath)
      .filter((name) => !name.endsWith('.crdownload'))
      .map((name) => ({
        name,
        fullPath: path.join(downloadPath, name),
        mtimeMs: fs.statSync(path.join(downloadPath, name)).mtimeMs,
      }))
      .sort((a, b) => b.mtimeMs - a.mtimeMs);

    return files.find((file) => !beforeClickFiles.has(file.name)) || null;
  };

  const waitForStableFile = async (filePath, timeoutMs = 20000) => {
    const start = Date.now();
    let lastSize = -1;
    let stableReads = 0;

    while (Date.now() - start < timeoutMs) {
      if (!fs.existsSync(filePath)) {
        await page.waitForTimeout(300);
        continue;
      }

      const size = fs.statSync(filePath).size;
      if (size > 0 && size === lastSize) {
        stableReads += 1;
        if (stableReads >= 3) {
          return true;
        }
      } else {
        stableReads = 0;
      }

      lastSize = size;
      await page.waitForTimeout(300);
    }

    return false;
  };

  try {
    [download] = await Promise.all([
      context.waitForEvent('download', { timeout: 12000 }),
      downloadButton.click(),
    ]);
  } catch {
    try {
      await downloadButton.click({ timeout: 5000 });
      [download] = await Promise.all([
        context.waitForEvent('download', { timeout: 18000 }),
        downloadButton.click(),
      ]);
    } catch {
      await page.waitForTimeout(6000);
      const detected = findNewDownloadedFile();
      if (detected) {
        const stable = await waitForStableFile(detected.fullPath);
        if (!stable) {
          throw new Error(`Fallback file found but did not stabilize: ${detected.fullPath}`);
        }

        const originalExt = path.extname(detected.name);
        const inferredExt = originalExt || detectExtensionFromContent(detected.fullPath);
        const finalName = inferredExt
          ? `lecture-${Date.now()}${inferredExt}`
          : `lecture-${Date.now()}`;
        const initialFinalPath = path.join(downloadPath, finalName);

        fs.copyFileSync(detected.fullPath, initialFinalPath);
        const finalPath = ensureDetectedExtension(initialFinalPath);

        console.log('✅ Downloaded (browser fallback):', finalPath);
        return finalPath;
      }

      throw new Error('Download started in browser, but Playwright event was not captured and no new file appeared in target folder.');
    }
  }

  const filePath = path.join(downloadPath, download.suggestedFilename());
  await download.saveAs(filePath);
  const finalPath = ensureDetectedExtension(filePath);

  console.log('✅ Downloaded:', finalPath);
  return finalPath;
}

export async function downloadDirectFile(page, fileUrl, downloadPath) {
  if (!fs.existsSync(downloadPath)) {
    fs.mkdirSync(downloadPath, { recursive: true });
  }

  const response = await page.context().request.get(fileUrl, { timeout: 60000 });
  if (!response.ok()) {
    throw new Error(`Direct file request failed: ${response.status()} ${response.statusText()}`);
  }

  const body = await response.body();
  const contentDisposition = response.headers()['content-disposition'] || '';
  const dispositionFileName = /filename\*=UTF-8''([^;]+)|filename="?([^";]+)"?/i.exec(contentDisposition);
  const decodedDisposition = dispositionFileName
    ? decodeURIComponent(dispositionFileName[1] || dispositionFileName[2] || '')
    : '';

  let fileName = decodedDisposition || inferFileNameFromUrl(fileUrl);
  if (!path.extname(fileName)) {
    fileName += inferExtFromContentType(response.headers()['content-type']);
  }
  if (!path.extname(fileName)) {
    fileName += '.bin';
  }

  const targetPath = ensureUniquePath(path.join(downloadPath, fileName));
  fs.writeFileSync(targetPath, body);

  const finalPath = ensureDetectedExtension(targetPath);
  console.log('✅ Downloaded (direct request):', finalPath);
  return finalPath;
}
