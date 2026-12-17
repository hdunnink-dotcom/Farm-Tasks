import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SprayRecordInput } from '@workspace/api-client-react';
import { flushSprayRecords, hasPendingRecord, pendingSprayRecords, queueSprayRecord } from './spray-outbox';

const DAY = 24 * 60 * 60 * 1000;
const refused = (status: number, message: string) => Object.assign(new Error(message), { status });
const input = (taskId = 'a'): SprayRecordInput => ({
  taskId, date: '2026-12-17', blocks: [{ placeId: 'o1', name: 'Apple block', litres: 40, crop: '', areaHa: null }],
  products: [{ productId: 'p1', name: 'Sea tonic', amount: 2, unit: 'L', batch: '' }], tankLitres: 40, tanks: 1,
  weather: '', equipment: '', warnings: [], checkedWithHarnold: false,
});

describe('spray record outbox', () => {
  beforeEach(() => localStorage.clear());

  it('keeps a record with its own id until it is sent', async () => {
    const id = queueSprayRecord('kit', input());
    expect(hasPendingRecord('kit', 'a')).toBe(true);
    expect(hasPendingRecord('lou', 'a')).toBe(false);
    const send = vi.fn().mockResolvedValue({});
    const result = await flushSprayRecords('kit', send);
    expect(send).toHaveBeenCalledWith(id, input());
    expect(result.sent).toBe(1);
    expect(pendingSprayRecords('kit')).toEqual([]);
  });

  it('sends the same id again after a failed try, so the server keeps it once', async () => {
    const id = queueSprayRecord('kit', input());
    await flushSprayRecords('kit', vi.fn().mockRejectedValue(new Error('offline')));
    const send = vi.fn().mockResolvedValue({});
    await flushSprayRecords('kit', send);
    expect(send).toHaveBeenCalledWith(id, expect.anything());
  });

  it('waits for a job made offline, then gives up', async () => {
    queueSprayRecord('kit', input(), 0);
    await flushSprayRecords('kit', vi.fn().mockRejectedValue(refused(404, 'Job not found.')), DAY);
    expect(pendingSprayRecords('kit')).toHaveLength(1);
    const result = await flushSprayRecords('kit', vi.fn().mockRejectedValue(refused(404, 'Job not found.')), 4 * DAY);
    expect(result.dropped).toEqual([{ taskId: 'a', message: 'Job not found.' }]);
    expect(pendingSprayRecords('kit')).toEqual([]);
  });

  it('drops a record the server refuses', async () => {
    queueSprayRecord('kit', input());
    const result = await flushSprayRecords('kit', vi.fn().mockRejectedValue(refused(400, 'Give the day sprayed, not a day still to come.')));
    expect(result.dropped).toHaveLength(1);
    expect(pendingSprayRecords('kit')).toEqual([]);
  });
});
