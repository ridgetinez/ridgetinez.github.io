import { execFile } from 'node:child_process';
import { readFile, writeFile, rename, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { dayKey } from './calendar.js';

const exec = promisify(execFile);
const script = fileURLToPath(new URL('../scripts/anki-day.py', import.meta.url));
const validCount = count => Number.isSafeInteger(count) && count >= 0;

export function isAnkiDate(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(date);
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === date;
}

export function ankiDays(value = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid Anki day snapshots.');
  const days = new Map();
  for (const [date, record] of Object.entries(value)) {
    if (!isAnkiDate(date) || !validCount(record?.reviewed) || (record.due !== undefined && !validCount(record.due)) ||
        !Array.isArray(record.cards)) {
      throw new Error(`Invalid Anki snapshot for ${date}.`);
    }
    const { due, reviewed } = record;
    const cards = record.cards.map(card => {
      if (typeof card?.front !== 'string' || !card.front.trim() || typeof card.back !== 'string') {
        throw new Error(`Invalid Anki snapshot for ${date}.`);
      }
      const { front, back, created_at } = card;
      // Older snapshots only have faces. Never invent a time for those.
      if (created_at === undefined) return { front, back };
      if (typeof created_at !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:00\.000Z$/.test(created_at) ||
          !Number.isFinite(Date.parse(created_at)) || dayKey(created_at) !== date) {
        throw new Error(`Invalid Anki creation time for ${date}.`);
      }
      return { front, back, created_at };
    });
    days.set(date, { ...(due === undefined ? {} : { due }), reviewed, cards });
  }
  return days;
}

const cardTime = card => card.created_at ? Date.parse(card.created_at) : Infinity;
export const newestFirst = cards => cards.toSorted((a,b) => cardTime(b) - cardTime(a));

// A deck move need not change the faces. Reimports can change both card
// ID and time. Match the visible pair, keeping case, direction and maths.
const face = text => text.normalize('NFC').replace(/\s+/gu,' ').trim();
const cardKey = card => JSON.stringify([face(card.front),face(card.back)]);

function uniqueCards(cards, seen) {
  return cards.filter(card => {
    const key = cardKey(card);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function mergeAnkiDay(history, date, record) {
  const day = ankiDays({ [date]:record }).get(date);
  const seen = new Set();
  for (const [other, saved] of history) {
    if (other !== date) for (const card of saved.cards) seen.add(cardKey(card));
  }
  // The reader returns the oldest cards first. Replace the requested
  // date in full so another export of it stays idempotent.
  day.cards = uniqueCards(day.cards,seen);
  const due = day.due ?? history.get(date)?.due;
  history.set(date, { ...(due === undefined ? {} : {due}), reviewed:day.reviewed, cards:day.cards });
  return day.cards.length;
}

// Older or manually merged snapshots may still contain duplicates.
export function streamAnkiDays(value) {
  const days = ankiDays(value);
  const seen = new Set();
  for (const date of [...days.keys()].sort()) {
    const day = days.get(date);
    day.cards = uniqueCards(day.cards,seen);
  }
  return days;
}

// A cards-only publication edits just the dated snapshots. It never
// re-exports the vault or replaces a post, image or diagram.
export async function exportAnkiOnly(output, date, readDay = loadAnkiDay) {
  if (!isAnkiDate(date)) throw new Error('Use --anki-date YYYY-MM-DD with --anki-only.');
  const file = path.join(output,'posts.json');
  const original = await readFile(file,'utf8');
  const snapshot = JSON.parse(original);
  if (snapshot.version !== 1 || !Array.isArray(snapshot.posts)) throw new Error('Unsupported content snapshot.');
  const history = ankiDays(snapshot.ankiDays);
  const exists = history.has(date);
  const count = mergeAnkiDay(history,date,await readDay(date));
  if (!count && !exists && !snapshot.posts.some(post => dayKey(post.created_at) === date)) return 0;
  snapshot.ankiDays = Object.fromEntries([...history].sort(([a],[b]) => b.localeCompare(a)));
  const updated = JSON.stringify(snapshot,null,2) + '\n';
  if (updated !== original) {
    const pending = file + '.' + randomUUID();
    try {
      await writeFile(pending,updated,{flag:'wx'});
      if (original !== await readFile(file,'utf8')) throw new Error('Content changed during the Anki export.');
      await rename(pending,file);
    } finally { await rm(pending,{force:true}); }
  }
  return count;
}

// Assign cards before pagination so a day spanning pages shows each card
// once. Posts are newest first. Ties stay in Anki's creation order.
export function placeAnkiCards(posts, days, timezone) {
  const slots = new Map();
  if (!days.size) return slots;
  for (const [date, entries] of Map.groupBy(posts, post => dayKey(post.created_at, timezone))) {
    const cards = days.get(date)?.cards;
    if (!cards?.length) continue;
    const ordered = newestFirst(cards);
    let index = 0;
    for (const post of entries) {
      const start = index;
      const postTime = Date.parse(post.created_at);
      while (index < ordered.length && cardTime(ordered[index]) > postTime) index++;
      const before = ordered.slice(start,index);
      const after = post === entries.at(-1) ? ordered.slice(index) : [];
      if (before.length || after.length) slots.set(post.id, { before, after });
    }
  }
  return slots;
}

export async function loadAnkiDay(date, timezone = 'Australia/Sydney') {
  if (!isAnkiDate(date)) throw new Error('Use an Anki date in YYYY-MM-DD format.');
  const app = process.env.RIDGE_ANKI_APP || '/Applications/Anki.app';
  const python = process.env.RIDGE_ANKI_PYTHON ||
    path.join(app, 'Contents/Frameworks/Python.framework/Versions/Current/bin/python3');
  const env = process.env.RIDGE_ANKI_PYTHON ? process.env : {
    ...process.env,
    PYTHONPATH: path.join(app, 'Contents/Resources/app_packages'),
  };
  const collection = process.env.RIDGE_ANKI_COLLECTION ||
    path.join(homedir(), 'Library/Application Support/Anki2/User 1/collection.anki2');
  let stdout;
  try {
    ({ stdout } = await exec(python, ['-B', script, collection, date, timezone, process.env.RIDGE_ANKI_SEARCH || ''], {
      env, maxBuffer:16 * 1024 * 1024, timeout:60_000,
    }));
  } catch (error) {
    const reason = error.code === 'ENOENT' ? 'Install Anki Desktop or set RIDGE_ANKI_PYTHON.' :
      error.stderr?.trim() || 'The local Anki reader failed.';
    throw new Error(`Could not export Anki for ${date}. ${reason}`);
  }
  return ankiDays({ [date]:JSON.parse(stdout) }).get(date);
}
