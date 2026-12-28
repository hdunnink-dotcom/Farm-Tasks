import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { FarmTask, Place } from '@workspace/api-client-react';
import { FindView } from './find-view';
import { NOBODY, type FindFilter } from '@/lib/find-jobs';

afterEach(cleanup);
const job = (id: string, extra: Partial<FarmTask>): FarmTask => ({
  id, group: 'Orchards', workType: '', task: id, done: false, urgency: 'Medium', month: '', location: '', notes: '', link: '', subtasks: [], attachments: [],
  source: 'Manual', calendarEventId: '', calendarRecurringEventId: '', calendarStart: '', scheduledDates: [], calendarUpdated: '', updatedAt: '', assigneeId: '', assigneeName: '', ...extra,
});
const PLACES = [{ id: 'ap', name: 'Apple block', group: 'Orchards', subgroup: '' }] as Place[];
const JOBS = [
  job('copper', { task: 'Copper pass', placeIds: ['ap'], mix: [{ id: 'm', productId: 'n', name: 'Nordox', amount: 50, unit: 'g' }], done: true, workedHours: [{ memberId: 'kit', memberName: 'Kit', date: '2026-08-20', hours: 2 }] }),
  job('mow', { task: 'Mow the rows', scheduledDates: ['2027-01-05'] }),
];
const onOpen = vi.fn();
function Screen({ showHours = true, jobs = JOBS, note }: { showHours?: boolean; jobs?: FarmTask[]; note?: string }) {
  const [filter, setFilter] = useState<FindFilter>({ text: '', kind: '', place: '', person: '', from: '', to: '' });
  return <FindView jobs={jobs} places={PLACES} today="2026-12-24" showHours={showHours} filter={filter} onFilter={(change) => setFilter({ ...filter, ...change })} onOpen={onOpen} onPrint={() => {}} note={note} />;
}

it('answers a button with the counts and the sprays, and opens a job', () => {
  render(<Screen />);
  expect(screen.queryByTestId('find-summary')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Orchard sprays' }));
  expect(screen.getByTestId('find-summary').textContent).toMatch(/Orchard sprays: 0 planned, 1 done, last done .*20 Aug.*, 2 h so far/);
  const row = within(screen.getByRole('region', { name: 'Done' })).getByTestId('found-copper');
  for (const text of ['Copper pass', 'Apple block', 'Kit', 'Nordox 50 g', '2 h']) expect(row.textContent).toContain(text);
  fireEvent.click(screen.getByRole('button', { name: 'Copper pass' }));
  expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: 'copper' }));
  fireEvent.click(screen.getByRole('button', { name: 'Orchard sprays' }));
  expect(screen.queryByTestId('find-summary')).toBeNull();
});

it('keeps hours out for crew, and says when the list is short', () => {
  render(<Screen showHours={false} note="No signal: only your own jobs show." />);
  fireEvent.change(screen.getByLabelText('Find jobs'), { target: { value: 'nordox' } });
  expect(screen.getByTestId('find-summary').textContent).not.toContain(' h');
  expect(screen.queryByText('Hours')).toBeNull();
  expect(screen.getByRole('status').textContent).toContain('No signal');
});

it('says what it searched for after a typing mistake, and when nothing is found', () => {
  render(<Screen />);
  const box = screen.getByLabelText('Find jobs');
  fireEvent.change(box, { target: { value: 'nordxo' } });
  expect(screen.getByText(/Showing jobs for/).textContent).toContain('nordox');
  fireEvent.change(box, { target: { value: 'qqqqqqq' } });
  expect(screen.getByTestId('find-summary').textContent).toContain('nothing found');
});

it('shows 50 at first and all on asking', () => {
  render(<Screen jobs={Array.from({ length: 60 }, (_, index) => job(`mow-${index}`, { task: `Mow ${index}` }))} />);
  fireEvent.change(screen.getByLabelText('Find jobs'), { target: { value: 'mow' } });
  const hidden = () => screen.getAllByTestId(/^found-/).filter((row) => row.className.split(' ').includes('hidden')).length;
  expect(hidden()).toBe(10);
  fireEvent.click(screen.getByRole('button', { name: 'Show all' }));
  expect(hidden()).toBe(0);
});

it('finds the jobs nobody has yet', () => {
  render(<Screen jobs={[job('fence', { task: 'Fix the fence' }), job('prune', { task: 'Prune the pears', assigneeNames: ['Lou'] }), job('old', { task: 'Old job', done: true })]} />);
  fireEvent.change(screen.getByLabelText('Person'), { target: { value: NOBODY } });
  expect(screen.getByTestId('found-fence')).toBeTruthy();
  expect(screen.queryByTestId('found-prune')).toBeNull();
  expect(screen.queryByTestId('found-old')).toBeNull();
  expect(screen.getByTestId('find-summary').textContent).toContain('Nobody yet');
});

it('shows the list until something is asked, and more filters beside its own', () => {
  render(<FindView jobs={JOBS} places={PLACES} today="2026-12-24" showHours filter={{ text: '', kind: '', place: '', person: '', from: '', to: '' }} onFilter={() => {}} onOpen={onOpen} onPrint={() => {}}
    moreFilters={<label>Category<select /></label>} moreFiltersOn={2}><p>The list</p></FindView>);
  expect(screen.getByText('The list')).toBeTruthy();
  expect(screen.getByText('Filters (2)').closest('details')?.open).toBe(true);
  expect(screen.getByLabelText('Category')).toBeTruthy();
  cleanup();
  render(<Screen />);
  fireEvent.click(screen.getByRole('button', { name: 'Orchard sprays' }));
  expect(screen.queryByText('The list')).toBeNull();
});
