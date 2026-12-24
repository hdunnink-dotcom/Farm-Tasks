import { describe, expect, it } from 'vitest';
import { cardOf, jobLayers, plantingLegend, SHOWN_LAYERS, shownShapes } from './shown-layers';

const zone = (year: number | undefined, status: string, kind = 'Riparian') => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [1, 1] }, properties: { year, status, kind } });
const shapes = shownShapes({ paddocks: [{ id: 1 }], planting: [zone(2025, 'Planted'), zone(2027, 'Planned', 'Wetland'), zone(2027, 'Planted'), zone(undefined, 'Planned')] });

describe('the planting map as one layer per year', () => {
  it('splits the zones by year, and keeps the ones without', () => {
    expect(Object.fromEntries(Object.entries(shapes).map(([key, list]) => [key, list.length]))).toEqual({ paddocks: 1, 'planting-2025': 1, 'planting-2027': 2, 'planting-0': 1 });
    expect(SHOWN_LAYERS.some((layer) => layer.key === 'planting')).toBe(false);
    expect(SHOWN_LAYERS.find((layer) => layer.key === 'planting-2027')).toMatchObject({ label: '2027', group: 'Planting', start: false });
  });
  it("opens the year a job is about, or every year that has plants in", () => {
    expect(jobLayers({ layers: ['planting', 'gullies'], planting: { year: 2027, status: 'Planned' } }, shapes)).toEqual(['planting-2027', 'gullies']);
    expect(jobLayers({ layers: ['planting', 'gullies'], planting: { status: 'Planted' } }, shapes)).toEqual(['planting-2025', 'planting-2027', 'gullies']);
    expect(jobLayers({ layers: ['planting'], planting: { year: 2099 } }, shapes)).toEqual([]);
  });
  it('says per year if it is planted, and which plant types there are', () => {
    expect(plantingLegend(shapes)).toEqual({ notes: { 'planting-2025': 'planted', 'planting-2027': 'partly planted', 'planting-0': 'to plant' }, kinds: ['Wetland', 'Riparian'] });
  });
});

describe('the card of a shape', () => {
  it('shows the lines from the map file, under the name', () => {
    expect(cardOf('paddocks', { name: 'North', ha: 1, details: [['Soil type', 'Loam']] })).toEqual({ title: 'North', kind: 'Paddock', rows: [['Soil type', 'Loam']], place: 'North' });
  });
  it('falls back on what every shape has', () => {
    expect(cardOf('planting-2027', { name: 'Area 14', year: 2027, status: 'Planned', ha: 0.07 })).toEqual({ title: 'Area 14', kind: 'Planting 2027', rows: [['To plant', '2027'], ['Size', '0.07 ha']], place: 'Area 14' });
    expect(cardOf('planting-2027', { name: 'Area 14', kind: 'Wetland' }).short).toBe('Area 14, wetland');
    expect(cardOf('pipes', {})).toEqual({ title: 'Water pipe', kind: '', rows: [], place: '' });
  });
});
