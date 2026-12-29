import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { FarmTask } from '@workspace/api-client-react';

const api = vi.hoisted(() => ({ list: vi.fn(), save: vi.fn(), time: '08:02' }));
vi.mock('@workspace/api-client-react', async (original) => ({ ...(await original<typeof import('@workspace/api-client-react')>()), listHours: api.list, setMyClock: api.save }));
vi.mock('@workspace/planner-rules', async (original) => ({ ...(await original<typeof import('@workspace/planner-rules')>()), aucklandTime: () => api.time }));

import { MAIN_CATEGORIES } from '@workspace/planner-rules';
import { ClockCard } from './clock-card';

const TUESDAY = '2027-01-05';
const me = { clerkId: 'kit', role: 'worker', isManager: false, isHarnold: false, workDays: [2, 3, 4] };
const job = (id: string, estimatedHours: number) => ({ id, task: `Job ${id}`, done: false, scheduledDates: [TUESDAY], calendarStart: TUESDAY, assigneeIds: ['kit'], subtasks: [], estimatedHours }) as unknown as FarmTask;
const clock = (date: string, start: string, finish = '') => ({ memberId: 'kit', memberName: 'Kit', date, start, finish, breakMinutes: finish ? 30 : 0, changedByName: '' });
const hours = (more = {}) => ({ from: '', to: '', entries: [], history: [], days: [], clocks: [], jobTimes: [], ...more });
const show = (props = {}) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ClockCard me={me} today={TUESDAY} tasks={[job('a', 6), job('b', 2)]} {...props} /></QueryClientProvider>);
const card = () => screen.getByTestId('clock-card');

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, '', '/');
  api.time = '08:02';
  api.list.mockReset().mockResolvedValue(hours());
  api.save.mockReset().mockResolvedValue({ clock: [], submitted: false });
});
afterEach(cleanup);

it('clocks in with one tap, and shows it at once without signal', async () => {
  api.save.mockRejectedValue(new TypeError('no signal'));
  show();
  fireEvent.click(await screen.findByRole('button', { name: 'Clock in' }));
  await waitFor(() => expect(card().textContent).toContain('Clocked in at 8:02'));
  expect(api.save).toHaveBeenCalledWith({ date: TUESDAY, start: '08:02', finish: '', breakMinutes: 0, tap: true });
  expect(card().textContent).toContain('Sends when there is signal');
  expect(screen.getByRole('button', { name: 'Clock out' })).toBeTruthy();
});

it('clocks out with the hours filled in, and saves and submits in one tap', async () => {
  api.time = '16:32';
  api.list.mockResolvedValue(hours({ clocks: [clock(TUESDAY, '08:02')] }));
  show();
  fireEvent.click(await screen.findByRole('button', { name: 'Clock out' }));
  const sheet = screen.getByRole('dialog');
  expect((within(sheet).getByLabelText('Hours on Job a') as HTMLInputElement).value).toBe('6');
  expect((within(sheet).getByLabelText('Hours on Job b') as HTMLInputElement).value).toBe('2');
  expect(sheet.textContent).toContain('You worked 8 h');
  fireEvent.change(within(sheet).getByLabelText('Hours on Job b'), { target: { value: '3' } });
  expect((within(sheet).getByLabelText('Hours on Job a') as HTMLInputElement).value).toBe('5');
  fireEvent.click(within(sheet).getByRole('button', { name: 'Save and submit' }));
  await waitFor(() => expect(api.save).toHaveBeenCalledWith({
    date: TUESDAY, start: '08:02', finish: '16:32', breakMinutes: 30, jobs: [{ taskId: 'a', hours: 5 }, { taskId: 'b', hours: 3 }], other: [], submitHours: 8,
  }));
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('says what is left over, and takes other work', async () => {
  api.time = '16:32';
  api.list.mockResolvedValue(hours({ clocks: [clock(TUESDAY, '08:02')] }));
  show({ tasks: [] });
  fireEvent.click(await screen.findByRole('button', { name: 'Clock out' }));
  const sheet = screen.getByRole('dialog');
  expect(sheet.textContent).toContain('8 h is not on a job yet');
  fireEvent.click(within(sheet).getByRole('button', { name: 'Add something else' }));
  fireEvent.change(within(sheet).getByLabelText('Main category'), { target: { value: MAIN_CATEGORIES[0] } });
  const type = within(sheet).getByLabelText('Type of work') as HTMLSelectElement;
  fireEvent.change(type, { target: { value: type.options[1]!.value } });
  fireEvent.click(within(sheet).getByRole('button', { name: 'Add it' }));
  expect(sheet.textContent).not.toContain('not on a job yet');
  fireEvent.click(within(sheet).getByRole('button', { name: 'Save and submit' }));
  await waitFor(() => expect(api.save).toHaveBeenCalledWith(expect.objectContaining({ jobs: [], other: [{ category: MAIN_CATEGORIES[0], activity: type.options[1]!.value, hours: 8 }], submitHours: 8 })));
});

it('keeps other work that is still on the phone when the day is opened again', async () => {
  api.time = '16:32';
  api.save.mockRejectedValue(new TypeError('no signal'));
  const other = [{ category: 'Orchards', activity: 'Pruning', hours: 8 }];
  localStorage.setItem('farm-clock-outbox:kit', JSON.stringify([{ taskId: `clock-${TUESDAY}`, queuedAt: 1, date: TUESDAY, start: '08:02', finish: '16:32', breakMinutes: 30, jobs: [], other, submitHours: 8 }]));
  show({ tasks: [] });
  fireEvent.click(await screen.findByRole('button', { name: 'Change' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save and submit' }));
  expect(JSON.parse(localStorage.getItem('farm-clock-outbox:kit')!)).toMatchObject([{ other, submitHours: 8 }]);
});

it('adds to other work of the same kind that is saved already', async () => {
  api.time = '16:32';
  api.list.mockResolvedValue(hours({ clocks: [clock(TUESDAY, '08:02')], entries: [{ memberId: 'kit', date: TUESDAY, taskId: 'other-1', taskTitle: 'Other', category: MAIN_CATEGORIES[0], activity: 'General admin', hours: 2 }] }));
  show({ tasks: [] });
  fireEvent.click(await screen.findByRole('button', { name: 'Clock out' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add something else' }));
  fireEvent.change(screen.getByLabelText('Main category'), { target: { value: MAIN_CATEGORIES[0] } });
  const type = screen.getByLabelText('Type of work') as HTMLSelectElement;
  fireEvent.change(type, { target: { value: 'General admin' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add it' }));
  expect((screen.getByLabelText('Hours on Other') as HTMLInputElement).value).toBe('8');
});

it('does not save a finish before the start', async () => {
  api.time = '16:32';
  api.list.mockResolvedValue(hours({ clocks: [clock(TUESDAY, '08:02')] }));
  show();
  fireEvent.click(await screen.findByRole('button', { name: 'Clock out' }));
  fireEvent.change(screen.getByLabelText('Finish'), { target: { value: '07:00' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save and submit' }));
  expect(screen.getByRole('alert').textContent).toBe('The finish has to be after the start.');
  expect(api.save).not.toHaveBeenCalled();
});

it('asks about yesterday when it was never finished', async () => {
  api.list.mockResolvedValue(hours({ clocks: [clock('2027-01-04', '08:00')] }));
  show();
  fireEvent.click(await screen.findByRole('button', { name: /never clocked out on Mon 4 Jan/ }));
  expect((screen.getByLabelText('Finish') as HTMLInputElement).value).toBe('16:30');
});

it('offers to fill in the whole day, or say there was no work, late on a work day', async () => {
  api.time = '15:30';
  show();
  await screen.findByRole('button', { name: 'Fill in my day' });
  fireEvent.click(screen.getByRole('button', { name: "I didn't work" }));
  await waitFor(() => expect(api.save).toHaveBeenCalledWith({ date: TUESDAY, start: '', finish: '', breakMinutes: 0, submitHours: 0 }));
});

it('opens the day to finish from the evening message', async () => {
  window.history.replaceState(null, '', `/?day=finish&date=${TUESDAY}`);
  show();
  expect(await screen.findByRole('dialog')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(window.location.search).toBe('');
});

it('shows a finished day, and only looks when a manager views as someone', async () => {
  api.list.mockResolvedValue(hours({ clocks: [clock(TUESDAY, '08:02', '16:32')], entries: [{ memberId: 'kit', date: TUESDAY, taskId: 'a', taskTitle: 'Job a', hours: 8 }], days: [{ memberId: 'kit', date: TUESDAY, hours: 8 }] }));
  show({ me: { ...me, viewing: true } });
  await waitFor(() => expect(card().textContent).toContain('8:02 to 16:32, 30 min break'));
  expect(card().textContent).toContain('Submitted, 8 h');
  expect((screen.getByRole('button', { name: 'Change' }) as HTMLButtonElement).disabled).toBe(true);
});
