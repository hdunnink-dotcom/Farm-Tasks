import type { FarmTask, Place } from '@workspace/api-client-react';
import { suggestWork, taskDays } from '@workspace/planner-rules';
import { jobPlaces } from './spray-mix';
import { isSprayJob } from './spray-plan';

const NOT_PLANNED = 'Not planned yet';
/** Stands in the person filter for open jobs without anybody. */
export const NOBODY = 'Nobody yet';
/** The ready-made buttons, each with the types of work it stands for. */
const KINDS: Record<string, (item: Indexed) => boolean> = {
  'Orchard sprays': (item) => item.job.group === 'Orchards' && item.isSpray,
  'Hand release': (item) => item.type === 'Hand release',
  Mowing: (item) => ['Mowing and mulching', 'Gardens and mowing'].includes(item.type),
  Planting: (item) => ['Planting', 'Planting and replacements'].includes(item.type),
  Trapping: (item) => item.type === 'Trapping and pest control',
  [NOT_PLANNED]: (item) => !item.job.done && !item.days.length,
};
export const FIND_KINDS = Object.keys(KINDS);

/** Empty strings mean not narrowed down. */
export type FindFilter = { text: string; kind: string; place: string; person: string; from: string; to: string };

export type FoundJob = { job: FarmTask; date: string; moreDays: number; late: boolean; hours: number; places: string; people: string[] };
export type Found = {
  /** False when nothing was asked yet. */
  asked: boolean;
  coming: FoundJob[];
  done: FoundJob[];
  /** Jobs that only mention the words, mostly in their notes or steps. */
  mentions: FoundJob[];
  summary: { planned: number; done: number; skipped: number; hours: number; lastDone: string };
  /** What was searched for instead, when a word was not known. */
  corrected: string;
  /** To narrow down by, from all jobs. */
  places: string[];
  people: string[];
};

type Indexed = {
  job: FarmTask; days: string[]; type: string; isSpray: boolean; places: string[]; people: string[];
  /** Words in the title, work, places, people and mix; and those only in the notes and steps. */
  main: Set<string>; extra: Set<string>;
};

const SMALL_WORDS = new Set('a all an and any are at by coming done find for from in is job jobs last list me my next of on or our overview planned show still that the to up what when where which who with'.split(' '));
/** Work on the gear is not a spray: it must not set when a block was last sprayed. */
const SPRAY_GEAR = /\b(?:clean\w*|wash\w*|rins\w*|fix\w*|repair\w*|servic\w*|calibrat\w*|order\w*|buy|sprayers?|(?:spray(?:ing)? )(?:unit|gear|tank|trailer|gun))\b/i;
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

function words(text: string): string[] {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    // "2024 planting" names plants in the ground, not planting work.
    .replace(/\b(20\d\d) (?:plantings?|plants?|planted)\b/g, '$1')
    .match(/[a-z]+|\d+/g) ?? [];
}

/** The part of a word that stays the same: releasing, releases and released are all "releas". */
function stem(word: string): string {
  if (/^\d/.test(word) || word.length < 4) return word;
  const cut = word.replace(/ies$/, 'i').replace(/([^aeiou])y$/, '$1i').replace(/(?:ing|ed|es|s|e)$/, '');
  const base = cut.length >= 3 ? cut : word;
  return base.replace(/([bdgmnprt])\1$/, '$1');
}

function namesOf(job: FarmTask): string[] {
  const names = job.assigneeNames?.length ? job.assigneeNames : job.assigneeName ? [job.assigneeName] : [];
  return [...new Set([...names, ...(job.workedHours ?? []).map((entry) => entry.memberName)].filter(Boolean))];
}

function index(job: FarmTask, allPlaces: Place[]): Indexed {
  const linked = jobPlaces(job, allPlaces);
  const places = linked.length ? linked.map((place) => place.name) : job.location.split(',').map((part) => part.trim()).filter(Boolean);
  const type = job.workType || suggestWork({ title: job.task, location: job.location, category: job.group }).workType;
  const isSpray = isSprayJob(job) || (type === 'Spraying' && !SPRAY_GEAR.test(job.task));
  const people = namesOf(job);
  const main = [
    job.task, job.group, type, isSpray ? 'spray' : '', job.location, ...places, ...linked.map((place) => `${place.group === 'Plantings' ? '' : place.group} ${place.subgroup}`),
    ...people, ...(job.mix ?? []).map((item) => item.name),
  ];
  return {
    job, days: taskDays(job), type, isSpray, places, people,
    // The type as one word too, for "handrelease".
    main: new Set([...words(main.join(' | ')), words(type).join('')].filter(Boolean)),
    extra: new Set(words([job.notes, ...job.subtasks.map((step) => step.title)].join(' | '))),
  };
}

function has(vocabulary: Set<string>, word: string): boolean {
  if (/^\d/.test(word)) return vocabulary.has(word);
  const start = stem(word);
  // Short words match whole, so "ute" does not find "utensils".
  if (start.length < 4) return [...vocabulary].some((known) => stem(known) === start);
  return [...vocabulary].some((known) => known.startsWith(start) || stem(known) === start);
}

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

/** The closest word any job uses, or the word itself when nothing is close. */
function closest(word: string, known: Set<string>): string {
  if (word.length < 4 || /^\d/.test(word)) return word;
  let best = word;
  let least = word.length < 6 ? 2 : 3;
  for (const candidate of known) {
    if (candidate.length < 4 || Math.abs(candidate.length - word.length) >= least) continue;
    // The right letters in the wrong order ("reales") count as one mistake less.
    const swapped = word[0] === candidate[0] && distance([...word].sort().join(''), [...candidate].sort().join('')) <= 1;
    const away = distance(word, candidate) - (swapped ? 1 : 0);
    if (away < least) { best = candidate; least = away; }
  }
  return best;
}

const monthOf = (word: string) => MONTHS.findIndex((name) => name === word || (word.length === 3 && word !== 'may' && name.startsWith(word)));

function toRow({ job, days, places, people }: Indexed, today: string): FoundJob {
  const entries = job.workedHours ?? [];
  const next = days.find((day) => day >= today);
  const lastWorked = entries.map((entry) => entry.date).sort().at(-1);
  const date = job.done ? lastWorked ?? days.at(-1) ?? '' : next ?? days.at(-1) ?? '';
  return {
    job, date, late: !job.done && days.length > 0 && !next, moreDays: job.done ? 0 : days.filter((day) => day > date).length,
    hours: entries.reduce((sum, entry) => sum + entry.hours, 0), places: places.join(', '), people,
  };
}

/** Every job that fits, split in what is coming up and what is done. */
export function findJobs(jobs: FarmTask[], allPlaces: Place[], filter: FindFilter, today: string): Found {
  const items = jobs.filter((job) => job.reviewStatus !== 'rejected').map((job) => index(job, allPlaces));
  const places = [...new Set(items.flatMap((item) => item.places))].sort((a, b) => a.localeCompare(b, 'en-NZ', { numeric: true }));
  const people = [...new Set(items.flatMap((item) => item.people))].sort();

  const typed = words(filter.text).filter((word) => !SMALL_WORDS.has(word));
  const months = typed.map(monthOf).filter((month) => month >= 0);
  const known = new Set(items.flatMap((item) => [...item.main, ...item.extra]));
  const wordsAsked = typed.filter((word) => monthOf(word) < 0);
  const search = wordsAsked.map((word) => has(known, word) ? word : closest(word, known));
  const corrected = search.join(' ') === wordsAsked.join(' ') ? '' : search.join(' ');

  const asked = Boolean(typed.length || filter.kind || filter.place || filter.person || filter.from || filter.to);
  const found: Found = { asked, coming: [], done: [], mentions: [], summary: { planned: 0, done: 0, skipped: 0, hours: 0, lastDone: '' }, corrected, places, people };
  if (!asked) return found;

  for (const item of items) {
    if (filter.kind && !KINDS[filter.kind]?.(item)) continue;
    if (filter.place && !item.places.includes(filter.place)) continue;
    if (filter.person && !(filter.person === NOBODY ? !item.job.done && !item.people.length : item.people.includes(filter.person))) continue;
    const dates = [...item.days, ...(item.job.workedHours ?? []).map((entry) => entry.date)];
    if ((filter.from || filter.to) && !dates.some((date) => (!filter.from || date >= filter.from) && (!filter.to || date <= filter.to))) continue;
    if (months.length && !(dates.length ? dates : [item.job.month]).some((date) => months.includes(Number(date.slice(5, 7)) - 1))) continue;
    const inMain = search.map((word) => stem(word) === 'spray' ? item.isSpray : has(item.main, word));
    if (!search.every((word, i) => inMain[i] || has(item.main, word) || has(item.extra, word))) continue;
    const row = toRow(item, today);
    if (!inMain.every(Boolean)) found.mentions.push(row);
    else (item.job.done ? found.done : found.coming).push(row);
  }
  const soonest = (a: FoundJob, b: FoundJob) => (a.date || '9999').localeCompare(b.date || '9999') || a.job.task.localeCompare(b.job.task);
  const newest = (a: FoundJob, b: FoundJob) => b.date.localeCompare(a.date) || a.job.task.localeCompare(b.job.task);
  found.coming.sort(soonest);
  found.done.sort(newest);
  found.mentions.sort(newest);
  const finished = found.done.filter((row) => !row.job.skippedReason);
  found.summary = {
    planned: found.coming.length, done: finished.length, skipped: found.done.length - finished.length,
    hours: [...found.coming, ...found.done].reduce((sum, row) => sum + row.hours, 0), lastDone: finished[0]?.date ?? '',
  };
  return found;
}
