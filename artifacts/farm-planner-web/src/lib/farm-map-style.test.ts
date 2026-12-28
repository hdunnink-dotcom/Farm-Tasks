import { existsSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { areaLayers, areaShade, FARM_BOUNDS, LINZ_ATTRIBUTION, PHOTO_FOLDER, farmMapStyle, labelLayer, layerColor, shapeLayers } from './farm-map-style';
import { SHOWN_LAYERS } from './shown-layers';

describe('farmMapStyle', () => {
  it("uses the app's own copy of the 2024 photo, with attribution", () => {
    const style = farmMapStyle('https://farm.example/');
    expect(style.sources.aerial).toMatchObject({
      type: 'raster', tiles: ['https://farm.example/farm-photo-2024/{z}/{x}/{y}.webp'], bounds: FARM_BOUNDS, attribution: LINZ_ATTRIBUTION,
    });
    expect(style.layers.map((layer) => layer.id)).toEqual(['land', 'aerial']);
  });

  it('has a photo file for every part of the farm the map can ask for', () => {
    const [west, south, east, north] = FARM_BOUNDS;
    const { minzoom, maxzoom } = farmMapStyle('/').sources.aerial as { minzoom: number; maxzoom: number };
    const y = (lat: number, zoom: number) => Math.floor((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2 * 2 ** zoom);
    const x = (lng: number, zoom: number) => Math.floor((lng + 180) / 360 * 2 ** zoom);
    const missing: string[] = [];
    for (let zoom = minzoom; zoom <= maxzoom; zoom += 1) {
      for (let column = x(west, zoom); column <= x(east, zoom); column += 1) {
        for (let row = y(north, zoom); row <= y(south, zoom); row += 1) {
          const file = `${PHOTO_FOLDER}/${zoom}/${column}/${row}.webp`;
          if (!existsSync(path.resolve(import.meta.dirname, '../../public', file))) missing.push(file);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it('frames the Ngātīmoti farm', () => {
    const [west, south, east, north] = FARM_BOUNDS;
    expect(west).toBeLessThan(172.8965);
    expect(east).toBeGreaterThan(172.916);
    expect(south).toBeLessThan(-41.2175);
    expect(north).toBeGreaterThan(-41.204);
  });
});

describe('the shapes', () => {
  it('opens simple, with the photo ready underneath', () => {
    const photo = (look?: 'simple' | 'aerial') => farmMapStyle('/', look).layers.find((layer) => layer.id === 'aerial')?.layout;
    expect(photo()).toEqual({ visibility: 'none' });
    expect(photo('aerial')).toEqual({ visibility: 'visible' });
  });
  it('shades areas lightly on the photo, so the ground shows', () => {
    expect(areaShade('gullies', 'simple')).toBeCloseTo(0.28);
    expect(areaShade('gullies', 'aerial')).toBeCloseTo(0.07);
  });
  it('draws every layer, each part with its own id', () => {
    const ids = SHOWN_LAYERS.flatMap(({ key }) => [...shapeLayers(key), labelLayer(key)]).filter((layer) => layer !== null).map((layer) => layer.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const { key } of SHOWN_LAYERS) expect(shapeLayers(key).length).toBeGreaterThan(0);
  });
  it('dashes the edge of planting still to come, and keeps its colours on the photo', () => {
    expect(shapeLayers('planting-2027').map((layer) => [layer.id, 'line-dasharray' in (layer.paint ?? {})])).toEqual([['farm-planting-2027:fill', false], ['farm-planting-2027:line', false], ['farm-planting-2027:planned', true]]);
    expect(areaShade('planting-2027', 'aerial')).toBeCloseTo(0.3);
  });
  it('draws ponds with a fill and dams as points, and turns stream names along their lines', () => {
    expect(shapeLayers('ponds').map((layer) => [layer.id, layer.type])).toEqual([['farm-ponds:fill', 'fill'], ['farm-ponds:line', 'line'], ['farm-ponds:point', 'circle']]);
    expect(labelLayer('streams')?.layout).toMatchObject({ 'text-rotate': ['coalesce', ['get', 'turn'], 0], 'text-rotation-alignment': 'map', 'text-max-width': 40 });
    // The blocks go by their own names first.
    expect((labelLayer('streams') as { minzoom: number }).minzoom).toBeGreaterThan((labelLayer('gullies') as { minzoom: number }).minzoom + 1);
  });
  it('takes the names from their own spots, so a name is not repeated over the shape', () => {
    for (const layer of [labelLayer('gullies'), labelLayer('streams'), areaLayers().find(({ type }) => type === 'symbol')]) expect(layer).toMatchObject({ source: expect.stringMatching(/-names$/) });
    expect(labelLayer('streams')?.layout).not.toHaveProperty('symbol-placement');
  });
  it('gives digger jobs a colour per priority', () => {
    expect(JSON.stringify(shapeLayers('digger')[0]!.paint)).toContain('Priority 5');
    expect(layerColor('digger')).toMatch(/^#/);
  });
});
