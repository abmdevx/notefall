import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import { adoptExistingFiles, pruneEmptyDirs } from '../lms-bot/library.js';
import { extractFileId, getLectureFileKey, planLectures, weekFolderName } from '../lms-bot/lecture-planner.js';
import { EXISTING_FILES, LMS_ROWS, toLecture } from './fixtures/spm-lms-rows.js';

const lectures = LMS_ROWS.map(toLecture);
const TODAY = new Date('2026-12-07T23:59:59');

test('every LMS row keeps its own identity, even when file names repeat', () => {
  const keys = new Set(lectures.map(getLectureFileKey));
  assert.equal(keys.size, LMS_ROWS.length); // 45 rows -> 45 distinct files
  assert.equal(extractFileId(lectures[0]), '1788259255');
});

test('file ID is still found when the link has no readable file token', () => {
  const lecture = { index: 0, title: 'x', href: 'javascript:void(0)', rawText: '3 2026-09-01 intro 1 1788263012-LAB 1.docx docx' };
  assert.equal(extractFileId(lecture), '1788263012');
});

test('weeks come from the table header, never from the file name', () => {
  const plan = planLectures(lectures, { today: TODAY });
  const weekOf = (name) => plan.weeks.find((w) => [...w.pending, ...w.upToDate, ...w.scheduled].some((l) => l.title.includes(name))).week;

  assert.equal(weekOf('Lab 8.docx'), 9); // used to land in week-8
  assert.equal(weekOf('Lab 9.docx'), 11); // used to land in week-9
  assert.equal(weekOf('Lab 10.docx'), 12); // used to land in week-10
  assert.equal(weekOf('Lab 11.docx'), 13); // used to land in week-11
  assert.equal(weekOf('Lab 12.docx'), 14);
  assert.equal(weekOf('Lab 15.docx'), 16);
});

test('same-named files in one week are all kept', () => {
  const plan = planLectures(lectures, { today: TODAY, includeFuture: true });
  const week = (n) => plan.weeks.find((w) => w.week === n);
  const count = (n) => week(n).pending.length;

  assert.equal(count(2), 3); // both "Chapter-2" files + docx (one was dropped, both lost before)
  assert.equal(count(4), 3);
  assert.equal(count(5), 3);
  assert.equal(count(7), 3);
  assert.equal(count(8), 2);
  assert.equal(count(9), 3); // pages 1 and 2 of the table are merged into one week
  assert.equal(count(15), 2);
});

test('future-dated lectures are reported as scheduled, not silently lost', () => {
  const plan = planLectures(lectures, { today: TODAY });
  assert.equal(plan.totals.total, 45);
  assert.equal(plan.totals.scheduled, 5); // SR 4 (typo year), 38, 42, 44, 46
  assert.equal(plan.totals.pending, 40);

  const everything = planLectures(lectures, { today: TODAY, includeFuture: true });
  assert.equal(everything.totals.pending, 45);
});

test('a future-dated copy no longer hides its released twin', () => {
  const plan = planLectures(lectures, { today: TODAY });
  const week2 = plan.weeks.find((w) => w.week === 2);
  assert.ok(week2.pending.some((l) => l.title.startsWith('1788869967'))); // SR 5, released
  assert.ok(week2.scheduled.some((l) => l.title.startsWith('1788869911'))); // SR 4, typo date 2027
});

test('files already downloaded are recognised via the ID', () => {
  const have = new Set(EXISTING_FILES.map((f) => `id:${path.basename(f).match(/^(\d+)-/)[1]}`));
  const plan = planLectures(lectures, { today: TODAY, isDownloaded: (key) => have.has(key) });
  assert.equal(plan.totals.upToDate, 30);
  assert.equal(plan.totals.pending, 10);
  assert.equal(plan.totals.scheduled, 5);
});

test('existing files are moved into the right week folder, nothing is lost', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'notefall-'));
  for (const rel of EXISTING_FILES) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, rel);
  }

  const { moves } = adoptExistingFiles(dir, lectures);
  pruneEmptyDirs(dir);

  const found = fs.readdirSync(dir).sort();
  assert.ok(found.every((name) => /^week-\d{2}$/.test(name)), `unexpected folders: ${found}`); // no section1 / section2
  assert.ok(fs.existsSync(path.join(dir, 'week-09', '1794810189-Lab 8.docx')));
  assert.ok(fs.existsSync(path.join(dir, 'week-11', '1794812129-Lab 9.docx')));
  assert.ok(fs.existsSync(path.join(dir, 'week-12', '1794811905-Lab 10.docx')));
  assert.ok(fs.existsSync(path.join(dir, 'week-13', '1796271790-Lab 11.docx')));
  assert.ok(fs.existsSync(path.join(dir, 'week-09', '1794474112-_Monitroing and control.pptx')));

  const total = fs.readdirSync(dir).flatMap((w) => fs.readdirSync(path.join(dir, w))).length;
  assert.equal(total, EXISTING_FILES.length); // all 30 files kept
  assert.ok(moves.length > 0);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('week folder names sort correctly', () => {
  assert.equal(weekFolderName(2), 'week-02');
  assert.equal(weekFolderName(16), 'week-16');
  assert.equal(weekFolderName(null), 'unsorted');
});
