import { afterEach, describe, expect, it } from 'vitest';
import { readRecentPlaces, rememberPlace } from './recent-places';

describe('recent places', () => {
  afterEach(() => localStorage.clear());

  it('keeps the last eight, newest first, without repeats', () => {
    for (const id of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'b']) rememberPlace(id);
    expect(readRecentPlaces()).toEqual(['b', 'i', 'h', 'g', 'f', 'e', 'd', 'c']);
  });

  it('copes with a broken stored value', () => {
    localStorage.setItem('farm-recent-places', '{oops');
    expect(readRecentPlaces()).toEqual([]);
  });
});
