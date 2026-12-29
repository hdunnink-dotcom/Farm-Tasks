import { describe, expect, it } from 'vitest';
import type { PlantingPlan } from '@workspace/planner-rules';
import type { PlantingArea } from './planting-areas';
import { plannedSpecies, plantingCsv, plantingYears } from './planting-table';

const shape = (kind: string, plants: string, size: string, spacing = '') => ({ type: 'Feature' as const, geometry: { type: 'Point', coordinates: [0, 0] }, properties: { kind, details: [['Plants', plants], ['Size', size], ['Spacing', spacing]].filter(([, value]) => value) as Array<[string, string]> } });
const area = (name: string, year: number, plants: number, planted: boolean, shapes: ReturnType<typeof shape>[]) => ({ id: name, name, year, plants, planted, shapes, counts: [], partPlanted: false, kinds: [...new Set(shapes.map((item) => item.properties.kind))] }) as unknown as PlantingArea;
const areas = [
  area('Old bank', 2025, 300, true, [shape('Wetland', '300', '0.12 ha')]),
  area('Fern bank', 2027, 110, false, [shape('Dryland', '80', '320 m²', '2 m'), shape('Wetland', '20', '80 m²', '1.5 m'), shape('Dryland', '10', '40 m²', '2 m')]),
  area('Tag row', 2027, 5, false, [shape('Tagasaste', '5', '10 m²')]),
];
const plan: PlantingPlan = {
  species: [
    { name: 'Tallus testus', common: 'mānuka, tall', nursery: 'North', shares: { Dryland: 0.6 } },
    { name: 'Smallus testus', common: 'small', nursery: 'South', shares: { Dryland: 0.4, Wetland: 1 } },
  ],
  mixFor: { Dryland: 'Dryland', Wetland: 'Wetland' }, exceptions: [],
  areas: [{ year: 2027, name: 'Fern bank', plants: 100, status: 'Planned' }, { year: 2026, name: 'Old bank', plants: 300, status: 'Planted' }, { year: 2027, name: 'Tag row', plants: 5, status: '' }, { year: 2027, name: 'Lost', plants: 7, status: '' }],
  offMap: [{ year: 2027, name: 'Screen', plants: 2500, note: 'to confirm' }],
  extras: [{ year: 2027, where: 'Old blocks', species: 'Smallus testus', plants: 50 }],
};

describe('the planting table', () => {
  it('adds an area up per plant type, with the plants to use', () => {
    const [, y2027] = plantingYears(areas, plan);
    const fern = y2027!.areas.find(({ name }) => name === 'Fern bank')!;
    expect(fern).toMatchObject({ plants: 110, size: 440, planted: false });
    expect(fern.zones.map(({ kind, plants, size, spacing }) => ({ kind, plants, size, spacing }))).toEqual([
      { kind: 'Dryland', plants: 90, size: 360, spacing: '2 m' }, { kind: 'Wetland', plants: 20, size: 80, spacing: '1.5 m' },
    ]);
    // Per piece, as the sheet does: 48 + 6 and 32 + 4.
    expect(fern.zones[0]!.species.map(({ name, plants }) => [name, plants])).toEqual([['Tallus testus', 54], ['Smallus testus', 36]]);
    expect(y2027!.areas.find(({ name }) => name === 'Tag row')!.zones[0]!.species).toEqual([]);
  });

  it('puts the sheet beside the map, and says what differs', () => {
    const [y2025, y2027] = plantingYears(areas, plan);
    expect(y2025).toMatchObject({ year: 2025, plants: 300, size: 1200 });
    expect(y2025!.areas[0]!.sheet).toBe('300 in 2026');
    expect(y2027!.areas.map(({ name, sheet, differs }) => [name, sheet, differs])).toEqual([['Fern bank', '100', true], ['Tag row', '5', false]]);
    expect(y2027!.onlyInSheet).toEqual([{ name: 'Lost', plants: 7, note: 'In the sheet, not on the map' }, { name: 'Screen', plants: 2500, note: 'to confirm' }]);
    expect(plantingYears([area('New', 2024, 0, true, [])], plan)[0]!.areas[0]).toMatchObject({ sheet: 'Not there', differs: true });
  });

  it('adds up the varieties of a year, with what is ordered on top', () => {
    const [, y2027] = plantingYears(areas, plan);
    expect(y2027!.species.map(({ name, plants }) => [name, plants])).toEqual([['Smallus testus', 36 + 20 + 50], ['Tallus testus', 54]]);
    expect(y2027!.extras).toEqual([{ year: 2027, where: 'Old blocks', species: 'Smallus testus', plants: 50 }]);
  });

  it('still shows the areas without the sheet', () => {
    const [y2025] = plantingYears(areas, null);
    expect(y2025!.areas[0]).toMatchObject({ sheet: '', differs: false });
    expect(y2025).toMatchObject({ species: [], onlyInSheet: [] });
  });

  it('lists what is planned for an area together, by plant type where the sheet has no mix', () => {
    expect(plannedSpecies(areas[1]!, plan)).toEqual([{ name: 'Smallus testus', common: 'small', plants: 56 }, { name: 'Tallus testus', common: 'mānuka, tall', plants: 54 }]);
    expect(plannedSpecies(areas[2]!, plan)).toEqual([{ name: 'Tagasaste', common: '', plants: 5 }]);
    expect(plannedSpecies(areas[1]!, null)).toEqual([{ name: 'Dryland', common: '', plants: 90 }, { name: 'Wetland', common: '', plants: 20 }]);
    expect(plannedSpecies(area('Bare', 2024, 0, false, []), plan)).toEqual([]);
  });

  it('puts what went in beside the plan', () => {
    const counts = [{ name: 'Tallus testus', common: 'mānuka, tall', plants: 50 }, { name: 'New testus', common: '', plants: 9 }];
    const years = plantingYears([{ ...areas[1]!, partPlanted: true, counts }, areas[2]!], plan);
    const y2027 = years.find(({ year }) => year === 2027)!;
    expect(y2027.areas[0]).toMatchObject({ status: 'Partly planted', wentIn: 59 });
    expect(y2027.areas[0]!.varieties.map(({ name, plants, planted }) => [name, plants, planted])).toEqual([['Smallus testus', 56, 0], ['Tallus testus', 54, 50], ['New testus', 0, 9]]);
    expect(y2027.wentIn).toBe(59);
    expect(y2027.planted.map(({ name, plants }) => [name, plants])).toEqual([['Tallus testus', 50], ['New testus', 9]]);
    const lines = plantingCsv(years).split('\r\n');
    expect(lines[0]!.endsWith(',Variety numbers,Planted')).toBe(true);
    expect(lines).toContain('2027,Fern bank,Partly planted,,,,Tallus testus,"mānuka, tall",North,,Really planted,50');
    expect(lines).toContain('2027,Fern bank,Partly planted,,,,New testus,,,,Really planted,9');
  });

  it('downloads one line per variety, which Excel reads with its macrons', () => {
    const lines = plantingCsv(plantingYears(areas, plan)).split('\r\n');
    expect(lines[0]).toBe('\ufeffYear,Area,Status,Plant type,Size m2,Spacing,Variety,Common name,Nursery,Plants,Variety numbers,Planted');
    expect(lines).toContain('2027,Fern bank,To plant,Dryland,360,2 m,Tallus testus,"mānuka, tall",North,54,Planned mix,');
    expect(lines).toContain('2025,Old bank,Planted,Wetland,1200,,Smallus testus,small,South,300,"Estimate, from the order mix",');
    expect(lines).toContain('2027,Tag row,To plant,Tagasaste,10,,,,,5,,');
    expect(lines).toContain('2027,Old blocks,To plant,,,,Smallus testus,small,South,50,Ordered on top,');
    expect(lines).toContain('2027,Screen,Not on the map,,,,,,,2500,to confirm,');
  });
});
