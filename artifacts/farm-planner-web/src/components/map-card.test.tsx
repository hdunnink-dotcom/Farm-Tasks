import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { MapCard } from './map-card';

afterEach(cleanup);
const paddock = { title: 'North', kind: 'Paddock', rows: [['Size', '1.2 ha'], ['Soil type', 'Loam']] as Array<[string, string]>, place: 'North' };
const pin = { title: 'Fix the gate', kind: 'Job', rows: [['Who', 'Kit']] as Array<[string, string]>, place: '' };

it('shows the lines, and the way to the work there', () => {
  render(<MapCard cards={[paddock]} at={0} onPick={vi.fn()} onClose={vi.fn()} workLinks />);
  expect(screen.getByRole('region', { name: 'North' }).textContent).toContain('Soil typeLoam');
  expect(screen.getByRole('link', { name: 'All work here' }).getAttribute('href')).toBe('/jobs?place=North');
  expect(screen.queryByRole('button', { name: 'Open job' })).toBeNull();
});

it('lets you choose between shapes on the same spot', () => {
  const onPick = vi.fn();
  render(<MapCard cards={[paddock, { ...paddock, title: 'Area 14', kind: 'Planting 2027' }]} at={0} onPick={onPick} onClose={vi.fn()} />);
  expect(screen.queryByRole('link')).toBeNull();
  expect(screen.getByRole('button', { name: 'North, Paddock' }).getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(screen.getByRole('button', { name: 'Area 14, Planting 2027' }));
  expect(onPick).toHaveBeenCalledWith(1);
});

it('opens the job of a pin, and closes', () => {
  const [onOpen, onClose] = [vi.fn(), vi.fn()];
  render(<MapCard cards={[pin]} at={0} onPick={vi.fn()} onClose={onClose} onOpen={onOpen} workLinks />);
  fireEvent.click(screen.getByRole('button', { name: 'Open job' }));
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect([onOpen.mock.calls.length, onClose.mock.calls.length]).toEqual([1, 1]);
  expect(screen.queryByRole('link')).toBeNull();
});

it('keeps the lines of the notes, and Open job in sight while they scroll', () => {
  render(<MapCard cards={[{ ...pin, rows: [['Notes', 'First\nSecond']] }]} at={0} onPick={vi.fn()} onClose={vi.fn()} onOpen={vi.fn()} />);
  const details = screen.getByTestId('map-card-details');
  expect(details.querySelector('dd')?.className).toContain('whitespace-pre-line');
  expect(details.contains(screen.getByRole('button', { name: 'Open job' }))).toBe(false);
});

it("carries the number of the job's marker", () => {
  const props = { at: 0, onPick: vi.fn(), onClose: vi.fn() };
  const { rerender } = render(<MapCard cards={[{ ...pin, number: 4 }]} {...props} />);
  expect(screen.getByTestId('map-card-number').textContent).toBe('4');
  expect(screen.getByRole('region', { name: 'Task 4: Fix the gate' })).toBeTruthy();
  rerender(<MapCard cards={[pin]} {...props} />);
  expect(screen.queryByTestId('map-card-number')).toBeNull();
});

it('starts moving the pin from its own card', () => {
  const onMove = vi.fn();
  render(<MapCard cards={[pin]} at={0} onPick={vi.fn()} onClose={vi.fn()} onOpen={vi.fn()} onMove={onMove} />);
  fireEvent.click(screen.getByRole('button', { name: 'Move this pin' }));
  expect(onMove).toHaveBeenCalledOnce();
});
