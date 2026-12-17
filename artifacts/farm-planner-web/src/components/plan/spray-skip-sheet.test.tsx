import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { FarmTask, Place } from '@workspace/api-client-react';
import { testJob } from './plan-test-data';
import { TEST_SETUP, testLine } from '@/components/spray/spray-test-data';
import { SpraySkipSheet } from './spray-skip-sheet';

const TODAY = '2026-12-17';
const PLACES = [{ id: 'pl1', group: 'Orchard', subgroup: '', name: 'Top rows', geometry: null, latitude: null, longitude: null, hidden: false }] as unknown as Place[];
const seaweed = testLine('m1', 'p1', 'Sea tonic', 2, 'L');
const copper = testLine('m2', 'p3', 'Copper powder', 90, 'g');
const biology = testLine('m3', 'bio', 'Bug brew', 200, 'g');
const setup = { ...TEST_SETUP, products: [...TEST_SETUP.products, { ...TEST_SETUP.products[0], id: 'bio', name: 'Bug brew', tags: ['biology'], unit: 'kg' as const }] };

const spray = (id: string, dates: string[], extra: Partial<FarmTask> = {}) =>
  testJob(id, { task: `Spray ${id}`, scheduledDates: dates, placeIds: ['pl1'], mix: [seaweed], ...extra });

const job = spray('a', ['2026-12-18'], { mix: [biology] });
const TASKS = [
  job,
  spray('cu', ['2026-12-20'], { mix: [copper] }),
  spray('b', ['2026-12-28']),
  spray('c', ['2027-01-05']),
  spray('far', ['2027-02-20']),
];

function renderSheet() {
  const onMove = vi.fn();
  const onSkip = vi.fn();
  render(<SpraySkipSheet task={job} tasks={TASKS} places={PLACES} setup={setup} today={TODAY} onMove={onMove} onSkip={onSkip} onClose={vi.fn()} />);
  return { onMove, onSkip };
}

describe('SpraySkipSheet', () => {
  afterEach(cleanup);

  it('lists the sprays for the next 4 weeks and marks this one', () => {
    renderSheet();
    const overview = screen.getByTestId('spray-overview');
    expect(within(overview).getByText('Sprays in the next 4 weeks')).toBeTruthy();
    expect(within(overview).getAllByTestId(/^overview-row-/).map((row) => row.getAttribute('data-testid')))
      .toEqual(['overview-row-a-2026-12-18', 'overview-row-cu-2026-12-20', 'overview-row-b-2026-12-28', 'overview-row-c-2027-01-05']);
    expect(screen.getByTestId('overview-row-a-2026-12-18').textContent).toContain('This spray');
  });

  it('shows the clash for the day picked before saving', () => {
    renderSheet();
    fireEvent.click(screen.getByRole('button', { name: 'Move to another day' }));
    fireEvent.change(screen.getByLabelText('New day'), { target: { value: '2026-12-24' } });
    expect(screen.getByTestId('move-warnings').textContent).toContain('Biology goes on 10 or more days after copper or sulphur.');
    fireEvent.change(screen.getByLabelText('New day'), { target: { value: '2027-01-02' } });
    expect(screen.queryByTestId('move-warnings')).toBeNull();
  });

  it('moves this spray and the later ones that stay ticked', () => {
    const { onMove } = renderSheet();
    fireEvent.click(screen.getByRole('button', { name: 'Move to another day' }));
    fireEvent.change(screen.getByLabelText('New day'), { target: { value: '2026-12-21' } });
    const later = screen.getByTestId('later-sprays');
    expect(later.textContent).toContain('Also move these by 3 days');
    fireEvent.click(within(later).getByLabelText(/Spray far/));
    fireEvent.click(screen.getByRole('button', { name: 'Move spray' }));
    expect(onMove).toHaveBeenCalledTimes(1);
    const [moved, date, also] = onMove.mock.calls[0];
    expect(moved.id).toBe('a');
    expect(date).toBe('2026-12-21');
    expect(also.map((task: FarmTask) => task.id)).toEqual(['cu', 'b', 'c']);
  });

  it('shows the other crew sprays and warns about them, but only moves jobs you can move', () => {
    const onMove = vi.fn();
    const others = [spray('eli', ['2026-12-21'], { mix: [copper], task: 'Copper by Eli' }), spray('eli2', ['2026-12-30'], { task: 'Seaweed by Eli' })];
    render(<SpraySkipSheet task={job} tasks={[job]} planned={[...TASKS, ...others]} places={PLACES} setup={setup} today={TODAY} onMove={onMove} onSkip={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByTestId('overview-row-eli-2026-12-21')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Move to another day' }));
    fireEvent.change(screen.getByLabelText('New day'), { target: { value: '2026-12-24' } });
    expect(screen.getByTestId('move-warnings').textContent).toContain('Biology goes on 10 or more days after copper or sulphur.');
    expect(screen.queryByTestId('later-sprays')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Move spray' }));
    expect(onMove.mock.calls[0][2]).toEqual([]);
  });

  it('tells crew a fixed spray needs Harnold and will not save the move', () => {
    const onMove = vi.fn();
    const fixed = { ...job, fixedDate: true };
    render(<SpraySkipSheet task={fixed} tasks={[fixed, ...TASKS.slice(1)]} places={PLACES} setup={setup} today={TODAY} onMove={onMove} onSkip={vi.fn()} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Move to another day' }));
    fireEvent.change(screen.getByLabelText('New day'), { target: { value: '2026-12-21' } });
    expect(screen.getByTestId('move-rule').textContent).toBe('This job has a fixed date. Ask Harnold to move it.');
    expect((screen.getByRole('button', { name: 'Move spray' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('leaves out later sprays crew may not move, with the reason', () => {
    const onMove = vi.fn();
    const tasks = [job, spray('cu', ['2026-12-20'], { mix: [copper], fixedDate: true }), spray('b', ['2026-12-28'])];
    render(<SpraySkipSheet task={job} tasks={tasks} places={PLACES} setup={setup} today={TODAY} onMove={onMove} onSkip={vi.fn()} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Move to another day' }));
    fireEvent.change(screen.getByLabelText('New day'), { target: { value: '2026-12-21' } });
    const fixedBox = within(screen.getByTestId('later-sprays')).getByLabelText(/Spray cu/) as HTMLInputElement;
    expect(fixedBox.disabled).toBe(true);
    expect(fixedBox.checked).toBe(false);
    expect(screen.getByTestId('later-sprays').textContent).toContain('This job has a fixed date. Ask Harnold to move it.');
    fireEvent.click(screen.getByRole('button', { name: 'Move spray' }));
    expect(onMove.mock.calls[0][2].map((task: FarmTask) => task.id)).toEqual(['b']);
  });

  it('lets Harnold move a fixed spray', () => {
    const onMove = vi.fn();
    const fixed = { ...job, fixedDate: true };
    render(<SpraySkipSheet task={fixed} tasks={[fixed]} places={PLACES} setup={setup} today={TODAY} isHarnold onMove={onMove} onSkip={vi.fn()} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Move to another day' }));
    fireEvent.change(screen.getByLabelText('New day'), { target: { value: '2026-12-21' } });
    expect(screen.queryByTestId('move-rule')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Move spray' }));
    expect(onMove).toHaveBeenCalled();
  });

  it('will not move to a day before today', () => {
    const { onMove } = renderSheet();
    fireEvent.click(screen.getByRole('button', { name: 'Move to another day' }));
    fireEvent.change(screen.getByLabelText('New day'), { target: { value: '2026-12-10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Move spray' }));
    expect(onMove).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toBe('Pick today or a later day.');
  });

  it('skips with a reason', () => {
    const { onSkip } = renderSheet();
    fireEvent.click(screen.getByRole('button', { name: 'Skip this spray' }));
    fireEvent.click(screen.getByRole('button', { name: 'Skip spray' }));
    expect(onSkip).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Why skip this spray?'), { target: { value: 'Rain all week' } });
    fireEvent.click(screen.getByRole('button', { name: 'Skip spray' }));
    expect(onSkip).toHaveBeenCalledWith(job, 'Rain all week');
  });
});
