import { describe, expect, it } from 'vitest';
import { FARM_BOUNDS, LINZ_ATTRIBUTION, farmMapStyle, linzAerialTiles } from './farm-map-style';

describe('farmMapStyle', () => {
  it('uses LINZ aerial photos with attribution when a key is set', () => {
    const style = farmMapStyle('abc123');
    const aerial = style.sources.aerial;
    expect(aerial).toMatchObject({ type: 'raster', tileSize: 256, attribution: LINZ_ATTRIBUTION });
    expect((aerial as { tiles: string[] }).tiles[0]).toBe('https://basemaps.linz.govt.nz/v1/tiles/aerial/WebMercatorQuad/{z}/{x}/{y}.webp?api=abc123');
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
