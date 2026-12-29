import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { FarmTask } from '@workspace/api-client-react';

const state = vi.hoisted(() => ({ time: '07:05' }));
vi.mock('@workspace/planner-rules', async (original) => ({ ...(await original<typeof import('@workspace/planner-rules')>()), aucklandTime: () => state.time }));

import { DayOverview } from './day-overview';

const TUESDAY = '2027-01-05';
const job = (id: string, ids: string[], names: string[], more = {}) => ({ id, task: id, done: false, scheduledDates: [TUESDAY], calendarStart: TUESDAY, assigneeIds: ids, assigneeNames: names, subtasks: [], location: '', ...more }) as unknown as FarmTask;
const tasks = [job('Stake trees', ['kit', 'lou'], ['Kit', 'Lou'], { estimatedHours: 4, location: 'Gully 5' }), job('Fix gate', ['kit'], ['Kit'], { scheduledDates: ['2027-01-04'], calendarStart: '2027-01-04' })];
const me = { clerkId: 'kit', displayName: 'Kit Smith', role: 'worker', isManager: false, isHarnold: false };
const team = [{ clerkId: 'kit', displayName: 'Kit', status: 'active' }, { clerkId: 'lou', displayName: 'Lou', status: 'active', workDays: [2] }, { clerkId: 'ari', displayName: 'Ari', status: 'active', workDays: [2] }];
const show = (props = {}) => render(<DayOverview me={me} today={TUESDAY} tasks={tasks} team={team} onOpen={() => {}} {...props} />);

beforeEach(() => { state.time = '07:05'; window.history.replaceState(null, '', '/'); });
afterEach(cleanup);

it('shows my jobs with who, how long and where, and what is still open', () => {
  const onOpen = vi.fn();
  show({ onOpen, team: [] });
  const box = screen.getByTestId('day-overview');
  expect(box.textContent).toContain('1 job, about 4 h');
  expect(box.textContent).toContain('4 h · with Lou · Gully 5');
  expect(box.textContent).toContain('Still open from before');
  fireEvent.click(screen.getByRole('button', { name: /Fix gate/ }));
  expect(onOpen).toHaveBeenCalledWith(tasks[1]);
  expect(box.textContent).not.toContain('Team today');
});

it('gives a manager a line for each of the others', () => {
  show({ me: { ...me, isManager: true } });
  expect(screen.getByTestId('day-overview').textContent).toMatch(/Team today.*Lou: Stake trees \(4 h\).*Ari: nothing planned/);
});

it('is folded away in the afternoon, unless the reminder opened it', () => {
  state.time = '13:00';
  show();
  expect((screen.getByTestId('day-overview') as HTMLDetailsElement).open).toBe(false);
  cleanup();
  window.history.replaceState(null, '', '/?day=today');
  show();
  expect((screen.getByTestId('day-overview') as HTMLDetailsElement).open).toBe(true);
});

it('stays away with nothing to tell', () => {
  show({ tasks: [], team: [] });
  expect(screen.queryByTestId('day-overview')).toBeNull();
});
