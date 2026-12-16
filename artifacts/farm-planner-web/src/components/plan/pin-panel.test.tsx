import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { TaskPin } from '@workspace/api-client-react';
import { PinPanel } from './pin-panel';
import { testJob } from './plan-test-data';

const steps = [
  { id: 's1', title: 'Load trailer', done: true },
  { id: 's2', title: 'Spread mulch', done: false },
];
const mine = testJob('a', { task: 'Mulch young trees', subtasks: steps } as never);
const pin = (memberId: string, memberName: string, taskId: string, taskTitle: string, stepsDone: number, stepsTotal: number): TaskPin =>
  ({ memberId, memberName, taskId, taskTitle, pinnedAt: '2026-12-16T20:00:00.000Z', stepsDone, stepsTotal });

describe('PinPanel', () => {
  afterEach(cleanup);

  it('shows my pinned job at the top with its steps as tick boxes', () => {
    const onToggleStep = vi.fn();
    const onUnpin = vi.fn();
    render(<PinPanel pins={[pin('me', 'Sam', 'a', 'Mulch young trees', 1, 2)]} tasks={[mine]} myId="me" isHarnold={false} onToggleStep={onToggleStep} onUnpin={onUnpin} onOpen={vi.fn()} />);
    expect(screen.getByTestId('pin-panel').textContent).toContain('Mulch young trees');
    expect((screen.getByRole('checkbox', { name: 'Load trailer' }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Spread mulch' }));
    expect(onToggleStep).toHaveBeenCalledWith(mine, 's2', true);
    fireEvent.click(screen.getByRole('button', { name: 'Stop working on it' }));
    expect(onUnpin).toHaveBeenCalled();
  });

  it('shows nothing for a worker with no pin', () => {
    render(<PinPanel pins={[pin('otto', 'Otto', 'b', 'Weed rows', 0, 0)]} tasks={[]} myId="me" isHarnold={false} onToggleStep={vi.fn()} onUnpin={vi.fn()} onOpen={vi.fn()} />);
    expect(screen.queryByTestId('pin-panel')).toBeNull();
  });

  it('tells Harnold what each person is on', () => {
    render(<PinPanel pins={[pin('otto', 'Otto', 'b', 'Mulch young trees', 2, 5), pin('eli', 'Eli', 'c', 'Check troughs', 0, 0)]} tasks={[]} myId="harnold" isHarnold onToggleStep={vi.fn()} onUnpin={vi.fn()} onOpen={vi.fn()} />);
    const text = screen.getByTestId('pin-panel').textContent;
    expect(text).toContain('Otto is on: Mulch young trees (step 3 of 5)');
    expect(text).toContain('Eli is on: Check troughs');
    expect(text).not.toContain('Check troughs (');
  });
});
