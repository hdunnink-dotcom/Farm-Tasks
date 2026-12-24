import { describe, expect, it } from 'vitest';
import type { Place } from '@workspace/api-client-react';
import { fadeAround, jobFocus } from './job-map';

const square = (x: number) => ({ type: 'Polygon', coordinates: [[[x, 0], [x + 1, 0], [x + 1, 1], [x, 0]]] });
const place = (id: string, geometry: unknown) => ({ id, name: id, geometry }) as Place;
const zone = (year: number, status: string, x: number) => ({ type: 'Feature', geometry: square(x), properties: { year, status } });
const layers = { planting: [zone(2025, 'Planted', 10), zone(2027, 'Planned', 20)] };
const TODAY = '2026-12-24';

describe('jobFocus', () => {
  it('takes the places of the job, and its pin', () => {
    const focus = jobFocus({ task: 'Mow', placeIds: ['b', 'gone'], latitude: 5, longitude: 3 }, TODAY, [place('a', square(0)), place('b', square(2))], layers);
    expect(focus.shapes.map((shape) => shape.geometry)).toEqual([square(2)]);
    expect(focus.bounds).toEqual([2, 0, 3, 5]);
  });
  it('takes the planting zones of the job\'s year when it has no place', () => {
    expect(jobFocus({ task: 'Hand release 2025' }, TODAY, [], layers).bounds).toEqual([10, 0, 11, 1]);
    expect(jobFocus({ task: 'Planting natives' }, TODAY, [], layers).bounds).toEqual([20, 0, 21, 1]);
  });
  it('has nothing to show for a job without a place', () => {
    expect(jobFocus({ task: 'Reply emails' }, TODAY, [], layers)).toEqual({ view: { layers: [] }, shapes: [], bounds: null });
  });
});

it('fades all but the areas', () => {
  const [sheet] = fadeAround([zone(2025, 'Planted', 10) as never]);
  expect((sheet!.geometry.coordinates as unknown[]).length).toBe(2);
  expect(fadeAround([{ type: 'Feature', geometry: { type: 'Point', coordinates: [1, 1] }, properties: {} }])).toEqual([]);
});
