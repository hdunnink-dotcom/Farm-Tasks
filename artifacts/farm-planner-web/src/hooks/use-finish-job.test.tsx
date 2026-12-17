import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FarmTask } from '@workspace/api-client-react';
import { testJob } from '@/components/plan/plan-test-data';
import { rememberStart, startOf } from '@/lib/job-start';
import { pendingHours } from '@/lib/hours-outbox';

vi.mock('@workspace/api-client-react', () => ({ setMyTaskHours: vi.fn(async () => ({})) }));
vi.mock('@/hooks/use-toast', () => ({ toast: vi.fn() }));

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

  it('skips a job with a reason', async () => {
    const saveTask = vi.fn(async (task: FarmTask) => task);
    render(<Harness saveTask={saveTask} />);
    act(() => api.skip(job));
    fireEvent.change(screen.getByLabelText('Why is it no longer needed?'), { target: { value: 'Already fixed' } });
    fireEvent.click(screen.getByRole('button', { name: 'Skip job' }));
    await waitFor(() => expect(saveTask).toHaveBeenCalledWith(job, { task: 'Fix the trough', done: true, skipReason: 'Already fixed' }));
  });
});
