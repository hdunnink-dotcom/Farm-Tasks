import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const sent = vi.hoisted(() => ({ calls: [] as unknown[], fail: null as null | { status: number; message: string } }));
const toastSpy = vi.hoisted(() => vi.fn());

vi.mock('@workspace/api-client-react', () => ({
  setMyTaskHours: async (taskId: string, data: unknown) => {
    sent.calls.push({ taskId, data });
    if (sent.fail) throw Object.assign(new Error(sent.fail.message), { status: sent.fail.status });
    return {};
  },
}));
vi.mock('@/hooks/use-toast', () => ({ toast: toastSpy }));

import { useHours } from './use-hours';
import { pendingHours } from '@/lib/hours-outbox';

afterEach(() => { cleanup(); localStorage.clear(); sent.calls = []; sent.fail = null; toastSpy.mockReset(); });

describe('useHours', () => {
  it('sends queued hours at once when online and refreshes the jobs', async () => {
    const refresh = vi.fn();
    const { result } = renderHook(() => useHours('me', true, refresh));
    act(() => result.current.record({ taskId: 'a', date: '2026-12-17', hours: 2 }));
    await waitFor(() => expect(sent.calls).toEqual([{ taskId: 'a', data: { date: '2026-12-17', hours: 2 } }]));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(pendingHours('me')).toEqual([]);
  });

  it('keeps hours on the phone while offline', async () => {
    const { result } = renderHook(() => useHours('me', false, vi.fn()));
    act(() => result.current.record({ taskId: 'a', date: '2026-12-17', hours: 2 }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(sent.calls).toEqual([]);
    expect(pendingHours('me')).toHaveLength(1);
  });

  it('tells the person when the server refuses the hours', async () => {
    sent.fail = { status: 403, message: 'You can only record hours on your own jobs.' };
    const { result } = renderHook(() => useHours('me', true, vi.fn()));
    act(() => result.current.record({ taskId: 'a', date: '2026-12-17', hours: 2 }));
    await waitFor(() => expect(toastSpy).toHaveBeenCalledWith({ title: 'Hours not saved: You can only record hours on your own jobs.' }));
  });
});
