import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  routeSearch: 'edit=task-a',
  setLocation: vi.fn(),
  defaults: {
    urgency: 'All',
    view: 'open',
    groupFilter: 'All groups',
    monthFilter: 'current',
    calendarScope: 'month',
    weekStart: '2026-08-24',
    sourceFilter: 'All',
    overdueFilter: false,
    sort: 'priority',
  },
  preferences: {
    urgency: 'All',
    view: 'open',
    groupFilter: 'All groups',
    monthFilter: 'current',
    calendarScope: 'month',
    weekStart: '2026-08-24',
    sourceFilter: 'All',
    overdueFilter: false,
    sort: 'priority',
  },
  query: {
    data: undefined as { tasks: Array<Record<string, unknown>>; source: string } | undefined,
    isSuccess: false,
    isError: false,
    isFetching: true,
    isLoading: true,
    refetch: vi.fn(),
  },
  offlineTasks: [] as Array<Record<string, unknown>>,
  serverChecked: false,
  removeTask: vi.fn(async () => undefined),
    settings: undefined as { groups: string[]; locations: string[] } | undefined,
}));

vi.mock('wouter', () => ({
  useLocation: () => ['/jobs', state.setLocation],
  useSearch: () => state.routeSearch,
}));

vi.mock('@/hooks/use-me', () => ({
  useMe: () => ({ data: { role: 'master', clerkId: 'owner-a' } }),
}));

vi.mock('@/hooks/use-workers', () => ({
  useWorkers: () => ({ data: [] }),
}));

vi.mock('@clerk/react', () => ({
  useAuth: () => ({ isLoaded: true, isSignedIn: true, userId: 'owner-a' }),
  useClerk: () => ({ session: { touch: vi.fn() }, openSignIn: vi.fn() }),
}));

vi.mock('@/hooks/use-places', () => ({ usePlaces: () => ({ data: [] }) }));
vi.mock('@/hooks/use-farm-jobs', () => ({ useFarmJobs: () => ({ data: undefined }) }));

vi.mock('@tanstack/react-query', () => ({
  useQuery: () => ({ data: undefined }),
  useQueryClient: () => ({
    invalidateQueries: vi.fn(),
    setQueryData: vi.fn(),
  }),
}));

vi.mock('@workspace/api-client-react', () => ({
  getGetFarmTaskSummaryQueryKey: () => ['/api/tasks/summary'],
  getGetFarmSettingsQueryKey: () => ['/api/farm-settings'],
  getListFarmTasksQueryKey: () => ['/api/tasks'],
  useListFarmTasks: () => state.query,
  useGetFarmSettings: () => ({ data: state.settings }),
  useRequestFarmAttachmentUpload: () => ({ mutateAsync: vi.fn() }),
  useCompleteFarmAttachmentUpload: () => ({ mutateAsync: vi.fn() }),
  customFetch: vi.fn(async (path: string) => path === '/api/me'
    ? { role: 'master', clerkId: 'owner-a' }
    : []),
}));

vi.mock('@/lib/offline-fieldbook', () => {
  return {
    defaultTaskViewPreferences: () => state.defaults,
    normalizeTaskViewPreferences: (value: typeof state.preferences) => value,
    readTaskViewPreferences: async () => state.preferences,
    writeTaskViewPreferences: async () => undefined,
    useOfflineFieldbook: () => ({
      readyForScope: true,
      online: true,
      hydrated: true,
      tasks: state.offlineTasks,
      pendingCount: 0,
      syncing: false,
      retrying: false,
      syncError: '',
      authRequired: false,
      serverChecked: state.serverChecked,
      source: 'Google Sheets',
      sourceUrl: 'https://docs.google.com/spreadsheets/d/test',
      failedMutations: [],
      conflicts: [],
      refresh: vi.fn(),
      refetch: vi.fn(),
      saveTask: vi.fn(),
      removeTask: state.removeTask,
      resolveConflict: vi.fn(),
    }),
  };
});

vi.mock('@/components/farm-planner', () => ({
  PlannerShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  PageHeader: () => <div />,
  ConflictNotice: () => null,
  EmptyState: () => null,
  ErrorState: () => null,
  SourcePill: () => null,
  SyncNotice: () => null,
      RetryPendingChangesButton: () => null,
  TaskCard: ({ task, onDelete }: { task: { id: string; task: string }; onDelete: () => void }) => <div data-testid={`task-card-${task.id}`}>{task.task}<button type="button" onClick={onDelete}>Confirmed delete {task.id}</button></div>,
  TaskSkeleton: () => <div data-testid="tasks-loading" />,
  UrgencyPill: () => null,
  TaskDetailsDialog: () => null,
}));

vi.mock('@/components/task-form-dialog', () => ({
  TaskFormDialog: ({ open, task }: { open: boolean; task?: { task?: string } }) => open
    ? <div data-testid="full-task-editor">{task?.task}</div>
    : null,
}));

vi.mock('@/components/compact-task-create', () => ({ CompactTaskCreate: () => null }));
vi.mock('@/components/print-planner', () => ({ PrintPlanner: () => null }));

import TasksPage, { resolveEditTaskHandoff } from './tasks';

afterEach(() => {
  cleanup();
  state.routeSearch = 'edit=task-a';
  state.setLocation.mockReset();
  state.preferences = { ...state.defaults };
  state.settings = undefined;
  state.query.data = undefined;
  state.query.isSuccess = false;
  state.query.isError = false;
  state.query.isFetching = true;
  state.query.isLoading = true;
  state.offlineTasks = [];
  state.serverChecked = false;
});

describe('task editor handoff', () => {
  it('waits for account-scoped tasks before resolving the selected task', () => {
    const tasks = [{ id: 'task-a', title: 'Prune row' }];

    expect(resolveEditTaskHandoff('task-a', [], false)).toBe('waiting');
    expect(resolveEditTaskHandoff('task-a', tasks, true)).toBe(tasks[0]);
  });

  it('navigates from an edit URL into the full editor after tasks finish loading', async () => {
    const view = render(<TasksPage />);
    await act(async () => undefined);

    expect(screen.queryByTestId('full-task-editor')).toBeNull();

    state.offlineTasks = [{
        id: 'task-a',
        task: 'Prune row',
        group: 'Orchards',
        done: false,
        urgency: 'Medium',
        month: '',
        location: '',
        notes: '',
        link: '',
        subtasks: [],
        attachments: [],
        source: 'Google Sheets',
        calendarEventId: '',
        calendarRecurringEventId: '',
        calendarStart: '2026-08-30',
        calendarUpdated: '',
        updatedAt: '2026-08-30T00:00:00.000Z',
        assigneeId: 'worker-a',
        assigneeName: 'Aroha',
        assigneeIds: ['worker-a'],
        assigneeNames: ['Aroha'],
      }];
    state.query.isSuccess = true;
    state.query.isFetching = false;
    state.query.isLoading = false;
    state.serverChecked = true;
    view.rerender(<TasksPage />);

    expect((await screen.findByTestId('full-task-editor')).textContent).toContain('Prune row');
    await waitFor(() => expect(state.setLocation).toHaveBeenCalledWith('/jobs', { replace: true }));
  });

  it('reports a missing task only after task data is ready', () => {
    expect(resolveEditTaskHandoff('missing-task', [], false)).toBe('waiting');
    expect(resolveEditTaskHandoff('missing-task', [], true)).toBeNull();
  });
});

describe('Jobs', () => {
  const task = (id: string, title: string, location: string, notes: string) => ({
    id,
    task: title,
    group: 'Orchards',
    done: false,
    urgency: 'Medium',
    month: '',
    location,
    notes,
    link: '',
    subtasks: [],
    attachments: [],
    source: 'Google Sheets',
    calendarEventId: '',
    calendarRecurringEventId: '',
    calendarStart: '2026-08-30',
    calendarUpdated: '',
    updatedAt: '2026-08-30T00:00:00.000Z',
    assigneeId: '',
    assigneeName: '',
    assigneeIds: [] as string[],
    assigneeNames: [] as string[],
  });

  function renderReadyTasks(taskRows = [
    task('task-a', 'Prune pear row', 'North orchard', 'Bring loppers'),
    task('task-b', 'Prepare audit papers', 'Office', 'BioGro checklist'),
  ], search = '') {
    state.routeSearch = search;
    state.offlineTasks = taskRows;
    state.query.isSuccess = true;
    state.query.isFetching = false;
    state.query.isLoading = false;
    state.serverChecked = true;
    return render(<TasksPage />);
  }

  it('has one search box above the list', async () => {
    renderReadyTasks();
    await screen.findByTestId('task-card-task-a');
    expect(screen.getAllByRole('searchbox')).toHaveLength(1);
    expect(screen.queryByTestId('find-summary')).toBeNull();
  });

  it('does not ask again once Delete is confirmed on the card', async () => {
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderReadyTasks();
    await screen.findByTestId('task-card-task-a');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirmed delete task-a' })); });
    expect(ask).not.toHaveBeenCalled();
    expect(state.removeTask).toHaveBeenCalledWith(expect.objectContaining({ id: 'task-a' }));
    ask.mockRestore();
  });

  it('puts the search in the address, so going back brings it up again', async () => {
    renderReadyTasks();
    await screen.findByTestId('task-card-task-a');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'biogro' } });
    expect(state.setLocation).toHaveBeenCalledWith('/jobs?text=biogro', { replace: true });
  });

  it('answers a search with every job that fits, whatever its month, instead of the list', async () => {
    const done = { ...task('task-c', 'BioGro audit', 'Office', ''), done: true, calendarStart: '2025-03-04' };
    renderReadyTasks([task('task-a', 'Prune pear row', 'North orchard', ''), done as never], 'text=biogro');
    expect((await screen.findByTestId('found-task-c')).textContent).toContain('BioGro audit');
    expect(screen.queryByTestId('task-card-task-a')).toBeNull();
    expect(screen.queryByTestId('button-calendar-month')).toBeNull();
  });

  it('offers the month in the list once, also when it has no jobs', async () => {
    renderReadyTasks();
    await screen.findByTestId('task-card-task-a');
    fireEvent.click(screen.getByRole('button', { name: 'Next period' }));
    const picker = screen.getByRole('combobox', { name: 'Go to month' }) as HTMLSelectElement;
    expect(picker.selectedOptions[0].value).toMatch(/^\d{4}-\d{2}$/);
    expect(screen.queryByTestId('text-active-period')).toBeNull();
  });

  it('keeps the category and priority filters on while searching', async () => {
    renderReadyTasks([task('task-a', 'Prune pear row', '', ''), { ...task('task-b', 'Prune the hedge', '', ''), group: 'Gardens' }], 'text=prune');
    await screen.findByTestId('found-task-a');
    fireEvent.change(screen.getByTestId('select-filter-group'), { target: { value: 'Gardens' } });
    expect(screen.queryByTestId('found-task-a')).toBeNull();
    expect(screen.getByTestId('found-task-b')).toBeTruthy();
  });

  it('keeps task filter options in the configured Farm Defaults order', async () => {
    state.settings = {
      groups: ['Planting', 'Orchards', 'Repair'],
      locations: ['South block', 'North block'],
    };
    renderReadyTasks([
      task('task-a', 'Prune pear row', 'South block', 'Bring loppers'),
      task('task-b', 'Prepare audit papers', 'North block', 'BioGro checklist'),
    ]);

    expect(Array.from((screen.getByTestId('select-filter-group') as HTMLSelectElement).options, (option) => option.value))
      .toEqual(['All groups', 'Planting', 'Orchards', 'Repair']);
  });

  it('announces restored calendar and task view selections', async () => {
    state.preferences = {
      ...state.defaults,
      calendarScope: 'unscheduled',
      monthFilter: 'unscheduled',
      view: 'done',
    };
    renderReadyTasks();

    const unscheduledButton = screen.getByTestId('button-calendar-unscheduled');
    await waitFor(() => expect(unscheduledButton.getAttribute('aria-pressed')).toBe('true'));
    expect(screen.getByTestId('button-calendar-month').getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('button-calendar-week').getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('button-view-open').getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('button-view-all').getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('button-view-done').getAttribute('aria-pressed')).toBe('true');
  });
});
