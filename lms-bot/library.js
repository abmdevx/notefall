/**
 * Disk helpers: find files the LMS already gave us (by their numeric ID),
 * put them in the correct week folder, and tidy up empty folders.
 */
import fs from 'fs';
import path from 'path';

import { resolveWeek, weekFolderName, extractFileId } from './lecture-planner.js';

const ID_PREFIX = /^(\d{6,})-/;

function walkFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

/** Map of LMS file ID -> absolute paths already present anywhere under the subject folder. */
export function indexFilesById(subjectDir) {
  const index = new Map();
  for (const file of walkFiles(subjectDir)) {
    const match = path.basename(file).match(ID_PREFIX);
    if (!match) continue;
    if (!index.has(match[1])) index.set(match[1], []);
    index.get(match[1]).push(file);
  }
  return index;
}

export function ensureUniquePath(targetPath) {
  if (!fs.existsSync(targetPath)) return targetPath;
  const ext = path.extname(targetPath);
  const base = path.basename(targetPath, ext);
  const dir = path.dirname(targetPath);
  for (let i = 1; ; i += 1) {
    const candidate = path.join(dir, `${base}-${i}${ext}`);
    if (!fs.existsSync(candidate)) return candidate;
  }
}

/** Moves a downloaded file into <subjectDir>/week-NN/. Returns the final path. */
export function placeInWeekFolder(filePath, subjectDir, week) {
  if (!filePath || !fs.existsSync(filePath)) return filePath;

  const weekDir = path.join(subjectDir, weekFolderName(week));
  fs.mkdirSync(weekDir, { recursive: true });

  const target = path.join(weekDir, path.basename(filePath));
  if (path.resolve(filePath) === path.resolve(target)) return target;

  if (fs.existsSync(target)) {
    fs.unlinkSync(filePath); // identical ID + name already filed here
    return target;
  }

  fs.renameSync(filePath, target);
  return target;
}

/**
 * Files already on disk that sit in the wrong folder (e.g. the old
 * section1/week-8 layout) are moved to their correct week folder.
 * Returns the moves made and the file keys that are already on disk.
 */
export function adoptExistingFiles(subjectDir, lectures) {
  const index = indexFilesById(subjectDir);
  const moves = [];
  const presentKeys = new Set();

  for (const lecture of lectures) {
    const id = extractFileId(lecture);
    if (!id || !index.has(id)) continue;
    presentKeys.add(`id:${id}`);

    const week = resolveWeek(lecture);
    if (week == null) continue;

    const wantedDir = path.join(subjectDir, weekFolderName(week));
    for (const existing of index.get(id)) {
      if (path.resolve(path.dirname(existing)) === path.resolve(wantedDir)) continue;
      const to = placeInWeekFolder(existing, subjectDir, week);
      moves.push({ id, title: lecture.title, from: existing, to, week });
    }
  }

  return { moves, presentKeys };
}

/** Removes directories left empty after files were moved (never touches files). */
export function pruneEmptyDirs(rootDir) {
  if (!fs.existsSync(rootDir)) return;
  for (const entry of fs.readdirSync(rootDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const full = path.join(rootDir, entry.name);
    pruneEmptyDirs(full);
    if (fs.readdirSync(full).length === 0) fs.rmdirSync(full);
  }
}
