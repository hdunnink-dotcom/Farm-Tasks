import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { FarmTask, Place } from '@workspace/api-client-react';
import { testJob } from '@/components/plan/plan-test-data';
import { testLine } from './spray-test-data';
import { SprayListView, rangeFor } from './spray-list';

const TODAY = '2026-12-17';
const PLACES = [{ id: 'pl1', group: 'Orchard', subgroup: '', name: 'Top rows', geometry: null, latitude: null, longitude: null, hidden: false }] as unknown as Place[];
const line = testLine('m1', 'p1', 'Sea tonic', 2, 'L');
const spray = (id: string, dates: string[], extra: Partial<FarmTask> = {}) =>
  testJob(id, { task: `Spray ${id}`, scheduledDates: dates, placeIds: ['pl1'], mix: [line], ...extra });

const TASKS = [
  spray('a', ['2026-12-18', '2026-12-19']),
  spray('old', ['2026-12-10']),
  spray('done', ['2026-12-20'], { done: true, workedHours: [{ memberId: 'kit', memberName: 'Kit', date: '2026-12-20', hours: 1 }] }),
  spray('jan', ['2027-01-20']),
  spray('feb', ['2027-02-03']),
  testJob('mow', { scheduledDates: ['2026-12-18'] }),
];

const ids = () => screen.getAllByTestId(/^spray-row-/).map((row) => row.getAttribute('data-testid'));

describe('rangeFor', () => {
  it('gives the next 4 weeks and whole months', () => {
    expect(rangeFor('next4', TODAY)).toEqual({ from: '2026-12-17', to: '2027-01-13' });
    expect(rangeFor('month0', TODAY)).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(rangeFor('month1', TODAY)).toEqual({ from: '2027-01-01', to: '2027-01-31' });
    expect(rangeFor('month2', TODAY)).toEqual({ from: '2027-02-01', to: '2027-02-28' });
  });
});

describe('SprayListView', () => {
  afterEach(cleanup);

  it('lists the open sprays for the next 4 weeks, a job on each of its days', () => {
    render(<SprayListView tasks={TASKS} places={PLACES} today={TODAY} onPrint={vi.fn()} />);
    expect(ids()).toEqual(['spray-row-a-2026-12-18', 'spray-row-a-2026-12-19']);
    const row = screen.getByTestId('spray-row-a-2026-12-18');
    expect(within(row).getByText('Top rows')).toBeTruthy();
    expect(within(row).getByText('Per 100 L: Sea tonic 2 L')).toBeTruthy();
    expect(within(row).getByText('☐')).toBeTruthy();
  });

  it('shows done sprays only when ticked', () => {
    render(<SprayListView tasks={TASKS} places={PLACES} today={TODAY} onPrint={vi.fn()} />);
    fireEvent.click(screen.getByLabelText('Show done sprays'));
    expect(ids()).toContain('spray-row-done-2026-12-20');
    const row = screen.getByTestId('spray-row-done-2026-12-20');
    expect(within(row).getByText('☑')).toBeTruthy();
    expect(within(row).getByText('Kit')).toBeTruthy();
  });

  it('prints a skipped spray as skipped, not ticked', () => {
    render(<SprayListView tasks={[spray('sk', ['2026-12-18'], { done: true, skippedReason: 'Too windy', skippedByName: 'Sam' })]} places={PLACES} today={TODAY} onPrint={vi.fn()} />);
    fireEvent.click(screen.getByLabelText('Show done sprays'));
    const row = screen.getByTestId('spray-row-sk-2026-12-18');
    expect(within(row).queryByText('☑')).toBeNull();
    expect(within(row).getByText('Skipped')).toBeTruthy();
  });

  it('picks a month', () => {
    render(<SprayListView tasks={TASKS} places={PLACES} today={TODAY} onPrint={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Show'), { target: { value: 'month2' } });
    expect(ids()).toEqual(['spray-row-feb-2027-02-03']);
    expect(screen.getByRole('heading', { name: /Sprays, February 2027/ })).toBeTruthy();
  });

  it('says so when nothing is planned', () => {
    render(<SprayListView tasks={[]} places={PLACES} today={TODAY} onPrint={vi.fn()} />);
    expect(screen.getByText('No sprays planned for these dates.')).toBeTruthy();
  });

  it('prints', () => {
    const onPrint = vi.fn();
    render(<SprayListView tasks={TASKS} places={PLACES} today={TODAY} onPrint={onPrint} />);
    fireEvent.click(screen.getByRole('button', { name: 'Print' }));
    expect(onPrint).toHaveBeenCalledOnce();
  });

  it('puts the whole printout on the spray list page so no blank page is left at the end', () => {
    // A named page only on the list leaves the rest of the body on a default page of its own.
    const css = readFileSync(`${process.cwd()}/src/index.css`, 'utf8').replace(/\s+/g, ' ');
    expect(css).toContain('body:has(.print-spray-list) { page: spray-list; }');
  });
});
