import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { HoursEntry, HoursEvent } from '@workspace/api-client-react';
import { HoursView } from './hours-view';

afterEach(cleanup);

const entry = (extra: Partial<HoursEntry>): HoursEntry => ({
  memberId: 'kit', memberName: 'Kit', taskId: 'a', taskTitle: 'Mow orchard rows', date: '2026-12-14', hours: 2,
  note: '', savedOn: '2026-12-14', changed: false, changedByName: '', category: 'Orchards', location: '', activity: '', ...extra,
});
const entries = [
  entry({}),
  entry({ date: '2026-12-16', taskId: 'b', taskTitle: 'Weed the gully', hours: 3, savedOn: '2026-12-17' }),
  entry({ memberId: 'lou', memberName: 'Lou', hours: 1.5 }),
];
const history: HoursEvent[] = [
  { id: 'e1', memberId: 'kit', memberName: 'Kit', taskId: 'a', taskTitle: 'Mow orchard rows', date: '2026-12-14', action: 'added', oldHours: null, newHours: 2, byId: 'kit', byName: 'Kit', at: '2026-12-14T05:00:00.000Z' },
  { id: 'e2', memberId: 'kit', memberName: 'Kit', taskId: 'b', taskTitle: 'Weed the gully', date: '2026-12-16', action: 'added', oldHours: null, newHours: 3, byId: 'kit', byName: 'Kit', at: '2026-12-16T21:00:00.000Z' },
];

function renderView(extra: Partial<Parameters<typeof HoursView>[0]> = {}) {
  const props = {
    isHarnold: true, meId: 'harnold', today: '2026-12-17', monday: '2026-12-14', entries, history,
    onWeek: vi.fn(), onEdit: vi.fn().mockResolvedValue(undefined), ...extra,
  };
  render(<HoursView {...props} />);
  return props;
}

describe('HoursView for Harnold', () => {
  it('shows a row per person with day and week totals, and a dot on late days', () => {
    renderView();
    const kit = screen.getByTestId('hours-row-kit');
    expect(kit.textContent).toContain('Kit');
    expect(within(kit).getByTestId('hours-cell-2026-12-14').textContent).toBe('2');
    expect(within(kit).getByTestId('hours-cell-2026-12-16').textContent).toContain('3');
    expect(within(kit).getByTestId('hours-total').textContent).toBe('5');
    expect(within(kit).getByLabelText('Added or changed later')).toBeTruthy();
    expect(within(screen.getByTestId('hours-row-lou')).getByTestId('hours-total').textContent).toBe('1.5');
  });

  it('opens a person to list their days with job, hours and the note', () => {
    renderView();
    fireEvent.click(screen.getByRole('button', { name: 'Kit' }));
    const days = screen.getByTestId('hours-days');
    expect(days.textContent).toContain('Mon 14 Dec');
    expect(days.textContent).toContain('Mow orchard rows');
    expect(days.textContent).toContain('Weed the gully');
    expect(days.textContent).toContain('added Thu 17');
    expect(days.textContent).not.toContain('Lou');
  });

  it('changes an entry', async () => {
    const props = renderView();
    fireEvent.click(screen.getByRole('button', { name: 'Kit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Change Mow orchard rows, Mon 14 Dec' }));
    fireEvent.change(screen.getByLabelText('Hours'), { target: { value: '2.5' } });
    fireEvent.change(screen.getByLabelText('Type of work'), { target: { value: 'Pruning' } });
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'Top rows' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(props.onEdit).toHaveBeenCalledWith(entries[0], { hours: 2.5, activity: 'Pruning', note: 'Top rows' });
  });

  it('can move hours that are not on a job to another category', () => {
    const other = entry({ taskId: 'other-others-other', taskTitle: 'Others: Other', category: 'Others', activity: 'Other' });
    const props = renderView({ entries: [other] });
    fireEvent.click(screen.getByRole('button', { name: 'Kit' }));
    fireEvent.click(screen.getByRole('button', { name: /^Change Others: Other/ }));
    fireEvent.change(screen.getByLabelText('Main category'), { target: { value: 'Orchards' } });
    expect((screen.getByLabelText('Type of work') as HTMLSelectElement).value).toBe('');
    fireEvent.change(screen.getByLabelText('Type of work'), { target: { value: 'Pruning' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(props.onEdit).toHaveBeenCalledWith(other, { hours: other.hours, activity: 'Pruning', note: other.note, category: 'Orchards' });
  });

  it('shows the activity and note under the job', () => {
    renderView({ entries: [entry({ activity: 'Mowing', note: 'Top rows done' })] });
    fireEvent.click(screen.getByRole('button', { name: 'Kit' }));
    const days = screen.getByTestId('hours-days');
    expect(days.textContent).toContain('Mowing');
    expect(days.textContent).toContain('Top rows done');
  });

  it('lists the week history newest first', () => {
    renderView();
    const lines = within(screen.getByTestId('hours-history')).getAllByRole('listitem').map((item) => item.textContent);
    expect(lines[0]).toContain('Weed the gully');
    expect(lines[1]).toContain('Mow orchard rows');
  });

  it('moves between weeks but not past this week', () => {
    const props = renderView();
    fireEvent.click(screen.getByRole('button', { name: 'Previous week' }));
    expect(props.onWeek).toHaveBeenCalledWith(-1);
    expect((screen.getByRole('button', { name: 'Next week' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('HoursView for crew', () => {
  it('shows their own days straight away, with no team table', () => {
    renderView({ isHarnold: false, meId: 'kit', entries: entries.filter((item) => item.memberId === 'kit') });
    expect(screen.queryByTestId('hours-row-kit')).toBeNull();
    expect(screen.getByTestId('hours-days').textContent).toContain('Mow orchard rows');
    expect(screen.getByTestId('hours-week-total').textContent).toContain('5 h');
  });

  it('lists only their own changes, even if the server sent more', () => {
    const lou: HoursEvent = { ...history[0], id: 'e9', memberId: 'lou', memberName: 'Lou', byId: 'lou', byName: 'Lou', taskTitle: 'Feed the hens' };
    renderView({ isHarnold: false, meId: 'kit', entries: entries.filter((item) => item.memberId === 'kit'), history: [...history, lou] });
    expect(screen.getByTestId('hours-history').textContent).not.toContain('Feed the hens');
  });

  it('offers no change on hours older than 14 days', () => {
    renderView({ isHarnold: false, meId: 'kit', today: '2026-12-31', entries: [entry({})] });
    expect(screen.queryByRole('button', { name: /^Change/ })).toBeNull();
  });
});

it('ticks submitted days in the team week', () => {
  renderView({ submitted: [{ memberId: 'kit', memberName: 'Kit', date: '2026-12-14', hours: 2, submittedAt: '' }, { memberId: 'lou', memberName: 'Lou', date: '2026-12-14', hours: 99, submittedAt: '' }] });
  expect(screen.getAllByRole('img').map((mark) => mark.getAttribute('aria-label')).sort()).toEqual(['Changed after submitting', 'Submitted']);
});

it('flags a day whose clock and job hours differ, and shows the times by person', () => {
  const clocks = [
    { memberId: 'kit', memberName: 'Kit', date: '2026-12-14', start: '08:00', finish: '12:00', breakMinutes: 0, changedByName: '' },
    { memberId: 'lou', memberName: 'Lou', date: '2026-12-14', start: '08:00', finish: '09:30', breakMinutes: 0, changedByName: '' },
    { memberId: 'lou', memberName: 'Lou', date: '2026-12-15', start: '08:00', finish: '', breakMinutes: 0, changedByName: '' },
  ];
  renderView({ clocks });
  const cell = (who: string, day: string) => within(screen.getByTestId(`hours-row-${who}`)).getByTestId(`hours-cell-${day}`);
  expect(within(cell('kit', '2026-12-14')).getByRole('img', { name: '4 h on the clock, 2 h on jobs' })).toBeTruthy();
  expect(within(cell('lou', '2026-12-14')).queryByRole('img')).toBeNull();
  expect(within(cell('lou', '2026-12-15')).getByRole('img', { name: 'Clocked in and never out' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Kit' }));
  expect(screen.getByTestId('hours-days').textContent).toContain('8:00 to 12:00, no break: 4 h on the clock');
});
