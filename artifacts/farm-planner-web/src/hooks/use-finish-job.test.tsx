import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FarmTask } from '@workspace/api-client-react';
import { testJob } from '@/components/plan/plan-test-data';
import { rememberStart, startOf } from '@/lib/job-start';
import { pendingHours } from '@/lib/hours-outbox';
import { pendingSprayRecords } from '@/lib/spray-outbox';
import { readSprayProgress, saveSprayProgress } from '@/lib/spray-progress';

const stockApi = vi.hoisted(() => ({ post: vi.fn(async (_input: unknown) => ({})) }));
vi.mock('@workspace/api-client-react', () => ({ setMyTaskHours: vi.fn(async () => ({})), saveSprayRecord: vi.fn(async () => ({})), useStock: stockApi.post }));
vi.mock('@tanstack/react-query', async (original) => ({ ...(await original<object>()), useQueryClient: () => ({ invalidateQueries: vi.fn() }) }));
vi.mock('@/hooks/use-stock', () => ({
  STOCK_QUERY_KEY: ['/api/stock'],
  useStock: () => ({ data: { items: [{ productId: 'p1', name: 'Blood and bone', unit: 'kg', onHand: 40, lowAt: 10, low: false }], flags: [] } }),
}));
vi.mock('@/hooks/use-spray-setup', () => ({ useSpraySetup: () => ({ data: undefined }) }));
vi.mock('@/hooks/use-places', () => ({ usePlaces: () => ({ data: [] }) }));
vi.mock('@/hooks/use-toast', () => ({ toast: vi.fn() }));
import { toast } from '@/hooks/use-toast';

import { useFinishJob } from './use-finish-job';

afterEach(() => { cleanup(); localStorage.clear(); });

let api: ReturnType<typeof useFinishJob>;
function Harness(props: Omit<Parameters<typeof useFinishJob>[0], 'scope' | 'online' | 'refresh' | 'today'>) {
  api = useFinishJob({ scope: 'me', online: false, refresh: vi.fn(), today: '2026-12-17', ...props });
  return api.sheets;
}

describe('useFinishJob', () => {
  const job = testJob('a', { task: 'Fix the trough' });

  it('asks for hours on Done, saves the job done and keeps the hours for sending', async () => {
    const saveTask = vi.fn(async (task: FarmTask) => task);
    const onFinished = vi.fn();
    rememberStart('a', Date.now() - 90 * 60_000);
    render(<Harness saveTask={saveTask} onFinished={onFinished} />);
    act(() => api.done(job));
    expect((screen.getByLabelText('Hours you worked') as HTMLInputElement).value).toBe('1.5');
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(saveTask).toHaveBeenCalledWith(job, { task: 'Fix the trough', done: true }));
    expect(pendingHours('me')).toEqual([expect.objectContaining({ taskId: 'a', date: '2026-12-17', hours: 1.5 })]);
    expect(startOf('a')).toBeNull();
    expect(onFinished).toHaveBeenCalledWith(job);
  });

  it('takes the stock used off when the job is done', async () => {
    const saveTask = vi.fn(async (task: FarmTask) => task);
    render(<Harness saveTask={saveTask} />);
    act(() => api.done(job));
    fireEvent.click(screen.getByRole('button', { name: 'Add stock used' }));
    fireEvent.change(screen.getByLabelText('Amount used 1'), { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(stockApi.post).toHaveBeenCalledWith({ taskId: 'a', items: [{ productId: 'p1', amount: 20, unit: 'kg' }] }));
    expect(saveTask).toHaveBeenCalled();
  });

  it('still finishes the job when the stock used can not be saved', async () => {
    stockApi.post.mockRejectedValueOnce(new Error('offline'));
    const saveTask = vi.fn(async (task: FarmTask) => task);
    render(<Harness saveTask={saveTask} />);
    act(() => api.done(job));
    fireEvent.click(screen.getByRole('button', { name: 'Add stock used' }));
    fireEvent.change(screen.getByLabelText('Amount used 1'), { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: 'Could not save the stock used. Tell Harnold.' }));
    expect(saveTask).toHaveBeenCalledWith(job, { task: 'Fix the trough', done: true });
  });

  it('sends no stock when none was added', async () => {
    stockApi.post.mockClear();
    render(<Harness saveTask={vi.fn(async (task: FarmTask) => task)} />);
    act(() => api.done(job));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Done' })).toBeNull());
    expect(stockApi.post).not.toHaveBeenCalled();
  });

  it('skips a job with a reason', async () => {
    const saveTask = vi.fn(async (task: FarmTask) => task);
    render(<Harness saveTask={saveTask} />);
    act(() => api.skip(job));
    fireEvent.change(screen.getByLabelText('Why is it no longer needed?'), { target: { value: 'Already fixed' } });
    fireEvent.click(screen.getByRole('button', { name: 'Skip job' }));
    await waitFor(() => expect(saveTask).toHaveBeenCalledWith(job, { task: 'Fix the trough', done: true, skipReason: 'Already fixed' }));
  });

  describe('spray jobs', () => {
    const spray = testJob('s', { task: 'Seaweed foliar', location: 'Home block', mix: [{ id: 'm1', productId: '', name: 'Sea tonic', amount: 2, unit: 'L' }] });

    it('opens the BioGro record after Done, on the day worked, and keeps it for sending', async () => {
      const saveTask = vi.fn(async (task: FarmTask) => task);
      saveSprayProgress('s', { tankLitres: 40, tanks: 1, ticked: ['m1'], extras: [], checked: false });
      render(<Harness saveTask={saveTask} />);
      act(() => api.done(spray));
      fireEvent.change(screen.getByLabelText('Day worked'), { target: { value: '2026-12-16' } });
      fireEvent.click(screen.getByRole('button', { name: 'Done' }));
      await waitFor(() => expect(saveTask).toHaveBeenCalled());
      expect((screen.getByLabelText('Tanks') as HTMLInputElement).value).toBe('2');
      fireEvent.click(screen.getByRole('button', { name: 'Save record' }));
      expect(pendingSprayRecords('me')).toEqual([expect.objectContaining({ input: expect.objectContaining({ taskId: 's', date: '2026-12-16', tanks: 2, tankLitres: 40 }) })]);
      expect(readSprayProgress('s').tanks).toBe(0);
      expect(screen.queryByRole('dialog', { name: 'BioGro record for Seaweed foliar' })).toBeNull();
    });

    it('opens no record for a job without a mix', async () => {
      const saveTask = vi.fn(async (task: FarmTask) => task);
      render(<Harness saveTask={saveTask} />);
      act(() => api.done(job));
      fireEvent.click(screen.getByRole('button', { name: 'Done' }));
      await waitFor(() => expect(saveTask).toHaveBeenCalled());
      expect(screen.queryByRole('button', { name: 'Save record' })).toBeNull();
    });

    it('opens the record from the card on a done job, dated today', () => {
      render(<Harness saveTask={vi.fn()} />);
      act(() => api.recordInput({ ...spray, done: true }));
      fireEvent.click(screen.getByRole('button', { name: 'Save record' }));
      expect(pendingSprayRecords('me')[0].input.date).toBe('2026-12-17');
    });
  });
});
