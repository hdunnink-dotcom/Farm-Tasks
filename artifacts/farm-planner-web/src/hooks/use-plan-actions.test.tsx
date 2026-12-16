import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement, ReactNode } from 'react';
import { usePlanActions } from './use-plan-actions';
import { testJob } from '@/components/plan/plan-test-data';

const mocks = vi.hoisted(() => ({ toast: vi.fn(), setTaskDayOrder: vi.fn(), pinMyTask: vi.fn(), unpinMyTask: vi.fn() }));
vi.mock('@/hooks/use-toast', () => ({ toast: mocks.toast }));
vi.mock('@workspace/api-client-react', () => ({
  setTaskDayOrder: mocks.setTaskDayOrder,
  pinMyTask: mocks.pinMyTask,
  unpinMyTask: mocks.unpinMyTask,
}));

function setup(online = true, getTask?: (id: string) => unknown) {
  const saveTask = vi.fn(async (task: Record<string, unknown>, data: Record<string, unknown>) => ({ ...task, ...data }));
  const refresh = vi.fn();
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result } = renderHook(() => usePlanActions({ saveTask: saveTask as never, refresh, online, getTask: getTask as never }), { wrapper });
  return { actions: result.current, saveTask, refresh };
}

describe('usePlanActions', () => {
  afterEach(cleanup);

  it('moves a job and offers Undo', async () => {
    const { actions, saveTask } = setup();
    const job = testJob('a', { scheduledDates: ['2026-12-16', '2026-12-17'] });
    await actions.moveJob(job, '2026-12-17', '2026-12-18');
    expect(saveTask).toHaveBeenCalledWith(job, { task: 'Job a', scheduledDates: ['2026-12-16', '2026-12-18'], calendarStart: '2026-12-16' });
    const shown = mocks.toast.mock.calls[0][0] as { title: string; action: ReactElement };
    expect(shown.title).toBe('Moved to Fri 18.');
    render(shown.action);
    fireEvent.click(screen.getByText('Undo'));
    await vi.waitFor(() => expect(saveTask).toHaveBeenLastCalledWith(
      expect.objectContaining({ scheduledDates: ['2026-12-16', '2026-12-18'] }),
      { task: 'Job a', scheduledDates: ['2026-12-16', '2026-12-17'], calendarStart: '2026-12-16' },
    ));
  });

  it('undoes from the newest copy of the job, not the one saved at move time', async () => {
    const synced = testJob('a', { scheduledDates: ['2026-12-18'], updatedAt: '2026-12-16T09:00:05.000Z' });
    const { actions, saveTask } = setup(true, (id) => (id === 'a' ? synced : undefined));
    mocks.toast.mockClear();
    await actions.moveJob(testJob('a', { scheduledDates: ['2026-12-17'] }), '2026-12-17', '2026-12-18');
    render((mocks.toast.mock.calls[0][0] as { action: ReactElement }).action);
    fireEvent.click(screen.getByText('Undo'));
    await vi.waitFor(() => expect(saveTask).toHaveBeenLastCalledWith(synced, expect.objectContaining({ scheduledDates: ['2026-12-17'] })));
  });

  it('does nothing when the days do not change', async () => {
    const { actions, saveTask } = setup();
    expect(await actions.moveJob(testJob('a', { scheduledDates: ['2026-12-17'] }), '2026-12-17', '2026-12-17')).toBe(false);
    expect(saveTask).not.toHaveBeenCalled();
  });

  it('says whether the move was saved', async () => {
    const { actions, saveTask } = setup();
    expect(await actions.moveJob(testJob('a', { scheduledDates: ['2026-12-17'] }), '2026-12-17', '2026-12-18')).toBe(true);
    saveTask.mockRejectedValueOnce(new Error('nope'));
    expect(await actions.moveJob(testJob('a', { scheduledDates: ['2026-12-17'] }), '2026-12-17', '2026-12-18')).toBe(false);
  });

  it('saves the order of a day and refreshes', async () => {
    mocks.setTaskDayOrder.mockResolvedValue({ date: '2026-12-17', taskIds: ['b', 'a'] });
    const { actions, refresh } = setup();
    await actions.reorderDay('2026-12-17', ['b', 'a']);
    expect(mocks.setTaskDayOrder).toHaveBeenCalledWith({ date: '2026-12-17', taskIds: ['b', 'a'] });
    expect(refresh).toHaveBeenCalled();
  });

  it('asks to reconnect before changing the order offline', async () => {
    const { actions } = setup(false);
    await actions.reorderDay('2026-12-17', ['b', 'a']);
    expect(mocks.setTaskDayOrder).not.toHaveBeenCalled();
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Reconnect to change the order.' }));
  });

  it('shows the server message when a pin is refused', async () => {
    mocks.pinMyTask.mockRejectedValue(Object.assign(new Error('x'), { data: { error: 'You can only pin your own jobs.' } }));
    const { actions } = setup();
    await actions.pin('a');
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'You can only pin your own jobs.' }));
  });
});
