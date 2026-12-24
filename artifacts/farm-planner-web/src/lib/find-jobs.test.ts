import { describe, expect, it } from 'vitest';
import type { FarmTask, Place } from '@workspace/api-client-react';
import { findJobs, type FindFilter } from './find-jobs';

const TODAY = '2026-12-24';
const place = (id: string, name: string, group: string, subgroup = '') => ({ id, name, group, subgroup } as Place);
const PLACES = [place('g1', 'Gully 1', 'Gullies'), place('g10', 'Gully 10', 'Gullies'), place('p24', 'Upper slope', 'Plantings', '2024 planting'), place('ap', 'Apple block', 'Orchards'), place('ol', 'Olives', 'Orchards')];
const job = (id: string, extra: Partial<FarmTask> = {}): FarmTask => ({
  id, group: 'Others', workType: '', task: id, done: false, urgency: 'Medium', month: '', location: '', notes: '', link: '', subtasks: [], attachments: [],
  source: 'Manual', calendarEventId: '', calendarRecurringEventId: '', calendarStart: '', scheduledDates: [], calendarUpdated: '', updatedAt: '', assigneeId: '', assigneeName: '', reviewStatus: 'approved', ...extra,
});
const worked = (date: string, hours: number, memberName = 'Kit') => ({ memberId: memberName.toLowerCase(), memberName, date, hours });
const mix = [{ id: 'm', productId: 'n', name: 'Nordox 75WG', amount: 50, unit: 'g' as const }];

const JOBS = [
  job('release-1', { task: 'Release gully 1', group: 'Gullies & Natives', workType: 'Hand release', placeIds: ['g1', 'p24'], scheduledDates: ['2027-01-12', '2027-01-13'], assigneeNames: ['Kit'] }),
  job('release-10', { task: 'Weed around natives', group: 'Gullies & Natives', workType: 'Hand release', placeIds: ['g10'], done: true, scheduledDates: ['2026-11-02'], workedHours: [worked('2026-11-03', 4), worked('2026-11-03', 5, 'Lou')] }),
  job('release-late', { task: 'Releasing upper slope', group: 'Gullies & Natives', placeIds: ['p24'], scheduledDates: ['2026-12-20'] }),
  job('plant', { task: 'Plant natives', group: 'Gullies & Natives', workType: 'Planting', month: '2027-06' }),
  job('copper', { task: 'Bud swell pass', group: 'Orchards', placeIds: ['ap'], mix, done: true, scheduledDates: ['2026-08-20'], workedHours: [worked('2026-08-20', 2)] }),
  job('fish', { task: 'Foliar feed', group: 'Orchards', workType: 'Spraying', placeIds: ['ol'], scheduledDates: ['2027-01-05'], assigneeNames: ['Lou'] }),
  job('skipped', { task: 'Spray olives', group: 'Orchards', workType: 'Spraying', placeIds: ['ol'], done: true, skippedReason: 'Rain', scheduledDates: ['2026-12-10'] }),
  job('fence', { task: 'Fix the fence', group: 'Property & Grounds', workType: 'Fence repair', location: 'Ngātīmoti road', notes: 'Bring the nordox back to the shed', scheduledDates: ['2026-12-30'] }),
  job('no', { task: 'Release the sheep', reviewStatus: 'rejected' }),
];
const find = (text: string, extra: Partial<FindFilter> = {}) => findJobs(JOBS, PLACES, { text, kind: '', place: '', person: '', from: '', to: '', ...extra }, TODAY);
const ids = (rows: Array<{ job: FarmTask }>) => rows.map((row) => row.job.id);

describe('findJobs', () => {
  it('puts late jobs first, then by day, then done newest first, with the counts', () => {
    const found = find('hand release');
    expect(ids(found.coming)).toEqual(['release-late', 'release-1']);
    expect(found.coming.map((row) => [row.date, row.late, row.moreDays])).toEqual([['2026-12-20', true, 0], ['2027-01-12', false, 1]]);
    expect(ids(found.done)).toEqual(['release-10']);
    expect(found.done[0]).toMatchObject({ date: '2026-11-03', hours: 9 });
    expect(found.summary).toEqual({ planned: 2, done: 1, skipped: 0, hours: 9, lastDone: '2026-11-03' });
  });

  it('matches endings, whole numbers and macrons', () => {
    expect(ids(find('releasing gully 1').coming)).toEqual(['release-1']);
    expect(ids(find('gully 1').done)).toEqual([]);
    expect(ids(find('gullies release').coming)).toEqual(['release-late', 'release-1']);
    for (const word of ['spray', 'sprays', 'spraying', 'sprayed']) expect(ids(find(word).coming)).toEqual(['fish']);
    expect(ids(find('ngatimoti').coming)).toEqual(['fence']);
  });

  it('finds sprays by kind of work, block and product, with skipped ones not counted as done', () => {
    const sprays = find('orchard sprays');
    expect(ids(sprays.coming)).toEqual(['fish']);
    expect(ids(sprays.done)).toEqual(['skipped', 'copper']);
    expect(sprays.summary).toMatchObject({ planned: 1, done: 1, skipped: 1, lastDone: '2026-08-20' });
    expect(ids(find('nordox').done)).toEqual(['copper']);
  });

  it('does not take work on the spray gear for a spray, so last done stays right', () => {
    const jobs = [...JOBS, job('clean', { task: 'Clean the spray unit', group: 'Orchards', workType: 'Spraying', done: true, scheduledDates: ['2026-12-23'] })];
    const ask = (filter: Partial<FindFilter>) => findJobs(jobs, PLACES, { text: '', kind: '', place: '', person: '', from: '', to: '', ...filter }, TODAY);
    expect(ask({ kind: 'Orchard sprays' }).summary).toMatchObject({ done: 1, lastDone: '2026-08-20' });
    expect(ask({ text: 'orchard sprays' }).summary).toMatchObject({ done: 1, lastDone: '2026-08-20' });
    expect(ids(ask({ text: 'orchard sprays' }).mentions)).toEqual(['clean']);
    expect(ids(ask({ text: 'spray unit' }).mentions)).toEqual(['clean']);
  });

  it('lists jobs apart that only have the words in their notes, and does not count them', () => {
    const found = find('nordox');
    expect(ids(found.mentions)).toEqual(['fence']);
    expect(found.summary).toMatchObject({ planned: 0, done: 1 });
  });

  it('does not take a 2024 planting for a planting job', () => {
    expect(ids(find('planting').coming)).toEqual(['plant']);
    expect(ids(find('2024 planting').coming)).toEqual(['release-late', 'release-1']);
    expect(ids(find('', { kind: 'Planting' }).coming)).toEqual(['plant']);
  });

  it('leaves out small words and reads month names', () => {
    expect(ids(find('all the planned hand releases for january').coming)).toEqual(['release-1']);
    expect(ids(find('june').coming)).toEqual(['plant']);
  });

  it('reads a word nobody used as the closest one', () => {
    const found = find('hand reales');
    expect(found.corrected).toBe('hand release');
    expect(ids(found.done)).toEqual(['release-10']);
    expect(find('handreales').coming).toHaveLength(2);
    expect(find('handrelease').coming).toHaveLength(2);
    expect(find('zzzzzz').corrected).toBe('');
    expect(find('zzzzzz').coming).toEqual([]);
  });

  it('narrows by kind, place, person and dates', () => {
    expect(ids(find('', { kind: 'Not planned yet' }).coming)).toEqual(['plant']);
    expect(ids(find('', { place: 'Olives' }).coming)).toEqual(['fish']);
    expect(ids(find('', { person: 'Lou' }).done)).toEqual(['release-10']);
    expect(ids(find('hand release', { from: '2026-11-01', to: '2026-12-31' }).coming)).toEqual(['release-late']);
    expect(find('release').places).toContain('Gully 1');
    expect(find('').people).toEqual(['Kit', 'Lou']);
  });

  it('shows nothing until something is asked, and never a rejected job', () => {
    expect(find('').asked).toBe(false);
    expect(ids(find('').coming)).toEqual([]);
    expect(ids(find('sheep').coming)).toEqual([]);
  });
});
