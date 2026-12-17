import { describe, expect, it } from 'vitest';
import { jobFromSavedMix } from './spray-mix';

describe('jobFromSavedMix', () => {
  it('starts a job with the mix lines, new line ids and the link', () => {
    const job = jobFromSavedMix({ id: 'mix-olive', name: 'Olive foliar', notes: '', updatedAt: '', items: [{ id: 'a', productId: 'p1', name: 'Sea tonic', amount: 2, unit: 'L' }] });
    expect(job).toMatchObject({ mixId: 'mix-olive', mix: [{ productId: 'p1', name: 'Sea tonic', amount: 2, unit: 'L' }] });
    expect(job.mix[0].id).not.toBe('a');
  });
});
