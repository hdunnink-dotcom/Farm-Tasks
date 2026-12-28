import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { HoursEntry } from '@workspace/api-client-react';
import { aucklandDate } from '@workspace/planner-rules';
import { periodRange } from '@/lib/hours-summary';

const state = vi.hoisted(() => ({
  me: { clerkId: 'harnold', role: 'master', isManager: true, isHarnold: true } as Record<string, unknown>,
  listHours: vi.fn(),
  setMyOtherHours: vi.fn(),
  setMyTaskHours: vi.fn(),
  setMemberTaskHours: vi.fn(),
  setMemberOtherHours: vi.fn(),
  submitMyDay: vi.fn(),
  listFarmTasks: vi.fn(),
  wide: true,
  listeners: [] as Array<() => void>,
}));

vi.mock('@clerk/react', () => ({ useAuth: () => ({ isLoaded: true, isSignedIn: true }) }));
vi.mock('@/hooks/use-me', () => ({ useMe: () => ({ data: state.me }) }));
vi.mock('@/hooks/use-workers', () => ({ useWorkers: (enabled: boolean) => ({ data: enabled ? [
  { clerkId: 'harnold', displayName: 'Harnold', status: 'active' }, { clerkId: 'lou', displayName: 'Lou', status: 'active' }, { clerkId: 'kit', displayName: 'Kit', status: 'active' }, { clerkId: 'noa', displayName: 'Noa', status: 'invited' },
] : undefined }) }));
vi.mock('@/components/farm-planner', () => ({
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
  PlannerShell: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock('@workspace/api-client-react', () => ({
  getListHoursQueryKey: (params: unknown) => ['/api/hours', params],
  listHours: state.listHours,
  setMyOtherHours: state.setMyOtherHours,
  setMyTaskHours: state.setMyTaskHours,
  setMemberTaskHours: state.setMemberTaskHours,
  setMemberOtherHours: state.setMemberOtherHours,
  submitMyDay: state.submitMyDay,
  listFarmTasks: state.listFarmTasks,
  getListFarmTasksQueryKey: () => ['/api/tasks'],
  getGetWorkTypesQueryKey: () => ['/api/work-types'],
  useGetWorkTypes: () => ({ data: undefined }),
}));

vi.mock('@/components/hours/month-panel', () => ({ MonthPanel: ({ month }: { month: string }) => <div data-testid="month-panel">{month}</div> }));

import HoursPage from './hours';

const today = aucklandDate(new Date());
const entry = (extra: Partial<HoursEntry>): HoursEntry => ({
  memberId: 'kit', memberName: 'Kit', taskId: 'other-farm-management-general-admin', taskTitle: 'Farm management: General admin', date: today, hours: 2,
  note: 'Reply emails', savedOn: today, changed: false, changedByName: '', category: 'Farm management', location: '', activity: 'General admin', ...extra,
});

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><HoursPage /></QueryClientProvider>);
}

beforeEach(() => {
  vi.clearAllMocks();
  state.me = { clerkId: 'harnold', role: 'master', isManager: true, isHarnold: true };
  state.wide = true;
  state.listeners = [];
  state.listHours.mockImplementation(async (params: { from: string; to: string }) => ({ ...params, entries: [], history: [], days: [] }));
  state.submitMyDay.mockResolvedValue({});
  state.listFarmTasks.mockResolvedValue({ tasks: [] });
  state.setMyOtherHours.mockResolvedValue({});
  state.setMyTaskHours.mockResolvedValue({});
  state.setMemberTaskHours.mockResolvedValue({});
  state.setMemberOtherHours.mockResolvedValue({});
  window.matchMedia = vi.fn().mockImplementation(() => ({
    get matches() { return state.wide; },
    addEventListener: (_type: string, listener: () => void) => { state.listeners.push(listener); },
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
});
afterEach(cleanup);

describe('HoursPage', () => {
  it('Harnold on a wide screen gets the wide view and can load a month', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Month' }));
    const month = periodRange('month', today);
    await waitFor(() => expect(state.listHours).toHaveBeenCalledWith({ from: month.from, to: month.to }));
  });

  it('shows the month check to Harnold only, and in the month view only', async () => {
    renderPage();
    const month = await screen.findByRole('button', { name: 'Month' });
    expect(screen.queryByTestId('month-panel')).toBeNull();
    fireEvent.click(month);
    expect(screen.getByTestId('month-panel').textContent).toBe(today.slice(0, 7));
    cleanup();
    state.me = { clerkId: 'ari', role: 'manager', isManager: true, isHarnold: false };
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Month' }));
    expect(screen.queryByTestId('month-panel')).toBeNull();
  });

  it('a narrow screen keeps the normal week view', async () => {
    state.wide = false;
    renderPage();
    await screen.findByRole('button', { name: 'Previous week' });
    expect(screen.queryByRole('button', { name: 'Month' })).toBeNull();
  });

  it('narrowing the window in month view goes back to this week', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Month' }));
    state.wide = false;
    state.listeners.forEach((listener) => listener());
    const week = periodRange('week', today);
    await waitFor(() => expect(state.listHours).toHaveBeenCalledWith({ from: week.from, to: week.to }));
    expect(screen.queryByRole('button', { name: 'Month' })).toBeNull();
  });

  it('crew never get the wide view', async () => {
    state.me = { clerkId: 'kit', role: 'worker', isManager: false, isHarnold: false };
    renderPage();
    await screen.findByRole('button', { name: 'Previous week' });
    expect(screen.queryByRole('button', { name: 'Month' })).toBeNull();
  });

  it('shows my own day and submits it', async () => {
    state.me = { clerkId: 'kit', role: 'worker', isManager: false, isHarnold: false };
    state.wide = false;
    state.listHours.mockImplementation(async (params: { from: string; to: string }) => ({ ...params, entries: [entry({}), entry({ memberId: 'lou' })], history: [], days: [] }));
    renderPage();
    await waitFor(() => expect(screen.getByTestId('my-day-total').textContent).toBe('Total2 h'));
    fireEvent.click(screen.getByRole('button', { name: 'Submit my hours' }));
    await waitFor(() => expect(state.submitMyDay).toHaveBeenCalledWith({ date: today, hours: 2 }));
  });

  describe('the hours of the crew', () => {
    const job = { id: 'mow', task: 'Mow rows', group: 'Orchards', done: false, scheduledDates: [today], calendarStart: '', assigneeIds: ['lou'] };
    const pick = async (name: string) => fireEvent.change(await screen.findByLabelText('Whose hours'), { target: { value: name } });

    it('a manager picks a person and adds hours on their job', async () => {
      state.listFarmTasks.mockResolvedValue({ tasks: [job] });
      renderPage();
      await pick('lou');
      expect([...screen.getByLabelText<HTMLSelectElement>('Whose hours').options].map((option) => option.textContent)).toEqual(['My own', 'Kit', 'Lou']);
      fireEvent.change(await screen.findByLabelText('Hours on Mow rows'), { target: { value: '6' } });
      fireEvent.click(screen.getByRole('button', { name: 'Add hours on Mow rows' }));
      await waitFor(() => expect(state.setMemberTaskHours).toHaveBeenCalledWith('lou', 'mow', { date: today, hours: 6 }));
      expect(state.setMyTaskHours).not.toHaveBeenCalled();
      // Only the person can submit their own day.
      expect(screen.queryByRole('button', { name: /work this day|Submit/ })).toBeNull();
      expect(screen.getByText('Lou has not submitted this day.')).toBeTruthy();
    });

    it('a manager adds hours not on a job for a person', async () => {
      renderPage();
      await pick('kit');
      fireEvent.click(await screen.findByRole('button', { name: 'Add other hours' }));
      fireEvent.change(await screen.findByLabelText('Main category'), { target: { value: 'Gullies & Natives' } });
      fireEvent.change(screen.getAllByLabelText('Type of work').at(-1)!, { target: { value: 'Trapping and pest control' } });
      fireEvent.change(screen.getAllByLabelText('Hours').at(-1)!, { target: { value: '1.5' } });
      fireEvent.click(screen.getByRole('button', { name: 'Add hours' }));
      await waitFor(() => expect(state.setMemberOtherHours).toHaveBeenCalledWith('kit', { date: today, hours: 1.5, category: 'Gullies & Natives', activity: 'Trapping and pest control', note: '' }));
      expect(state.setMyOtherHours).not.toHaveBeenCalled();
    });

    it('a manager finds any job for a person, also one they were not on', async () => {
      state.listFarmTasks.mockResolvedValue({ tasks: [{ ...job, assigneeIds: ['kit'] }, { ...job, id: 'fence', task: 'Fix fence', assigneeIds: ['kit'] }] });
      renderPage();
      await pick('lou');
      expect(screen.queryByLabelText('Hours on Mow rows')).toBeNull();
      fireEvent.change(await screen.findByLabelText('Find another job'), { target: { value: 'mow' } });
      fireEvent.change(await screen.findByLabelText('Hours on Mow rows'), { target: { value: '2' } });
      expect(screen.queryByLabelText('Hours on Fix fence')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Add hours on Mow rows' }));
      await waitFor(() => expect(state.setMemberTaskHours).toHaveBeenCalledWith('lou', 'mow', { date: today, hours: 2 }));
    });

    it('everyone is in the table, and a tap on a day opens it', async () => {
      for (const wide of [true, false]) {
        state.wide = wide;
        renderPage();
        const row = await screen.findByTestId(wide ? 'wide-row-lou' : 'hours-row-lou');
        fireEvent.click(within(row).getAllByRole('button', { name: /^Lou, .*: no hours/ })[0]!);
        expect(screen.getByLabelText<HTMLSelectElement>('Whose hours').value).toBe('lou');
        cleanup();
      }
    });

    it('crew cannot pick anyone', async () => {
      state.me = { clerkId: 'kit', role: 'worker', isManager: false, isHarnold: false };
      renderPage();
      await screen.findByTestId('my-day');
      expect(screen.queryByLabelText('Whose hours')).toBeNull();
    });
  });

  it('anyone can add other hours', async () => {
    state.me = { clerkId: 'kit', role: 'worker', isManager: false, isHarnold: false };
    state.wide = false;
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Add other hours' }));
    fireEvent.change(await screen.findByLabelText('Main category'), { target: { value: 'Gullies & Natives' } });
    fireEvent.change(screen.getAllByLabelText('Type of work').at(-1)!, { target: { value: 'Trapping and pest control' } });
    fireEvent.change(screen.getAllByLabelText('Hours').at(-1)!, { target: { value: '1.5' } });
    fireEvent.change(screen.getAllByLabelText('Note').at(-1)!, { target: { value: 'Checked the traps' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add hours' }));
    await waitFor(() => expect(state.setMyOtherHours).toHaveBeenCalledWith({ date: today, hours: 1.5, category: 'Gullies & Natives', activity: 'Trapping and pest control', note: 'Checked the traps' }));
  });

  it('changing the activity on other hours moves them to the new activity', async () => {
    state.me = { clerkId: 'kit', role: 'worker', isManager: false, isHarnold: false };
    state.wide = false;
    state.listHours.mockImplementation(async (params: { from: string; to: string }) => ({ ...params, entries: [entry({})], history: [] }));
    renderPage();
    fireEvent.click((await screen.findAllByRole('button', { name: /^Change Farm management: General admin/ }))[0]);
    fireEvent.change(screen.getAllByLabelText('Type of work')[0], { target: { value: 'Budget and reporting' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    // One call naming the entry it changes: the server moves it in one go, so no hours are lost or doubled.
    await waitFor(() => expect(state.setMyOtherHours).toHaveBeenCalledTimes(1));
    expect(state.setMyOtherHours.mock.calls[0][0]).toEqual({
      date: today, hours: 2, category: 'Farm management', activity: 'Budget and reporting', note: 'Reply emails', replacesTaskId: entry({}).taskId,
    });
    expect(state.setMyTaskHours).not.toHaveBeenCalled();
  });

  it('prints the month timesheets, then clears the print view after printing', async () => {
    const print = vi.fn();
    window.print = print;
    state.listHours.mockImplementation(async (params: { from: string; to: string }) => ({ ...params, entries: [entry({ memberId: 'kit' })], history: [] }));
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Month' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Print timesheets' }));
    await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId('timesheet-summary')).toBeTruthy();
    expect(screen.getByTestId('timesheet-page-kit')).toBeTruthy();
    window.dispatchEvent(new Event('afterprint'));
    await waitFor(() => expect(screen.queryByTestId('timesheet-summary')).toBeNull());
  });
});
