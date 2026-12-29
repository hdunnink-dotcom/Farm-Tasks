import { describe, expect, it } from 'vitest';
import { phoneStartPath } from './phone-start';

describe('phoneStartPath', () => {
  it('sends a worker on a phone to My week once', () => {
    expect(phoneStartPath({ width: 390, isHarnold: false, started: false, location: '/' })).toBe('/plan?view=my-week');
  });

  it('leaves Harnold, wide screens, later visits and other pages alone', () => {
    expect(phoneStartPath({ width: 390, isHarnold: true, started: false, location: '/' })).toBeNull();
    expect(phoneStartPath({ width: 1024, isHarnold: false, started: false, location: '/' })).toBeNull();
    expect(phoneStartPath({ width: 390, isHarnold: false, started: true, location: '/' })).toBeNull();
    expect(phoneStartPath({ width: 390, isHarnold: false, started: false, location: '/tasks' })).toBeNull();
  });

  it('stays on Today when a reminder asked for it', () => {
    expect(phoneStartPath({ width: 390, isHarnold: false, started: false, location: '/', search: '?day=today' })).toBeNull();
  });
});
