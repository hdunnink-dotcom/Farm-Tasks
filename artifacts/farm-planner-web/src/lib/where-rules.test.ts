import { describe, expect, it } from 'vitest';
import { testPlace, TEST_PLACES } from '@/components/place-test-data';
import { dropPin, EMPTY_WHERE, handPin, movePin, placeAt, removePin, togglePlace } from './where-rules';

const square = (west: number, south: number, size: number) => [[[west, south], [west + size, south], [west + size, south + size], [west, south + size], [west, south]]];
const shape = (id: string, group: string, coordinates: unknown, type = 'Polygon', extra = {}) => testPlace(id, group, id, { geometry: { type, coordinates } as never, ...extra });

describe('placeAt', () => {
  const paddock = shape('paddock', 'Paddocks', square(172, -41.1, 0.1));
  const gully = shape('gully', 'Gullies', square(172.02, -41.08, 0.02));
  it('takes the smallest area under the finger', () => {
    expect(placeAt([paddock, gully], -41.07, 172.03)?.id).toBe('gully');
    expect(placeAt([paddock, gully], -41.01, 172.09)?.id).toBe('paddock');
    expect(placeAt([paddock, gully], -41.5, 172.03)).toBeNull();
  });
  it('skips holes, hidden places, plantings and water lines', () => {
    const ring = shape('ring', 'Orchards', [...square(172, -41.1, 0.1), ...square(172.04, -41.06, 0.02)]);
    expect(placeAt([ring], -41.05, 172.05)).toBeNull();
    expect(placeAt([ring], -41.09, 172.01)?.id).toBe('ring');
    expect(placeAt([shape('a', 'Plantings', square(172, -41.1, 0.1)), shape('b', 'Gullies', square(172, -41.1, 0.1), 'Polygon', { hidden: true }), shape('c', 'Water', [[172, -41], [172.1, -41]], 'LineString')], -41.05, 172.05)).toBeNull();
  });
  it('finds areas made of several parts', () => {
    expect(placeAt([shape('multi', 'Gullies', [square(172, -41.1, 0.01), square(172.05, -41.1, 0.01)], 'MultiPolygon')], -41.095, 172.055)?.id).toBe('multi');
  });
});

describe('picking places', () => {
  const [gully, apple] = [TEST_PLACES[1], TEST_PLACES[2]];
  it('fills the names and pins the first place', () => {
    const both = togglePlace(togglePlace(EMPTY_WHERE, TEST_PLACES, gully), TEST_PLACES, apple);
    expect(both).toMatchObject({ placeIds: ['g1', 'o1'], location: 'Fern gully, Apple block', latitude: -41.2, longitude: 172.2 });
    expect(togglePlace(both, TEST_PLACES, gully)).toMatchObject({ placeIds: ['o1'], latitude: -41.3 });
  });
  it('removing the last place takes its pin with it', () => {
    expect(togglePlace(togglePlace(EMPTY_WHERE, TEST_PLACES, gully), TEST_PLACES, gully)).toEqual(EMPTY_WHERE);
  });
  it('never moves a pin set by hand', () => {
    const pinned = { ...EMPTY_WHERE, latitude: -41.15, longitude: 172.15 };
    expect(togglePlace(pinned, TEST_PLACES, gully)).toMatchObject({ placeIds: ['g1'], latitude: -41.15, longitude: 172.15 });
    expect(handPin(pinned, TEST_PLACES)).toBe(true);
    expect(handPin(togglePlace(EMPTY_WHERE, TEST_PLACES, gully), TEST_PLACES)).toBe(false);
  });
});

describe('dropPin', () => {
  it('sets the spot and picks the area under it when nothing is picked yet', () => {
    expect(dropPin(EMPTY_WHERE, -41.12345678, 172.1, TEST_PLACES[1], '2026-12-24T00:00:00.000Z')).toEqual({ location: 'Fern gully', latitude: -41.123457, longitude: 172.1, locationCapturedAt: '2026-12-24T00:00:00.000Z', placeIds: ['g1'], markers: [] });
  });
  it('keeps places and words that are already there', () => {
    expect(dropPin({ ...EMPTY_WHERE, location: 'By the big totara' }, -41.1, 172.1, TEST_PLACES[1], 'now').location).toBe('By the big totara');
    expect(dropPin({ ...EMPTY_WHERE, placeIds: ['o1'], location: 'Apple block' }, -41.1, 172.1, TEST_PLACES[1], 'now')).toMatchObject({ placeIds: ['o1'], location: 'Apple block', latitude: -41.1 });
  });
  it('adds another marker once the job has an exact spot', () => {
    const one = dropPin(EMPTY_WHERE, -41.1, 172.1, null, 'now', TEST_PLACES);
    const two = dropPin(one, -41.2, 172.2, null, 'now', TEST_PLACES);
    expect(two).toMatchObject({ latitude: -41.1, markers: [{ latitude: -41.2, longitude: 172.2 }] });
    const id = two.markers[0]!.id;
    expect(movePin(two, id, -41.25, 172.25, 'later')).toMatchObject({ latitude: -41.1, markers: [{ id, latitude: -41.25 }] });
    expect(removePin(two, 'main', 'later')).toMatchObject({ latitude: -41.2, markers: [] });
  });
  it('moves from the middle of a picked place to the exact spot', () => {
    const picked = togglePlace(EMPTY_WHERE, TEST_PLACES, TEST_PLACES[1]);
    expect(dropPin(picked, -41.11, 172.11, null, 'now', TEST_PLACES)).toMatchObject({ latitude: -41.11, markers: [] });
  });
  it('keeps the extra markers when the picked place is taken off', () => {
    const picked = { ...togglePlace(EMPTY_WHERE, TEST_PLACES, TEST_PLACES[1]), markers: [{ id: 'm2', latitude: -41.4, longitude: 172.4 }] };
    expect(togglePlace(picked, TEST_PLACES, TEST_PLACES[1])).toMatchObject({ placeIds: [], latitude: -41.4, longitude: 172.4, markers: [] });
  });
});
