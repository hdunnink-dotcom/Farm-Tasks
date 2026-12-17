import { afterEach, describe, expect, it } from 'vitest';
import { needsSprayRecord, splitLitres, startingBlocks, recordProducts, productTotal } from './spray-record';
import { queueSprayRecord } from './spray-outbox';
import { testJob } from '@/components/plan/plan-test-data';
import { testPlace } from '@/components/place-test-data';
import { testLine } from '@/components/spray/spray-test-data';

const places = [testPlace('o1', 'Orchards', 'Apple block'), testPlace('o2', 'Orchards', 'Stonefruit block')];

describe('needsSprayRecord', () => {
  const mix = [testLine('m1', 'p1', 'Sea tonic', 2, 'L')];
  afterEach(() => localStorage.clear());

  it('asks for a record on a done spray job with none yet', () => {
    expect(needsSprayRecord(testJob('j1', { done: true, mix }), 'kit')).toBe(true);
  });

  it('does not ask on an open job, a job with no mix, a skipped job or one already recorded', () => {
    expect(needsSprayRecord(testJob('j1', { mix }), 'kit')).toBe(false);
    expect(needsSprayRecord(testJob('j1', { done: true }), 'kit')).toBe(false);
    expect(needsSprayRecord(testJob('j1', { done: true, mix, skippedReason: 'Rain' }), 'kit')).toBe(false);
    expect(needsSprayRecord(testJob('j1', { done: true, mix, sprayRecordCount: 1 }), 'kit')).toBe(false);
  });

  it('does not ask again while a record waits on this phone', () => {
    queueSprayRecord('kit', { taskId: 'j1' } as never);
    expect(needsSprayRecord(testJob('j1', { done: true, mix }), 'kit')).toBe(false);
  });
});

describe('spray record', () => {
  it('splits the litres evenly and keeps the total exact', () => {
    expect(splitLitres(100, 3)).toEqual([33.3, 33.3, 33.4]);
    expect(splitLitres(40, 1)).toEqual([40]);
  });

  it('starts one block a place, with crop and area remembered from the last record', () => {
    const job = testJob('j1', { placeIds: ['o1', 'o2'] });
    const blocks = startingBlocks(job, places, [{ placeId: 'o2', crop: 'Peaches', areaHa: 0.041 }], 80);
    expect(blocks).toEqual([
      { placeId: 'o1', name: 'Apple block', litres: 40, crop: '', areaHa: null },
      { placeId: 'o2', name: 'Stonefruit block', litres: 40, crop: 'Peaches', areaHa: 0.041 },
    ]);
  });

  it('uses the job location as the one block when the job has no places', () => {
    const job = testJob('j1', { location: 'Home block' });
    expect(startingBlocks(job, places, [], 40)).toEqual([{ placeId: '', name: 'Home block', litres: 40, crop: '', areaHa: null }]);
  });

  it('lists each product with its rate and an empty batch', () => {
    expect(recordProducts([testLine('m1', 'p1', 'Sea tonic', 2, 'L')]))
      .toEqual([{ productId: 'p1', name: 'Sea tonic', amount: 2, unit: 'L', batch: '' }]);
  });

  it('gives the total of a product for the litres sprayed', () => {
    expect(productTotal({ amount: 90, unit: 'g' }, 25)).toBe('22.5 g');
    expect(productTotal({ amount: 1.1, unit: 'L' }, 300)).toBe('3.3 L');
  });
});

describe('startingBlocks names', () => {
  it('cuts a long job title to the 120 characters the record allows', () => {
    const job = testJob('long', { task: 'x'.repeat(200), location: '', placeIds: [] });
    expect(startingBlocks(job, places, [], 40)[0].name).toHaveLength(120);
  });
});
