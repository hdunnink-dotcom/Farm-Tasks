import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FarmTask } from '@workspace/api-client-react';
import { TaskCard, TaskDetailsDialog } from './farm-planner';

vi.mock('@clerk/react', () => ({ useAuth: () => ({ isLoaded: true, isSignedIn: true }) }));
vi.mock('@/hooks/use-me', () => ({ useMe: () => ({ data: undefined }) }));

const longNote = `MIX PER 100 L ${'a'.repeat(2982)} END`;

function job(extra: Partial<FarmTask> = {}): FarmTask {
  return {
    id: 'job-1', task: 'Plant the swale', group: 'Plantings', done: false, urgency: 'Medium', month: 'December',
    location: 'Swale', notes: '', link: '', subtasks: [], source: 'Manual', calendarEventId: '', calendarRecurringEventId: '',
    calendarStart: '2026-12-17', calendarUpdated: '', updatedAt: '2026-12-01T00:00:00.000Z', assigneeId: 'w1', assigneeName: 'Sam',
    assigneeIds: ['w1'], assigneeNames: ['Sam'], attachments: [], scheduledDates: ['2026-12-17'],
    ...extra,
  } as unknown as FarmTask;
}

afterEach(cleanup);

const places = [{ id: 'p1', name: 'Block 4' }, { id: 'p2', name: 'Top gully' }];

describe('Full job card', () => {
  it('shows do-by, hours, weather, fixed date and places by name', () => {
    render(<TaskDetailsDialog task={job({ doBy: '2026-12-22', estimatedHours: 2.5, weatherNeed: 'dry', fixedDate: true, placeIds: ['p2', 'p1'] })} places={places} onClose={vi.fn()} />);
    expect((screen.getByTestId('job-card-do-by')).textContent).toContain('Tue 22 Dec');
    expect((screen.getByTestId('job-card-hours')).textContent).toContain('2.5 h');
    expect((screen.getByTestId('job-card-weather')).textContent).toContain('Needs dry weather');
    expect((screen.getByTestId('job-card-fixed')).textContent).toContain('Fixed date');
    expect((screen.getByTestId('job-card-places')).textContent).toContain('Top gully, Block 4');
  });

  it('shows a 3,000 character note whole', () => {
    render(<TaskDetailsDialog task={job({ notes: longNote })} onClose={vi.fn()} />);
    expect(longNote.length).toBe(3000);
    expect(screen.getByText(longNote)).toBeTruthy();
  });

  it('sets the notes for managers apart from the job\'s own notes', () => {
    render(<TaskDetailsDialog task={job({ notes: 'Bring loppers', managerNotes: 'Rationale: from the list' })} onClose={vi.fn()} />);
    expect(screen.getByTestId('job-manager-notes').textContent).toContain('Rationale: from the list');
    cleanup();
    render(<TaskDetailsDialog task={job({ notes: 'Bring loppers' })} onClose={vi.fn()} />);
    expect(screen.queryByTestId('job-manager-notes')).toBeNull();
  });

  it('shows steps as tick boxes that can be ticked', () => {
    const onToggleStep = vi.fn();
    render(<TaskDetailsDialog task={job({ subtasks: [{ id: 's1', title: 'Dig holes', done: true }, { id: 's2', title: 'Plant', done: false }] } as Partial<FarmTask>)} onToggleStep={onToggleStep} onClose={vi.fn()} />);
    expect((screen.getByRole("checkbox", { name: "Dig holes" }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Plant' }));
    expect(onToggleStep).toHaveBeenCalledWith(expect.objectContaining({ id: 'job-1' }), 's2', true);
  });

  it('shows photos, files and the reference link', () => {
    render(<TaskDetailsDialog task={job({ link: 'https://example.com/guide', attachments: [
      { id: 'a1', taskId: 'job-1', name: 'Row.jpg', contentType: 'image/jpeg', size: 1, downloadUrl: 'https://example.com/row.jpg' },
      { id: 'a2', taskId: 'job-1', name: 'Label.pdf', contentType: 'application/pdf', size: 1, downloadUrl: 'https://example.com/label.pdf' },
    ] } as Partial<FarmTask>)} onClose={vi.fn()} />);
    expect(screen.getByRole('button', { name: /Row\.jpg/ })).toBeTruthy();
    expect(screen.getByText('Label.pdf')).toBeTruthy();
    expect(screen.getByText('https://example.com/guide')).toBeTruthy();
  });

  it('shows the BioGro line on spray and input jobs only', () => {
    const { unmount } = render(<TaskDetailsDialog task={job({ task: 'Apple foliar spray', group: 'Orchards' })} onClose={vi.fn()} />);
    expect((screen.getByTestId('job-card-biogro')).textContent).toContain('BioGro diary');
    unmount();
    render(<TaskDetailsDialog task={job()} onClose={vi.fn()} />);
    expect(screen.queryByTestId('job-card-biogro')).toBeNull();
  });

  it('shows who moved it, waiting and checked badges', () => {
    const move = { id: 'm1', taskId: 'job-1', taskTitle: 'Plant the swale', movedById: 'w2', movedByName: 'Kit', fromDates: ['2026-12-16'], toDates: ['2026-12-17'], createdAt: '2026-12-15T00:00:00.000Z' };
    const { unmount } = render(<TaskDetailsDialog task={job({ pendingMove: move } as Partial<FarmTask>)} onClose={vi.fn()} />);
    expect(screen.getByText('Moved by Kit')).toBeTruthy();
    unmount();
    const partly = render(<TaskDetailsDialog task={job({ pendingMove: { ...move, kind: 'partly' } } as Partial<FarmTask>)} onClose={vi.fn()} />);
    expect(screen.getByText('Partly done by Kit')).toBeTruthy();
    partly.unmount();
    const second = render(<TaskDetailsDialog task={job({ reviewStatus: 'pending' } as Partial<FarmTask>)} onClose={vi.fn()} />);
    expect(screen.getByText('Waiting for Harnold')).toBeTruthy();
    second.unmount();
    render(<TaskDetailsDialog task={job({ reviewStatus: 'approved', submittedById: 'w2' } as Partial<FarmTask>)} onClose={vi.fn()} />);
    expect(screen.getByText('Checked by Harnold')).toBeTruthy();
  });

  it('offers I am on it, Done, Change date and Copy to a worker, without Edit or Delete', () => {
    const handlers = { onPin: vi.fn(), onDone: vi.fn(), onMove: vi.fn(), onCopy: vi.fn(), onEdit: vi.fn(), onDelete: vi.fn() };
    render(<TaskDetailsDialog task={job()} isHarnold={false} {...handlers} onClose={vi.fn()} />);
    const bar = screen.getByTestId('job-card-actions');
    fireEvent.click(within(bar).getByRole('button', { name: "I'm on it" }));
    fireEvent.click(within(bar).getByRole('button', { name: 'Done' }));
    fireEvent.click(within(bar).getByRole('button', { name: 'Change date' }));
    fireEvent.click(within(bar).getByRole('button', { name: 'Copy to another day' }));
    for (const handler of [handlers.onPin, handlers.onDone, handlers.onMove, handlers.onCopy]) expect(handler).toHaveBeenCalledWith(expect.objectContaining({ id: 'job-1' }));
    expect(screen.queryByRole('button', { name: /Edit/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
  });

  it('gives Harnold Edit and Delete', () => {
    const onDelete = vi.fn();
    render(<TaskDetailsDialog task={job()} isHarnold onEdit={vi.fn()} onDelete={onDelete} onClose={vi.fn()} />);
    expect(screen.getByRole('button', { name: /Edit/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onDelete).toHaveBeenCalledWith(expect.objectContaining({ id: 'job-1' }));
  });

  it('shows Stop when the job is already pinned, and no Done on a done job', () => {
    const onUnpin = vi.fn();
    const { unmount } = render(<TaskDetailsDialog task={job()} pinned onPin={vi.fn()} onUnpin={onUnpin} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Stop working on it' }));
    expect(onUnpin).toHaveBeenCalled();
    unmount();
    render(<TaskDetailsDialog task={job({ done: true })} onPin={vi.fn()} onDone={vi.fn()} onClose={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Done' })).toBeNull();
    expect(screen.queryByRole('button', { name: "I'm on it" })).toBeNull();
  });
  it('shows hours worked, added up per person', () => {
    const workedHours = [
      { memberId: 'k', memberName: 'Kit', date: '2026-12-16', hours: 1.5 },
      { memberId: 'l', memberName: 'Lou', date: '2026-12-16', hours: 1.5 },
      { memberId: 'k', memberName: 'Kit', date: '2026-12-17', hours: 0.5 },
    ];
    render(<TaskDetailsDialog task={job({ workedHours } as Partial<FarmTask>)} onClose={vi.fn()} />);
    expect(screen.getByTestId('job-card-worked').textContent).toBe('Hours worked: Kit 2 h, Lou 1.5 h');
  });

  it('marks hours added or changed on a later day, per person', () => {
    const workedHours = [
      { memberId: 'k', memberName: 'Kit', date: '2026-12-16', hours: 1.5, savedOn: '2026-12-18', changed: false, changedByName: '' },
      { memberId: 'l', memberName: 'Lou', date: '2026-12-16', hours: 1, savedOn: '2026-12-16', changed: false, changedByName: '' },
      { memberId: 's', memberName: 'Sam', date: '2026-12-16', hours: 2, savedOn: '2026-12-16', changed: true, changedByName: 'Harnold' },
    ];
    render(<TaskDetailsDialog task={job({ workedHours } as Partial<FarmTask>)} onClose={vi.fn()} />);
    expect(screen.getByTestId('job-card-worked').textContent).toBe('Hours worked: Kit 1.5 h (added Fri 18), Lou 1 h, Sam 2 h (changed by Harnold)');
  });

  it('shows no hours worked line when nobody has hours on the job', () => {
    render(<TaskDetailsDialog task={job()} onClose={vi.fn()} />);
    expect(screen.queryByTestId('job-card-worked')).toBeNull();
  });

  it('offers Add my hours on a done job only', () => {
    const onAddHours = vi.fn();
    const { unmount } = render(<TaskDetailsDialog task={job()} onAddHours={onAddHours} onClose={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Add my hours' })).toBeNull();
    unmount();
    render(<TaskDetailsDialog task={job({ done: true })} onAddHours={onAddHours} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add my hours' }));
    expect(onAddHours).toHaveBeenCalledWith(expect.objectContaining({ id: 'job-1' }));
  });

  it('offers Record input on a done job when it is passed', () => {
    const onRecordInput = vi.fn();
    render(<TaskDetailsDialog task={job({ done: true })} onRecordInput={onRecordInput} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Record input' }));
    expect(onRecordInput).toHaveBeenCalledWith(expect.objectContaining({ id: 'job-1' }));
  });

  it('offers Skip job on an open job only', () => {
    const onSkip = vi.fn();
    const { unmount } = render(<TaskDetailsDialog task={job()} onSkip={onSkip} onClose={vi.fn()} />);
    fireEvent.click(within(screen.getByTestId('job-card-actions')).getByRole('button', { name: 'Skip job' }));
    expect(onSkip).toHaveBeenCalledWith(expect.objectContaining({ id: 'job-1' }));
    unmount();
    render(<TaskDetailsDialog task={job({ done: true })} onSkip={onSkip} onClose={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Skip job' })).toBeNull();
  });

  it('shows who skipped the job and why', () => {
    render(<TaskDetailsDialog task={job({ done: true, skippedReason: 'Trees already done by hand', skippedByName: 'Lou' } as Partial<FarmTask>)} onClose={vi.fn()} />);
    expect(screen.getByTestId('job-card-skipped').textContent).toBe('Skipped by Lou: Trees already done by hand');
  });
});

describe('Changes straight from the card', () => {
  const team = [{ clerkId: 'w1', displayName: 'Sam' }, { clerkId: 'w2', displayName: 'Lou' }];

  it('puts a done job back on the list, for Harnold only', () => {
    const onReopen = vi.fn();
    const { rerender } = render(<TaskDetailsDialog task={job({ done: true })} isHarnold onReopen={onReopen} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Not done yet' }));
    expect(onReopen).toHaveBeenCalledWith(expect.objectContaining({ id: 'job-1' }));
    rerender(<TaskDetailsDialog task={job({ done: true })} isHarnold={false} onReopen={onReopen} onClose={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Not done yet' })).toBeNull();
    rerender(<TaskDetailsDialog task={job({ done: true, skippedReason: 'Too wet' })} isHarnold onReopen={onReopen} onClose={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Put back on the list' })).toBeTruthy();
  });

  it('changes who does the job', () => {
    const onAssign = vi.fn();
    render(<TaskDetailsDialog task={job()} isHarnold workers={team} onAssign={onAssign} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Change people' }));
    expect((screen.getByRole('checkbox', { name: 'Sam' }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Lou' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save people' }));
    expect(onAssign).toHaveBeenCalledWith(expect.objectContaining({ id: 'job-1' }), ['w1', 'w2'], ['Sam', 'Lou']);
  });

  it('keeps someone on the job who is not on the crew list any more, until unticked', () => {
    const onAssign = vi.fn();
    render(<TaskDetailsDialog task={job({ assigneeIds: ['w9'], assigneeId: 'w9', assigneeNames: ['Ari'] })} isHarnold workers={team} onAssign={onAssign} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Change people' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ari' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save people' }));
    expect(onAssign).toHaveBeenCalledWith(expect.anything(), [], []);
  });

  it('lets Harnold change the priority, and the crew only see it', () => {
    const { rerender } = render(<TaskDetailsDialog task={job()} isHarnold onUrgency={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByRole('button', { name: /Change urgency/ })).toBeTruthy();
    rerender(<TaskDetailsDialog task={job()} isHarnold={false} onUrgency={vi.fn()} onClose={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /Change urgency/ })).toBeNull();
  });

  it('lets the crew fix a job of their own while it waits for Harnold', () => {
    const onEdit = vi.fn();
    const mine = job({ reviewStatus: 'pending', submittedById: 'w1' } as Partial<FarmTask>);
    const { rerender } = render(<TaskDetailsDialog task={mine} myId="w1" isHarnold={false} onEdit={onEdit} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ id: 'job-1' }));
    rerender(<TaskDetailsDialog task={mine} myId="w2" isHarnold={false} onEdit={onEdit} onClose={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    rerender(<TaskDetailsDialog task={job({ reviewStatus: 'approved', submittedById: 'w1' } as Partial<FarmTask>)} myId="w1" isHarnold={false} onEdit={onEdit} onClose={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
  });
});

describe('Delete on a task card', () => {
  it.each([['Cancel', 0], ['Delete', 1]])('%s asks once and does not open the job behind it', (answer, deleted) => {
    const onDelete = vi.fn(); const onOpen = vi.fn();
    render(<TaskCard task={job()} onToggle={vi.fn()} onEdit={vi.fn()} onDelete={onDelete} onOpen={onOpen} />);
    fireEvent.click(screen.getByRole('button', { name: 'Delete Plant the swale' }));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: answer }));
    expect(onDelete).toHaveBeenCalledTimes(deleted);
    expect(onOpen).not.toHaveBeenCalled();
  });
});
