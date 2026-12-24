import { describe, expect, it } from 'vitest';
import { MAP_LAYERS } from '@workspace/planner-rules';
import { FARM_BOUNDS, LINZ_ATTRIBUTION, farmMapStyle, labelLayer, linzAerialTiles, plantingFilter, shapeLayers } from './farm-map-style';

describe('farmMapStyle', () => {
  it('uses LINZ aerial photos with attribution when a key is set', () => {
    const style = farmMapStyle('abc123');
    const aerial = style.sources.aerial;
    expect(aerial).toMatchObject({ type: 'raster', tileSize: 256, attribution: LINZ_ATTRIBUTION });
    expect((aerial as { tiles: string[] }).tiles[0]).toBe('https://basemaps.linz.govt.nz/v1/tiles/tasman-2024-2025-0.25m/WebMercatorQuad/{z}/{x}/{y}.webp?api=abc123');
    expect(style.layers.map((layer) => layer.id)).toEqual(['land', 'aerial']);
  });

  it('falls back to a plain background without a key', () => {
    const style = farmMapStyle(null);
    expect(style.sources).toEqual({});
    expect(style.layers.map((layer) => layer.id)).toEqual(['land']);
  });

  it('escapes the key inside the tile address', () => {
    expect(linzAerialTiles('a&b=c')).toContain('?api=a%26b%3Dc');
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
    const photo = (look?: 'simple' | 'aerial') => farmMapStyle('key', look).layers.find((layer) => layer.id === 'aerial')?.layout;
    expect(photo()).toEqual({ visibility: 'none' });
    expect(photo('aerial')).toEqual({ visibility: 'visible' });
  });
  it('draws every layer, each part with its own id', () => {
    const ids = MAP_LAYERS.flatMap(({ key }) => [...shapeLayers(key), labelLayer(key)]).filter((layer) => layer !== null).map((layer) => layer.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const { key } of MAP_LAYERS) expect(shapeLayers(key).length).toBeGreaterThan(0);
  });
  it('filters planting on year and status', () => {
    expect(plantingFilter()).toBeNull();
    expect(plantingFilter({ status: 'Planted' })).toEqual(['all', ['==', ['get', 'status'], 'Planted']]);
    expect(plantingFilter({ year: 2027, status: 'Planned' })).toEqual(['all', ['==', ['get', 'year'], 2027], ['==', ['get', 'status'], 'Planned']]);
  });
});
