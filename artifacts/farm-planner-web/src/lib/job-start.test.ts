import { beforeEach, describe, expect, it } from 'vitest';
import { forgetStart, rememberStart, startOf, suggestHours } from './job-start';

const HOUR = 60 * 60 * 1000;

describe('job start', () => {
  beforeEach(() => localStorage.clear());

  it('remembers when I started a job on this phone', () => {
    rememberStart('a', 1000);
    expect(startOf('a')).toBe(1000);
    forgetStart('a');
    expect(startOf('a')).toBeNull();
  });

  it('suggests the time since the start, to the nearest quarter hour', () => {
    expect(suggestHours(0, 2 * HOUR + 10 * 60 * 1000)).toBe(2.25);
    expect(suggestHours(0, 2 * HOUR + 5 * 60 * 1000)).toBe(2);
  });

  it('suggests at least a quarter hour', () => {
    expect(suggestHours(0, 60 * 1000)).toBe(0.25);
  });

  it('suggests nothing without a start or after 16 hours', () => {
    expect(suggestHours(null, HOUR)).toBeNull();
    expect(suggestHours(0, 17 * HOUR)).toBeNull();
  });
});
