import type { PlantMark } from '@workspace/api-client-react';
import type { MapFeature } from '@workspace/planner-rules';
import { describe, expect, it } from 'vitest';
import { testPlace } from '@/components/place-test-data';
import { testJob } from '@/components/plan/plan-test-data';
import { areaColor, areasToPlant, areasToRelease, plantingAreas, plantsText, stateText } from './planting-areas';

const zone = (name: string, year: number, extra: Partial<MapFeature['properties']> = {}): MapFeature => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [172.9, -41.2] }, properties: { name, year, status: 'Planted', kind: 'Dryland', ...extra } });
const area = (id: string, name: string, year: string) => testPlace(id, 'Plantings', name, { subgroup: year });
const mark = (placeId: string, kind: PlantMark['kind'], day: string): PlantMark => ({ id: `${placeId}${day}${kind}`, placeId, kind, day, note: '', byName: '', taskId: '', fromJob: false, at: `${day}T00:00:00Z` });
const release = (id: string, placeIds: string[], extra = {}) => testJob(id, { workType: 'Hand release', placeIds, ...extra });
const TODAY = '2026-12-29';
const find = (input: Partial<Parameters<typeof plantingAreas>[0]>) => plantingAreas({ features: [], places: [], marks: [], jobs: [], from: '2026-09-01', today: TODAY, ...input });

describe('planting areas', () => {
  it('takes each area with its zones and the plants of the whole area', () => {
    const features = [
      zone('Area 2', 2025, { details: [['Plants', '1,204'], ['Whole area', '2,050 plants, 0.82 ha']] }), zone('Area 2', 2025, { kind: 'Aquatic', details: [['Plants', '846']] }),
      zone('Area 10', 2025, { details: [['Plants', '92'], ['Size', '208 m²']] }), zone('Area 2', 2027, { status: 'Planned' }),
    ];
    const areas = find({ features, places: [area('c', 'Area 10', '2025'), area('a', 'Area 2', '2025'), area('b', 'Area 2', '2027'), area('d', 'Bare', '2026'), testPlace('g', 'Gullies', 'Area 2')] });
    expect(areas.map(({ id, year, plants, kinds, planted, shapes }) => [id, year, plants, kinds, planted, shapes.length])).toEqual([
      ['a', 2025, 2050, ['Dryland', 'Aquatic'], true, 2], ['c', 2025, 92, ['Dryland'], true, 1], ['d', 2026, 0, [], false, 0], ['b', 2027, 0, ['Dryland'], false, 1],
    ]);
  });

  it('knows what is released, partly released, in the plan or still to do', () => {
    const names = ['a', 'b', 'c', 'd'];
    const areas = find({
      features: names.map((name) => zone(name, 2025)), places: names.map((name) => area(name, name, '2025')),
      marks: [mark('a', 'released', '2026-12-03'), mark('b', 'part', '2026-12-04'), mark('d', 'released', '2026-03-04')],
      jobs: [release('j1', ['c'], { scheduledDates: ['2027-01-19'] }), release('j2', ['d']), release('j3', ['a'], { done: true, scheduledDates: ['2026-12-03'] })],
    });
    expect(areas.map(stateText)).toEqual(['Released 3 Dec 2026', 'Partly done 4 Dec 2026', 'Planned 19 Jan 2027', 'To do, last 4 Mar 2026']);
    expect(areas.map(({ releaseJob }) => releaseJob?.id)).toEqual([undefined, undefined, 'j1', 'j2']);
    expect(new Set(areas.map((item) => areaColor(item, 'release'))).size).toBe(4);
  });

  it('does not take a day that has gone by as planned, and leaves a job for more areas out of the tick', () => {
    const [first] = find({ features: [zone('a', 2025)], places: [area('a', 'a', '2025')], jobs: [release('j1', ['a', 'b'], { scheduledDates: ['2026-12-01'] })] });
    expect(first).toMatchObject({ state: 'todo', releaseJob: undefined });
    expect(first!.jobs.map(({ id }) => id)).toEqual(['j1']);
  });

  it('moves an area from planting to hand release once it is planted', () => {
    const places = [area('a', 'a', '2025'), area('b', 'b', '2027'), area('c', 'c', '2027'), area('d', 'd', '2028')];
    const features = [zone('a', 2025), zone('b', 2027), zone('c', 2027, { status: 'Planned' }), zone('d', 2028, { status: 'Planned' })];
    const ids = (areas: Array<{ id: string }>) => areas.map(({ id }) => id).join('');
    const before = find({ places, features });
    expect([ids(areasToRelease(before)), ids(areasToPlant(before, TODAY))]).toEqual(['ab', 'bcd']);
    const after = find({ places, features, marks: [mark('c', 'planted', '2026-12-20'), mark('b', 'unplanted', '2026-12-20')] });
    expect([ids(areasToRelease(after)), ids(areasToPlant(after, TODAY))]).toEqual(['ac', 'bcd']);
    expect(after.find(({ id }) => id === 'c')).toMatchObject({ state: 'new' });
    expect(areaColor(after[1]!, 'planting')).not.toBe(areaColor(after[2]!, 'planting'));
  });

  it('keeps a partly planted area in the planting list, with what is in', () => {
    const input = { places: [area('c', 'c', '2027')], features: [zone('c', 2027, { status: 'Planned' })] };
    const counts = [{ name: 'Carex secta', common: 'pūrei', plants: 30 }];
    const [part] = find({ ...input, marks: [{ ...mark('c', 'partPlanted', '2026-12-20'), counts }] });
    expect(part).toMatchObject({ planted: false, partPlanted: true, counts });
    expect(areasToRelease([part!])).toEqual([]);
    expect(areasToPlant([part!], TODAY)).toHaveLength(1);
    const [none] = find(input);
    expect(none).toMatchObject({ partPlanted: false, counts: [] });
    expect(new Set([areaColor(part!, 'planting'), areaColor(none!, 'planting'), areaColor({ ...none!, planted: true }, 'planting')]).size).toBe(3);
  });

  it('writes numbers of plants', () => {
    expect([plantsText(0), plantsText(1), plantsText(2050)]).toEqual(['', '1 plant', '2,050 plants']);
  });
});
