import { describe, expect, it } from 'vitest';
import { STANDARD_WORK_TYPES } from '@/hooks/use-work-types';
import { suggestDraftWork, withCurrent } from './work-draft';

const none = { category: false, workType: false };
describe('suggestDraftWork', () => {
  it('follows the words while nothing is picked', () => {
    expect(suggestDraftWork({ task: 'Prune the grapes' }, none, STANDARD_WORK_TYPES)).toEqual({ group: 'Orchards', workType: 'Pruning' });
    expect(suggestDraftWork({ task: 'Job 12' }, none, STANDARD_WORK_TYPES)).toEqual({ group: 'Farm management', workType: '' });
  });
  it('keeps what was picked by hand', () => {
    expect(suggestDraftWork({ task: 'Prune the grapes', group: 'Projects' }, { category: true, workType: false }, STANDARD_WORK_TYPES)).toEqual({ group: 'Projects', workType: '' });
    expect(suggestDraftWork({ task: 'Prune the grapes', group: 'Orchards', workType: 'Harvest' }, { category: true, workType: true }, STANDARD_WORK_TYPES)).toEqual({ group: 'Orchards', workType: 'Harvest' });
  });
});
it('keeps an old value in the options', () => {
  expect(withCurrent(['A', 'B'], 'Old')).toEqual(['Old', 'A', 'B']);
  expect(withCurrent(['A', 'B'], 'B')).toEqual(['A', 'B']);
  expect(withCurrent(['A'], '')).toEqual(['A']);
});
