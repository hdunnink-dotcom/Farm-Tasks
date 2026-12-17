import { describe, expect, it } from 'vitest';
import { canLift, dropSlot, edgeSpeed, insertAt, weekJump } from './plan-drag-maths';

describe('dropSlot', () => {
  const rows = [{ top: 0, height: 40 }, { top: 50, height: 40 }];
  it('puts it above a job from its top half and below from its bottom half', () => {
    expect(dropSlot(10, rows)).toBe(0);
    expect(dropSlot(30, rows)).toBe(1);
    expect(dropSlot(60, rows)).toBe(1);
    expect(dropSlot(80, rows)).toBe(2);
  });
  it('goes to the end of an empty day', () => {
    expect(dropSlot(5, [])).toBe(0);
  });
});

describe('edgeSpeed', () => {
  it('scrolls slowly near the zone and a bit faster at the screen edge', () => {
    expect(edgeSpeed(0)).toBe(2);
    expect(edgeSpeed(1)).toBe(7);
    expect(edgeSpeed(5)).toBe(7);
    expect(edgeSpeed(-1)).toBe(2);
  });
});

describe('weekJump', () => {
  const today = '2026-12-16';
  it('never goes back past this week', () => {
    expect(weekJump(-1, '2026-12-14', today, '')).toBeNull();
    expect(weekJump(-1, '2026-12-21', today, '')).toBe('2026-12-14');
  });
  it('never goes past the do-by', () => {
    expect(weekJump(1, '2026-12-14', today, '2026-12-20')).toBeNull();
    expect(weekJump(1, '2026-12-14', today, '2026-12-21')).toBe('2026-12-21');
    expect(weekJump(1, '2026-12-14', today, '')).toBe('2026-12-21');
  });
});

describe('insertAt', () => {
  it('puts the job before the one it was dropped on', () => {
    expect(insertAt(['a', 'b', 'c'], 'c', 'a')).toEqual(['c', 'a', 'b']);
  });
  it('puts it last when dropped at the end', () => {
    expect(insertAt(['a', 'b'], 'x', null)).toEqual(['a', 'b', 'x']);
  });
});

describe('canLift', () => {
  const job = { done: false, fixedDate: false, source: 'Manual', reviewStatus: 'approved' };
  it('lets crew lift a normal job', () => {
    expect(canLift(job, false)).toEqual({ ok: true });
  });
  it('keeps fixed and waiting jobs down for crew, with the reason', () => {
    expect(canLift({ ...job, fixedDate: true }, false)).toEqual({ ok: false, reason: 'This job has a fixed date. Ask Harnold to move it.' });
    expect(canLift({ ...job, reviewStatus: 'pending' }, false)).toEqual({ ok: false, reason: 'Harnold has to check this job before it can move.' });
  });
  it('lets crew lift a job that came from the calendar now the link is off', () => {
    expect(canLift({ ...job, source: 'Google Calendar' }, false)).toEqual({ ok: true });
  });
  it('lets Harnold lift a fixed job, but nobody lifts a done one', () => {
    expect(canLift({ ...job, fixedDate: true }, true)).toEqual({ ok: true });
    expect(canLift({ ...job, done: true }, true)).toEqual({ ok: false, reason: 'This job is done.' });
  });
});
