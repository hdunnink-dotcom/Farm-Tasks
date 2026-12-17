import { describe, expect, it } from 'vitest';
import type { FarmTask, Place } from '@workspace/api-client-react';
import { testJob } from '@/components/plan/plan-test-data';
import { TEST_SETUP, testLine } from '@/components/spray/spray-test-data';
import { daysBetween, isSprayJob, withOwnJobs, laterSprays, moveWarnings, shiftDates, sprayRows } from './spray-plan';

const place = (id: string, name: string) => ({ id, group: 'Orchard', subgroup: '', name, geometry: null, latitude: null, longitude: null, hidden: false }) as unknown as Place;
const PLACES = [place('pl1', 'Top rows'), place('pl2', 'Bottom rows')];

const seaweed = testLine('m1', 'p1', 'Sea tonic', 2, 'L');
const copper = testLine('m2', 'p3', 'Copper powder', 90, 'g');
const biology = testLine('m3', 'bio', 'Bug brew', 200, 'g');
const setup = { ...TEST_SETUP, products: [...TEST_SETUP.products, { ...TEST_SETUP.products[0], id: 'bio', name: 'Bug brew', tags: ['biology'], unit: 'kg' as const }] };

function spray(id: string, dates: string[], extra: Partial<FarmTask> = {}): FarmTask {
  return testJob(id, { task: `Spray ${id}`, scheduledDates: dates, placeIds: ['pl1'], mix: [seaweed], ...extra });
}

describe('isSprayJob', () => {
  it('is a job with a mix', () => {
    expect(isSprayJob(spray('a', ['2026-12-18']))).toBe(true);
    expect(isSprayJob(testJob('b', { mix: [] }))).toBe(false);
    expect(isSprayJob(testJob('c'))).toBe(false);
  });
});

describe('sprayRows', () => {
  it('shows a two day job on both days, sorted by date then title', () => {
    const rows = sprayRows([
      spray('b', ['2026-12-19']),
      spray('a', ['2026-12-18', '2026-12-20']),
      testJob('mow', { scheduledDates: ['2026-12-18'] }),
      spray('late', ['2027-01-10']),
    ], '2026-12-17', '2026-12-31', PLACES);
    expect(rows.map((row) => [row.date, row.taskId])).toEqual([['2026-12-18', 'a'], ['2026-12-19', 'b'], ['2026-12-20', 'a']]);
  });

  it('writes the rates per 100 L, the blocks and who did it', () => {
    const [row] = sprayRows([spray('a', ['2026-12-18'], {
      mix: [seaweed, copper], placeIds: ['pl1', 'pl2'], done: true, urgency: 'High',
      workedHours: [{ memberId: 'kit', memberName: 'Kit', date: '2026-12-18', hours: 2 }, { memberId: 'lou', memberName: 'Lou', date: '2026-12-18', hours: 1 }],
    })], '2026-12-17', '2026-12-31', PLACES);
    expect(row).toMatchObject({
      title: 'Spray a', blocks: 'Top rows, Bottom rows', rates: 'Per 100 L: Sea tonic 2 L; Copper powder 90 g',
      done: true, doneBy: 'Kit, Lou', priority: 'High',
    });
  });

  it('falls back to the location and reads a tank volume from the notes', () => {
    const [row] = sprayRows([spray('a', ['2026-12-18'], { placeIds: [], location: 'Home block', notes: 'Tank 300 L, calm morning.' })], '2026-12-17', '2026-12-31', PLACES);
    expect(row.blocks).toBe('Home block');
    expect(row.volume).toBe('300 L');
  });

  it('marks a skipped spray with who skipped it', () => {
    const [row] = sprayRows([spray('a', ['2026-12-18'], { done: true, skippedReason: 'Too windy', skippedByName: 'Sam' })], '2026-12-17', '2026-12-31', PLACES);
    expect(row.doneBy).toBe('Skipped by Sam: Too windy');
  });
});

describe('laterSprays', () => {
  it('finds open sprays on the same block after the date', () => {
    const job = spray('a', ['2026-12-18']);
    const tasks = [
      job,
      spray('same', ['2026-12-28']),
      spray('before', ['2026-12-10']),
      spray('other', ['2026-12-28'], { placeIds: ['pl2'] }),
      spray('done', ['2026-12-28'], { done: true }),
      testJob('mow', { scheduledDates: ['2026-12-28'], placeIds: ['pl1'] }),
    ];
    expect(laterSprays(tasks, job, '2026-12-18').map((task) => task.id)).toEqual(['same']);
  });

  it('matches by location when the job has no blocks', () => {
    const job = spray('a', ['2026-12-18'], { placeIds: [], location: 'Home block' });
    const tasks = [job, spray('home', ['2026-12-28'], { placeIds: [], location: 'home block' }), spray('away', ['2026-12-28'], { placeIds: [], location: 'Olives' })];
    expect(laterSprays(tasks, job, '2026-12-18').map((task) => task.id)).toEqual(['home']);
  });
});

describe('shiftDates', () => {
  it('moves each day across a month end', () => {
    expect(shiftDates(['2026-12-30', '2027-01-02'], 3)).toEqual(['2027-01-02', '2027-01-05']);
    expect(shiftDates(['2027-01-02'], -3)).toEqual(['2026-12-30']);
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3);
  });
});

describe('moveWarnings', () => {
  it('warns when copper moves to just before a planned biology spray on the block', () => {
    const cu = spray('cu', ['2026-12-10'], { mix: [copper] });
    const tasks = [cu, spray('bio', ['2026-12-23'], { mix: [biology], task: 'Bug brew on the top rows' })];
    const warnings = moveWarnings(cu, '2026-12-18', tasks, setup, PLACES);
    const clash = warnings.find((warning) => warning.ruleId?.startsWith('biology-after-copper'));
    expect(clash?.message).toBe('Bug brew on the top rows (Wed, 23 Dec): Biology goes on 10 or more days after copper or sulphur.');
    expect(moveWarnings(cu, '2026-12-05', tasks, setup, PLACES).some((warning) => warning.ruleId?.startsWith('biology-after-copper'))).toBe(false);
  });

  it('warns when biology lands 5 days after a planned copper spray on the block', () => {
    const bio = spray('bio', ['2026-12-18'], { mix: [biology] });
    const tasks = [bio, spray('cu', ['2026-12-20'], { mix: [copper] })];
    const warnings = moveWarnings(bio, '2026-12-25', tasks, setup, PLACES);
    expect(warnings.map((warning) => warning.ruleId)).toContain('biology-after-copper');
    expect(moveWarnings(bio, '2027-01-05', tasks, setup, PLACES).map((warning) => warning.ruleId)).not.toContain('biology-after-copper');
  });
});

describe('withOwnJobs', () => {
  it('uses the phone copy of your own jobs over the crew list', () => {
    const crew = [spray('a', ['2026-12-18']), spray('b', ['2026-12-19'])];
    const mine = [spray('a', ['2026-12-21']), spray('new', ['2026-12-22']), testJob('mow', { scheduledDates: ['2026-12-22'] })];
    expect(withOwnJobs(crew, mine).map((task) => [task.id, task.scheduledDates[0]])).toEqual([
      ['a', '2026-12-21'], ['b', '2026-12-19'], ['new', '2026-12-22'], ['mow', '2026-12-22'],
    ]);
  });
});
