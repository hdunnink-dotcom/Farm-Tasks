import type { Place } from '@workspace/api-client-react';

/** Made-up places for tests. */
export function testPlace(id: string, group: string, name: string, extra: Partial<Place> = {}): Place {
  return { id, group, subgroup: '', name, geometry: null, latitude: null, longitude: null, hidden: false, hiddenReason: '', source: 'manual', atlasRef: '', ...extra } as Place;
}

export const TEST_PLACES: Place[] = [
  testPlace('pl1', 'Plantings', 'Swale planting', { subgroup: '2024', latitude: -41.1, longitude: 172.1 }),
  testPlace('g1', 'Gullies', 'Fern gully', { latitude: -41.2, longitude: 172.2 }),
  testPlace('o1', 'Orchards', 'Apple block', { latitude: -41.3, longitude: 172.3 }),
  testPlace('pl2', 'Plantings', 'Creek planting', { subgroup: '2025' }),
  testPlace('o2', 'Orchards', 'Pear block'),
  testPlace('x1', 'Other', 'Old dump', { hidden: true }),
];
