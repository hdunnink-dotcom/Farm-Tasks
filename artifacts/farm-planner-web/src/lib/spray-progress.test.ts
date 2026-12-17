import { afterEach, describe, expect, it } from 'vitest';
import { clearSprayProgress, nextTank, readSprayProgress, saveSprayProgress, tanksMixed } from './spray-progress';

describe('spray progress on the phone', () => {
  afterEach(() => localStorage.clear());

  it('starts with a 100 L tank, nothing ticked and no tanks counted', () => {
    expect(readSprayProgress('j1')).toEqual({ tankLitres: 100, tanks: 0, ticked: [], extras: [], checked: false });
  });

  it('keeps progress per job', () => {
    saveSprayProgress('j1', { tankLitres: 40, tanks: 1, ticked: ['m1'], extras: [], checked: true });
    expect(readSprayProgress('j1')).toMatchObject({ tankLitres: 40, tanks: 1, ticked: ['m1'], checked: true });
    expect(readSprayProgress('j2').tankLitres).toBe(100);
    clearSprayProgress('j1');
    expect(readSprayProgress('j1').tanks).toBe(0);
  });

  it('reads a damaged entry as a fresh start', () => {
    localStorage.setItem('spray-progress:j1', '{bad');
    expect(readSprayProgress('j1').tanks).toBe(0);
  });

  it('counts the tank and clears the ticks for the next one', () => {
    const next = nextTank({ tankLitres: 40, tanks: 1, ticked: ['m1', 'm2'], extras: [], checked: true });
    expect(next).toMatchObject({ tanks: 2, ticked: [], tankLitres: 40, checked: true });
  });

  it('counts a tank that is started but not finished', () => {
    expect(tanksMixed({ tankLitres: 40, tanks: 2, ticked: [], extras: [], checked: false })).toBe(2);
    expect(tanksMixed({ tankLitres: 40, tanks: 2, ticked: ['m1'], extras: [], checked: false })).toBe(3);
  });
});
