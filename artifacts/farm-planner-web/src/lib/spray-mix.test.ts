import { describe, expect, it } from 'vitest';
import { jobFromSavedMix, warningsForMix } from './spray-mix';
import { TEST_SETUP, testLine } from '@/components/spray/spray-test-data';

describe('jobFromSavedMix', () => {
  it('starts a job with the mix lines, new line ids and the link', () => {
    const job = jobFromSavedMix({ id: 'mix-olive', name: 'Olive foliar', notes: '', updatedAt: '', items: [{ id: 'a', productId: 'p1', name: 'Sea tonic', amount: 2, unit: 'L' }] });
    expect(job).toMatchObject({ mixId: 'mix-olive', mix: [{ productId: 'p1', name: 'Sea tonic', amount: 2, unit: 'L' }] });
    expect(job.mix[0].id).not.toBe('a');
  });
});

describe('warningsForMix', () => {
  it('warns when the same stock product is in the mix twice under different names', () => {
    const items = [testLine('a', 'p1', 'Sea tonic kelp', 2, 'L'), { ...testLine('b', '', 'sea tonic', 1, 'L'), productId: undefined }];
    const warnings = warningsForMix({ items, task: { placeIds: [] }, places: [], setup: TEST_SETUP, date: '2026-12-17' });
    expect(warnings).toContainEqual({ ruleId: 'twice:sea tonic kelp', message: 'Sea tonic kelp is in the mix twice. Check the rate.', level: 'caution' });
  });
});
