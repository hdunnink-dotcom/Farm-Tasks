import { describe, expect, it } from 'vitest';
import type { MapFeature } from '@workspace/planner-rules';
import { labelSpots } from './map-labels';

// About 8.4 m by 11.1 m for each 0.0001 of a degree here.
const box = (west: number, south: number, wide: number, high: number) => [[[west, south], [west + wide, south], [west + wide, south + high], [west, south + high], [west, south]]];
const shape = (name: string | undefined, type: string, coordinates: unknown): MapFeature => ({ type: 'Feature', geometry: { type, coordinates }, properties: { name } });
const spots = (...shapes: MapFeature[]) => labelSpots(shapes).map(({ properties, geometry }) => [properties.name, ...geometry.coordinates.map((value) => Number(value.toFixed(4)))]);

describe('where the names go', () => {
  it('names an area once, in its middle', () => {
    expect(spots(shape('Top paddock', 'Polygon', box(173, -41, 0.002, 0.002)))).toEqual([['Top paddock', expect.closeTo(173.001, 3), expect.closeTo(-40.999, 3)]]);
  });
  it('keeps the name inside a bent area', () => {
    const bent = [[[173, -41], [173.004, -41], [173.004, -40.999], [173.001, -40.999], [173.001, -40.996], [173, -40.996], [173, -41]]];
    for (const [, lng, lat] of spots(shape('Bent', 'Polygon', bent)) as Array<[string, number, number]>) expect(lng <= 173.001 || lat <= -40.999).toBe(true);
  });
  it('names an area in several pieces once, on the largest piece', () => {
    const pieces = [box(173, -41, 0.0002, 0.0002), box(173.0005, -41, 0.001, 0.001)];
    const found = spots(shape('Area 18', 'MultiPolygon', pieces));
    expect(found).toHaveLength(1);
    expect(found[0]![1]).toBeGreaterThan(173.0005);
  });
  it('names neighbours with the same name once, and names far apart ones each', () => {
    const near = [shape('Area 3', 'Polygon', box(173, -41, 0.0003, 0.0003)), shape('Area 3', 'Polygon', box(173.0005, -41, 0.0006, 0.0006))];
    expect(spots(...near)).toHaveLength(1);
    expect(spots(near[0]!, shape('Area 3', 'Polygon', box(173.01, -41, 0.0003, 0.0003)))).toHaveLength(2);
  });
  it('names a long gully twice, never more', () => {
    const found = spots(shape('Gully 7', 'Polygon', box(173, -41, 0.0005, 0.008)));
    expect(found).toHaveLength(2);
    expect(Math.abs((found[0]![2] as number) - (found[1]![2] as number))).toBeGreaterThan(0.003);
  });
  it('names a line once at its middle, turned along the line and never upside down', () => {
    const [stream] = labelSpots([shape('Stream', 'LineString', [[173.004, -41], [173.002, -41], [173, -41]])]);
    expect(stream!.geometry.coordinates[0]).toBeCloseTo(173.002);
    expect(stream!.properties.turn).toBeCloseTo(0);
    const [up] = labelSpots([shape('Stream', 'LineString', [[173, -41], [173, -40.99]])]);
    expect(Math.abs(up!.properties.turn!)).toBeCloseTo(90);
  });
  it('names points once where the same name sits close together, and nothing without a name', () => {
    const valve = shape('Valve', 'Point', [173, -41]);
    expect(spots(valve, shape('Valve', 'Point', [173.0001, -41]), shape('Trough 4', 'Point', [173.0001, -41]), shape('', 'Point', [173, -41]), shape(undefined, 'Polygon', box(173, -41, 0.001, 0.001)))).toEqual([['Valve', 173, -41], ['Trough 4', 173.0001, -41]]);
  });
});
