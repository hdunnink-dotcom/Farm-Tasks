import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { testJob } from '@/components/plan/plan-test-data';
import { pictureSpots } from '@/lib/map-picture';
import { MapPrintSheet } from './map-print-sheet';

afterEach(cleanup);
const at = (id: string, over = {}) => testJob(id, { latitude: -41.25, longitude: 172.85, ...over });
const picture = { image: 'data:image/jpeg;base64,AA', width: 1040, height: 610, at: pictureSpots([172.8, -41.4, 173, -41.2]) };

it('prints the map with numbered pins, and every job on it under its number', () => {
  const jobs = [
    at('a', { task: 'Clear the ditch', scheduledDates: ['2027-01-05'], estimatedHours: 3, location: 'Fern bank', notes: 'TOOLS\n- spade', managerNotes: 'Only for managers', subtasks: [{ id: 's', title: 'Dig', done: false }] }),
    at('b', { task: 'Fix the gate', latitude: -41.3, scheduledDates: ['2027-01-06'], mix: [{ name: 'Seaweed', amount: 2, unit: 'L' }] }),
    at('c', { task: 'Far away', latitude: -42 }), at('d', { task: 'Call the vet', latitude: null }),
  ];
  render(<MapPrintSheet title="Jobs, this month" note="3 regular jobs left out." jobs={jobs} today="2027-01-01" picture={picture} />);
  const sheet = screen.getByTestId('map-print-sheet');
  expect(sheet.parentElement).toBe(document.body);
  expect(within(sheet).getByText('Jobs, this month')).toBeTruthy();
  expect(within(sheet).getByText(/3 regular jobs left out/)).toBeTruthy();
  expect([...sheet.querySelectorAll('.map-print-pin')].map((pin) => [pin.textContent, (pin as HTMLElement).style.left])).toEqual([['1', '25%'], ['2', '25%']]);
  const first = screen.getByTestId('map-print-job-a');
  expect(first.querySelector('.route-print-number')!.textContent).toBe('1');
  for (const text of ['Clear the ditch', /Jan/, 'Fern bank', 'Dig', 'spade']) expect(within(first).getByText(text, { exact: false })).toBeTruthy();
  expect(screen.getByTestId('map-print-job-b').textContent).toContain('Seaweed 2 L');
  expect(sheet.textContent).not.toContain('Only for managers');
  expect(screen.queryByTestId('map-print-job-c')).toBeNull();
  // A job without a place is not forgotten on paper.
  expect(within(sheet).getByText(/Call the vet/).textContent).toContain('No place on the map yet');
});
