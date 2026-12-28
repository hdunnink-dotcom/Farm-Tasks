import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const farmSettingsState = vi.hoisted(() => ({ data: undefined as {
  groups: string[];
  locations: string[];
  defaultGroup: string;
  defaultUrgency: 'Urgent' | 'High' | 'Medium' | 'Low';
  defaultLocation: string;
} | undefined }));
const attachmentMutation = vi.hoisted(() => ({ mutateAsync: vi.fn() }));
const queryClient = vi.hoisted(() => ({ invalidateQueries: vi.fn() }));
const saveSavedMix = vi.hoisted(() => vi.fn());

vi.mock('@clerk/react', () => ({ useAuth: () => ({ isSignedIn: true }) }));
vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => queryClient }));
vi.mock('@workspace/api-client-react', () => ({
  getGetWorkTypesQueryKey: () => ['/api/work-types'],
  useGetWorkTypes: () => ({ data: farmSettingsState.data ? { categories: farmSettingsState.data.groups, workTypes: {}, defaultCategory: farmSettingsState.data.defaultGroup } : undefined }),
  getGetFarmSettingsQueryKey: () => ['/api/farm-settings'],
  getListFarmTasksQueryKey: () => ['/api/tasks'],
  useGetFarmSettings: () => ({ data: farmSettingsState.data }),
  useRequestFarmAttachmentUpload: () => ({ mutateAsync: vi.fn() }),
  useCompleteFarmAttachmentUpload: () => ({ mutateAsync: vi.fn() }),
  useDeleteFarmAttachment: () => ({ ...attachmentMutation, isPending: false }),
  saveSavedMix,
}));

import { TaskFormDialog } from './task-form-dialog';
import { TEST_PLACES } from './place-test-data';

afterEach(() => {
  cleanup();
  farmSettingsState.data = undefined;
  attachmentMutation.mutateAsync.mockReset();
  queryClient.invalidateQueries.mockReset();
  vi.unstubAllGlobals();
});

describe('TaskFormDialog assignment', () => {
  it('shows an accessible team picker and keeps canonical and legacy assignment fields aligned', () => {
    const onSave = vi.fn();
    render(
      <TaskFormDialog
        open
        onClose={vi.fn()}
        onSave={onSave}
        canAssign
        workers={[
          { clerkId: 'worker-a', displayName: 'Aroha', status: 'active' },
          { clerkId: 'worker-b', displayName: 'Ben', status: 'invited' },
        ]}
        task={{
          id: 'task-1',
          task: 'Prune row',
          group: 'Orchards',
          done: false,
          urgency: 'Medium',
          month: '',
          location: '',
          latitude: null,
          longitude: null,
          locationCapturedAt: null,
          atlasLink: '',
          notes: '',
          link: '',
          subtasks: [],
          calendarStart: '',
          scheduledDates: [],
          repeatWeekly: false,
          assigneeId: 'worker-a',
          assigneeName: 'Aroha',
          attachments: [],
          source: 'Manual',
          calendarEventId: '',
          calendarRecurringEventId: '',
          calendarUpdated: '',
          updatedAt: '',
          assigneeIds: ['worker-a'],
          assigneeNames: ['Aroha'],
        }}
      />,
    );

    expect(screen.getByRole('group', { name: 'Assigned team' })).toBeTruthy();
    const aroha = screen.getByRole('checkbox', { name: 'Aroha' }) as HTMLInputElement;
    const ben = screen.getByRole('checkbox', { name: 'Ben (Invited)' }) as HTMLInputElement;
    expect(aroha.checked).toBe(true);
    fireEvent.click(ben);
    fireEvent.submit(screen.getByTestId('button-save-task').closest('form')!);
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      assigneeIds: ['worker-a', 'worker-b'],
      assigneeNames: ['Aroha', 'Ben'],
      assigneeId: 'worker-a',
      assigneeName: 'Aroha',
    }), []);
  });

  it('shows workers their assigned team without allowing changes', () => {
    render(
      <TaskFormDialog
        open
        onClose={vi.fn()}
        onSave={vi.fn()}
        task={{
          id: 'task-2',
          task: 'Move irrigation',
          group: 'Orchards',
          done: false,
          urgency: 'Medium',
          month: '',
          location: '',
          notes: '',
          link: '',
          subtasks: [],
          attachments: [],
          source: 'Manual',
          calendarEventId: '',
          calendarRecurringEventId: '',
          calendarStart: '',
          scheduledDates: [],
          calendarUpdated: '',
          updatedAt: '',
          assigneeId: 'worker-a',
          assigneeName: 'Aroha',
          assigneeIds: ['worker-a', 'worker-b'],
          assigneeNames: ['Aroha', 'Ben'],
        }}
      />,
    );
    expect(screen.getByTestId('readonly-task-assignees').textContent).toBe('Aroha, Ben');
    expect(screen.queryByTestId('checkbox-task-assignee-worker-a')).toBeNull();
  });

  it('retains compact handoff values when opening the full editor', () => {
    render(<TaskFormDialog open onClose={vi.fn()} onSave={vi.fn()} canAssign workers={[
      { clerkId: 'worker-a', displayName: 'Aroha', status: 'active' },
      { clerkId: 'worker-b', displayName: 'Ben', status: 'invited' },
    ]} initialDraft={{ task: 'Check fence line', calendarStart: '2026-04-13', assigneeIds: ['worker-a', 'worker-b'], assigneeNames: ['Aroha', 'Ben'], assigneeId: 'worker-a', assigneeName: 'Aroha' }} />);
    expect((screen.getByTestId('input-task-name') as HTMLInputElement).value).toBe('Check fence line');
    expect(screen.getByTestId('checkbox-task-assignee-worker-a')).toHaveProperty('checked', true);
    expect(screen.getByTestId('checkbox-task-assignee-worker-b')).toHaveProperty('checked', true);
  });
});

describe('TaskFormDialog schedule', () => {
  function submitSchedule(calendarStart: string) {
    const onSave = vi.fn();
    render(<TaskFormDialog open onClose={vi.fn()} onSave={onSave} initialDraft={{ task: 'Check fence', calendarStart }} />);
    fireEvent.submit(screen.getByTestId('button-save-task').closest('form')!);
    return onSave;
  }

  it('saves an unscheduled task and a date-only task', () => {
    expect(submitSchedule('').mock.calls[0][0]).toEqual(expect.objectContaining({ calendarStart: '' }));
    cleanup();
    expect(submitSchedule('2026-08-30').mock.calls[0][0]).toEqual(expect.objectContaining({ calendarStart: '2026-08-30' }));
  });

  it('saves one linked task across multiple selected days', () => {
    const onSave = vi.fn();
    render(<TaskFormDialog open onClose={vi.fn()} onSave={onSave} initialDraft={{ task: 'Prune shelter belt', calendarStart: '2026-08-30' }} />);

    fireEvent.change(screen.getByLabelText('Linked task date'), { target: { value: '2026-09-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add day' }));
    expect(screen.getByRole('list', { name: 'Linked scheduled days' }).textContent).toContain('1 Sept 2026');

    fireEvent.submit(screen.getByTestId('button-save-task').closest('form')!);
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      calendarStart: '2026-08-30',
      scheduledDates: ['2026-08-30', '2026-09-01'],
    }), []);
  });

  it('replaces the primary day without retaining it as an implicit linked day', () => {
    const onSave = vi.fn();
    render(<TaskFormDialog open onClose={vi.fn()} onSave={onSave} initialDraft={{ task: 'Prune shelter belt', calendarStart: '2026-08-30' }} />);

    fireEvent.change(screen.getByLabelText('Linked task date'), { target: { value: '2026-09-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add day' }));
    fireEvent.click(screen.getByRole('button', { name: 'Choose 2026-08-31' }));
    fireEvent.submit(screen.getByTestId('button-save-task').closest('form')!);

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      calendarStart: '2026-08-31',
      scheduledDates: ['2026-08-31', '2026-09-01'],
    }), []);
  });

  it('allows a recurring task date to be changed without creating a second day', () => {
    const onSave = vi.fn();
    render(<TaskFormDialog open onClose={vi.fn()} onSave={onSave} task={{
      id: 'weekly-task', task: 'Check traps', group: 'Orchards', done: false, urgency: 'Medium',
      month: '', location: '', notes: '', link: '', subtasks: [], attachments: [], source: 'Manual',
      calendarEventId: '', calendarRecurringEventId: '', calendarStart: '2026-08-30',
      scheduledDates: ['2026-08-30'], recurrence: 'weekly', repeatWeekly: true,
      calendarUpdated: '', updatedAt: '', assigneeId: '', assigneeName: '',
    }} />);

    fireEvent.click(screen.getByRole('button', { name: 'Choose 2026-08-31' }));
    fireEvent.submit(screen.getByTestId('button-save-task').closest('form')!);

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      calendarStart: '2026-08-31',
      scheduledDates: ['2026-08-31'],
      recurrence: 'weekly',
    }), []);
  });

  it('allows an existing stored Auckland instant to be saved unchanged', () => {
    const onSave = submitSchedule('2026-04-05T21:30:00.000Z');

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      calendarStart: '2026-04-05T21:30:00.000Z',
    }), []);
  });

  it('normalizes a valid local Auckland date-time before saving', () => {
    const onSave = submitSchedule('2026-04-06T09:30');

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      calendarStart: '2026-04-05T21:30:00.000Z',
    }), []);
  });

  it('rejects impossible dates and DST-skipped Auckland times with clear copy', () => {
    const onSave = submitSchedule('2026-09-27T02:30');

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByTestId('when-section')).toBeTruthy();
    expect(screen.getByText('Enter a valid Pacific/Auckland date and optional time.')).toBeTruthy();

    cleanup();
    const invalidDateSave = submitSchedule('2026-02-30');
    expect(invalidDateSave).not.toHaveBeenCalled();
  });

  it('offers every recurrence interval and requires a schedule for recurring tasks', () => {
    const onSave = vi.fn();
    render(<TaskFormDialog open onClose={vi.fn()} onSave={onSave} initialDraft={{ task: 'Check traps' }} />);
    const recurrence = screen.getByTestId('select-task-recurrence');
    expect(recurrence.getAttribute('role')).toBe('combobox');
    fireEvent.click(recurrence);
    expect(screen.getByRole('option', { name: 'Every month' })).toBeTruthy();
    fireEvent.click(screen.getByRole('option', { name: 'Every month' }));
    fireEvent.submit(screen.getByTestId('button-save-task').closest('form')!);
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText('Recurring tasks require one scheduled date and time.')).toBeTruthy();
  });

  it('explains next to the button why a repeating task without a date was not saved', () => {
    const onSave = vi.fn();
    render(<TaskFormDialog open onClose={vi.fn()} onSave={onSave} initialDraft={{ task: 'Check traps', recurrence: 'monthly' }} />);
    fireEvent.click(screen.getByTestId('button-save-task'));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByTestId('status-form-validation').textContent).toContain('A repeating task needs a scheduled date');
  });

  it('saves a pin pasted from Google Maps', () => {
    const onSave = vi.fn();
    render(<TaskFormDialog open onClose={vi.fn()} onSave={onSave} initialDraft={{ task: 'Check traps' }} />);
    fireEvent.change(screen.getByTestId('input-task-coordinates'), { target: { value: '-41.21045819015103, 172.90732378195517' } });
    fireEvent.click(screen.getByTestId('button-save-task'));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ latitude: -41.210458, longitude: 172.907324 }), []);
  });

  it('explains unrecognised coordinates next to the button', () => {
    const onSave = vi.fn();
    render(<TaskFormDialog open onClose={vi.fn()} onSave={onSave} initialDraft={{ task: 'Check traps' }} />);
    fireEvent.change(screen.getByTestId('input-task-coordinates'), { target: { value: 'near the gate' } });
    fireEvent.click(screen.getByTestId('button-save-task'));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByTestId('status-form-validation').textContent).toContain('coordinates were not recognised');
  });

  it('adds https:// to links pasted without it instead of blocking the save', () => {
    const onSave = vi.fn();
    render(<TaskFormDialog open onClose={vi.fn()} onSave={onSave} initialDraft={{ task: 'Check traps' }} />);
    fireEvent.change(screen.getByTestId('input-task-atlas-link'), { target: { value: 'atlas.co/maps/abc' } });
    fireEvent.change(screen.getByTestId('input-task-link'), { target: { value: 'www.biogro.co.nz' } });
    fireEvent.click(screen.getByTestId('button-save-task'));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ atlasLink: 'https://atlas.co/maps/abc', link: 'https://www.biogro.co.nz' }), []);
  });

  it('asks for a task name next to the button instead of greying it out', () => {
    const onSave = vi.fn();
    render(<TaskFormDialog open onClose={vi.fn()} onSave={onSave} />);
    expect(screen.getByTestId('button-save-task')).toHaveProperty('disabled', false);
    fireEvent.click(screen.getByTestId('button-save-task'));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByTestId('status-form-validation').textContent).toContain('Give the task a name');
  });

  it('maps legacy weekly tasks to weekly and saves the canonical recurrence', () => {
    const onSave = vi.fn();
    render(<TaskFormDialog open onClose={vi.fn()} onSave={onSave} initialDraft={{ task: 'Check traps', calendarStart: '2026-09-14', repeatWeekly: true }} />);
    expect(screen.getByTestId('select-task-recurrence').getAttribute('role')).toBe('combobox');
    fireEvent.click(screen.getByTestId('select-task-recurrence'));
    expect(screen.getByRole('option', { name: 'Every 6 months' })).toBeTruthy();
    fireEvent.click(screen.getByRole('option', { name: 'Every 3 months' }));
    fireEvent.submit(screen.getByTestId('button-save-task').closest('form')!);
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      recurrence: 'quarterly',
      repeatWeekly: false,
      calendarStart: '2026-09-14',
    }), []);
  });

  it('lets an imported calendar task repeat now the calendar link is off', () => {
    render(<TaskFormDialog open onClose={vi.fn()} onSave={vi.fn()} task={{
      id: 'calendar-1', task: 'Calendar task', group: 'Orchards', done: false, urgency: 'Medium',
      month: '', location: '', notes: '', link: '', subtasks: [], attachments: [], source: 'Google Calendar',
      calendarEventId: 'event-1', calendarRecurringEventId: '', calendarStart: '2026-09-14',
      scheduledDates: ['2026-09-14'],
      calendarUpdated: '', updatedAt: '', assigneeId: '', assigneeName: '',
    }} />);
    expect(screen.getByTestId('select-task-recurrence').hasAttribute('data-disabled')).toBe(false);
    expect(screen.queryByText('Imported calendar tasks cannot become manual recurring routines.')).toBeNull();
  });

  it('awaits an asynchronous save and shows failures without leaving the button stuck', async () => {
    const onSave = vi.fn().mockRejectedValue(new Error('The photo upload could not finish.'));
    render(<TaskFormDialog open onClose={vi.fn()} onSave={onSave} initialDraft={{ task: 'Photograph broken gate' }} />);

    fireEvent.submit(screen.getByTestId('button-save-task').closest('form')!);
    expect(screen.getByTestId('button-save-task').textContent).toContain('Saving');

    await waitFor(() => expect(screen.getByTestId('status-form-error').textContent).toContain('photo upload could not finish'));
    expect(screen.getByTestId('button-save-task')).toHaveProperty('disabled', false);
    expect(screen.getByTestId('button-save-task').textContent).toContain('Add to the board');
  });
});

describe('TaskFormDialog farm option order', () => {
  it('fills in the category and type of work from the words of a new job, until one is picked', async () => {
    const onSave = vi.fn();
    render(<TaskFormDialog open onClose={vi.fn()} onSave={onSave} />);
    const category = screen.getByTestId('select-task-group') as HTMLSelectElement;
    const type = screen.getByTestId('select-task-work-type') as HTMLSelectElement;
    const name = screen.getByTestId('input-task-name');
    fireEvent.change(name, { target: { value: 'Prune the grapes' } });
    expect([category.value, type.value]).toEqual(['Orchards', 'Pruning']);
    fireEvent.change(name, { target: { value: 'Repair the fence' } });
    expect([category.value, type.value]).toEqual(['Property & Grounds', 'Fence repair']);
    fireEvent.change(category, { target: { value: 'Projects' } });
    fireEvent.change(name, { target: { value: 'Prune the grapes' } });
    expect([category.value, type.value]).toEqual(['Projects', '']);
  });

  it('uses the configured group order and location suggestion order', () => {
    farmSettingsState.data = {
      groups: ['Planting', 'Orchards', 'Repair'],
      locations: ['South block', 'North block'],
      defaultGroup: 'Planting',
      defaultUrgency: 'Medium',
      defaultLocation: 'South block',
    };
    render(<TaskFormDialog open onClose={vi.fn()} onSave={vi.fn()} />);

    expect(Array.from((screen.getByTestId('select-task-group') as HTMLSelectElement).options, (option) => option.value))
      .toEqual(['Planting', 'Orchards', 'Repair']);
    expect(Array.from(screen.getByTestId('input-task-location').nextElementSibling!.querySelectorAll('option'), (option) => option.value))
      .toEqual(['South block', 'North block']);
  });
});

describe('TaskFormDialog attachment deletion recovery', () => {
  const taskWithAttachment = {
    id: 'task-attachment',
    task: 'Photograph gate',
    group: 'Orchards',
    done: false,
    urgency: 'Medium' as const,
    month: '',
    location: '',
    notes: '',
    link: '',
    subtasks: [],
    attachments: [{
      id: 'attachment-1',
      taskId: 'task-attachment',
      name: 'broken-gate.jpg',
      contentType: 'image/jpeg',
      size: 2048,
      downloadUrl: '/api/attachments/attachment-1',
    }],
    source: 'Manual' as const,
    calendarEventId: '',
    calendarRecurringEventId: '',
    calendarStart: '',
    scheduledDates: [],
    calendarUpdated: '',
    updatedAt: '',
    assigneeId: '',
    assigneeName: '',
  };

  it('keeps a failed deletion visible and offers an accessible named retry', async () => {
    vi.stubGlobal('confirm', vi.fn(() => true));
    attachmentMutation.mutateAsync.mockRejectedValueOnce(new Error('The service is unavailable.'));
    render(<TaskFormDialog open onClose={vi.fn()} onSave={vi.fn()} task={taskWithAttachment} />);

    fireEvent.click(screen.getByRole('button', { name: 'Remove broken-gate.jpg' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Could not remove broken-gate.jpg');
    expect(alert.textContent).toContain('The service is unavailable.');
    expect(screen.getByRole('link', { name: 'broken-gate.jpg' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
    expect(queryClient.invalidateQueries).not.toHaveBeenCalled();
  });

  it('removes the attachment after retry and invalidates all task-list variants once', async () => {
    vi.stubGlobal('confirm', vi.fn(() => true));
    attachmentMutation.mutateAsync
      .mockRejectedValueOnce(new Error('Connection lost.'))
      .mockResolvedValueOnce(undefined);
    render(<TaskFormDialog open onClose={vi.fn()} onSave={vi.fn()} task={taskWithAttachment} />);

    fireEvent.click(screen.getByRole('button', { name: 'Remove broken-gate.jpg' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));

    await waitFor(() => expect(screen.queryByRole('link', { name: 'broken-gate.jpg' })).toBeNull());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(attachmentMutation.mutateAsync).toHaveBeenCalledTimes(2);
    expect(queryClient.invalidateQueries).toHaveBeenCalledTimes(1);
    expect(queryClient.invalidateQueries).toHaveBeenCalledWith({ queryKey: ['/api/tasks'] });
  });
});

describe('TaskFormDialog where and when', () => {
  it('opens with the farm map showing and lets it be closed', () => {
    render(<TaskFormDialog open onClose={vi.fn()} onSave={vi.fn()} />);
    expect(screen.getByTestId('where-map')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close the map' }));
    expect(screen.queryByTestId('where-map')).toBeNull();
  });

  it('opens the folded coordinates when they stop the save', () => {
    render(<TaskFormDialog open onClose={vi.fn()} onSave={vi.fn()} initialDraft={{ task: 'Check traps' }} />);
    const input = screen.getByTestId('input-task-coordinates');
    expect(input.closest('details')?.open).toBe(false);
    fireEvent.change(input, { target: { value: 'near the gate' } });
    fireEvent.click(screen.getByTestId('button-save-task'));
    expect(input.closest('details')?.open).toBe(true);
  });

  it('opens the planned day when a repeating job has none', () => {
    render(<TaskFormDialog open onClose={vi.fn()} onSave={vi.fn()} initialDraft={{ task: 'Check traps', recurrence: 'monthly' }} />);
    fireEvent.click(screen.getByTestId('button-save-task'));
    expect((screen.getByTestId('planned-day') as HTMLDetailsElement).open).toBe(true);
  });

  it('the month fills in Do by, and a sooner Do by set by hand is saved', () => {
    const onSave = vi.fn();
    const month = new Date(new Date().getFullYear(), new Date().getMonth() + 2, 1);
    const key = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`;
    render(<TaskFormDialog open canAssign onClose={vi.fn()} onSave={onSave} initialDraft={{ task: 'Mulch' }} />);
    fireEvent.change(screen.getByTestId('input-task-month'), { target: { value: key } });
    const doBy = screen.getByTestId('input-task-do-by') as HTMLInputElement;
    expect(doBy.value).toMatch(new RegExp(`^${key}-(28|29|30|31)$`));
    fireEvent.change(doBy, { target: { value: `${key}-10` } });
    fireEvent.click(screen.getByTestId('button-save-task'));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ month: key, doBy: `${key}-10` }), []);
  });

  it('Do by fills in the month, also on a job the bot filled in', () => {
    render(<TaskFormDialog open canAssign onClose={vi.fn()} onSave={vi.fn()} initialDraft={{ task: 'Mulch', doBy: '2027-03-12' }} />);
    const month = screen.getByTestId('input-task-month') as HTMLSelectElement;
    expect(month.value).toBe('2027-03');
    fireEvent.change(screen.getByTestId('input-task-do-by'), { target: { value: '2027-02-05' } });
    expect(month.value).toBe('2027-02');
  });

  it('a planned day decides the month and shows on the closed day line', () => {
    render(<TaskFormDialog open canAssign onClose={vi.fn()} onSave={vi.fn()} initialDraft={{ task: 'Mulch', calendarStart: '2027-02-03', scheduledDates: ['2027-02-05'] }} />);
    const month = screen.getByTestId('input-task-month') as HTMLSelectElement;
    expect([month.value, month.disabled]).toEqual(['2027-02', true]);
    expect(screen.getByTestId('planned-day-text').textContent).toMatch(/3 Feb 2027 and 1 more day$/);
  });
});

describe('TaskFormDialog planning fields and places', () => {
  it('does not show do-by, hours, fixed date or weather to workers', () => {
    render(<TaskFormDialog open onClose={vi.fn()} onSave={vi.fn()} initialDraft={{ task: 'Check traps' }} />);
    for (const id of ['input-task-do-by', 'input-task-hours', 'input-task-fixed', 'input-task-weather']) expect(screen.queryByTestId(id)).toBeNull();
  });

  it('lets Harnold set do-by, hours, fixed date and weather', () => {
    const onSave = vi.fn();
    render(<TaskFormDialog open canAssign onClose={vi.fn()} onSave={onSave} initialDraft={{ task: 'Olive foliar' }} />);
    fireEvent.change(screen.getByTestId('input-task-do-by'), { target: { value: '2026-12-22' } });
    fireEvent.change(screen.getByTestId('input-task-hours'), { target: { value: '1.5' } });
    fireEvent.click(screen.getByTestId('input-task-fixed'));
    fireEvent.change(screen.getByTestId('input-task-weather'), { target: { value: 'evening' } });
    fireEvent.click(screen.getByTestId('button-save-task'));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ doBy: '2026-12-22', estimatedHours: 1.5, fixedDate: true, weatherNeed: 'evening' }), []);
  });

  it('lets Harnold set the spray mix, and keeps it from workers', () => {
    const onSave = vi.fn();
    const { unmount } = render(<TaskFormDialog open onClose={vi.fn()} onSave={vi.fn()} initialDraft={{ task: 'Olive foliar' }} />);
    expect(screen.queryByTestId('mix-editor')).toBeNull();
    unmount();
    render(<TaskFormDialog open canAssign onClose={vi.fn()} onSave={onSave} initialDraft={{ task: 'Olive foliar' }}
      sprayProducts={[{ id: 'p1', name: 'Sea tonic', unit: 'L', tags: ['seaweed'], approved: true, approvalNote: '', copperFraction: null, hidden: false }]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    fireEvent.change(screen.getByLabelText('Product 1'), { target: { value: 'Sea tonic' } });
    fireEvent.change(screen.getByLabelText('Amount 1 per 100 L'), { target: { value: '2' } });
    fireEvent.click(screen.getByTestId('button-save-task'));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ mix: [expect.objectContaining({ productId: 'p1', name: 'Sea tonic', amount: 2, unit: 'L' })] }), []);
  });

  it('links the job to a saved mix Harnold picks', () => {
    const onSave = vi.fn();
    const items = [{ id: 's1', productId: 'p1', name: 'Sea tonic', amount: 2, unit: 'L' as const }];
    render(<TaskFormDialog open canAssign onClose={vi.fn()} onSave={onSave} initialDraft={{ task: 'Olive foliar' }}
      savedMixes={[{ id: 'mix-olive', name: 'Olive foliar', notes: '', items, updatedAt: '2026-12-17T00:00:00.000Z' }]} />);
    fireEvent.change(screen.getByLabelText('Use a saved mix'), { target: { value: 'mix-olive' } });
    fireEvent.click(screen.getByTestId('button-save-task'));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ mixId: 'mix-olive', mix: [expect.objectContaining({ name: 'Sea tonic', amount: 2 })] }), []);
  });

  it('saves the job mix as a saved mix and refreshes the list', async () => {
    saveSavedMix.mockImplementation(async (id: string, input: { name: string; items: unknown[] }) => ({ mix: { id, notes: '', updatedAt: '', ...input }, openJobs: 0 }));
    render(<TaskFormDialog open canAssign onClose={vi.fn()} onSave={vi.fn()} initialDraft={{ task: 'Olive foliar', mix: [{ id: 'a', productId: '', name: 'Sea tonic', amount: 2, unit: 'L' }] }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Save as a mix' }));
    fireEvent.change(screen.getByLabelText('Mix name'), { target: { value: 'Olive foliar' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save mix' }));
    await waitFor(() => expect(screen.getByTestId('mix-link').textContent).toContain('Olive foliar'));
    expect(saveSavedMix).toHaveBeenCalledWith(expect.stringMatching(/^mix-/), expect.objectContaining({ name: 'Olive foliar', notes: '' }));
    expect(queryClient.invalidateQueries).toHaveBeenCalledWith({ queryKey: ['/api/spray/mixes'] });
  });

  it('clears the hours when Harnold empties the box', () => {
    const onSave = vi.fn();
    render(<TaskFormDialog open canAssign onClose={vi.fn()} onSave={onSave} initialDraft={{ task: 'Olive foliar', estimatedHours: 2 }} />);
    fireEvent.change(screen.getByTestId('input-task-hours'), { target: { value: '' } });
    fireEvent.click(screen.getByTestId('button-save-task'));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ estimatedHours: null }), []);
  });

  it('picking places sets the ids, the Where text and the pin', () => {
    const onSave = vi.fn();
    render(<TaskFormDialog open onClose={vi.fn()} onSave={onSave} initialDraft={{ task: 'Weed' }} places={TEST_PLACES} />);
    fireEvent.click(screen.getByRole('button', { name: 'Pick from a list' }));
    fireEvent.click(screen.getAllByTestId('place-option-o1')[0]);
    fireEvent.click(screen.getAllByTestId('place-option-g1')[0]);
    expect((screen.getByTestId('input-task-location') as HTMLInputElement).value).toBe('Apple block, Fern gully');
    fireEvent.click(screen.getByTestId('button-save-task'));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ placeIds: ['o1', 'g1'], location: 'Apple block, Fern gully', latitude: -41.3, longitude: 172.3 }), []);
  });
});
