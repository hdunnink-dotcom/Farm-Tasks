import type { StyleSpecification } from 'maplibre-gl';

/** The farm and a little around it, as [west, south, east, north]. */
export const FARM_BOUNDS: [number, number, number, number] = [172.8935, -41.2195, 172.919, -41.202];

export const LINZ_ATTRIBUTION = 'Sourced from LINZ. CC BY 4.0';

export function linzAerialTiles(apiKey: string): string {
  return `https://basemaps.linz.govt.nz/v1/tiles/aerial/WebMercatorQuad/{z}/{x}/{y}.webp?api=${encodeURIComponent(apiKey)}`;
}

/** Aerial photos from LINZ when a key is set, otherwise a plain background so pins still show. */
export function farmMapStyle(apiKey: string | null): StyleSpecification {
  const style: StyleSpecification = {
    version: 8,
    sources: {},
    layers: [{ id: 'land', type: 'background', paint: { 'background-color': '#e9e4d3' } }],
  };
  if (apiKey) {
    style.sources.aerial = {
      type: 'raster',
      tiles: [linzAerialTiles(apiKey)],
      tileSize: 256,
      maxzoom: 19,
      attribution: LINZ_ATTRIBUTION,
    };
    style.layers.push({ id: 'aerial', type: 'raster', source: 'aerial' });
  }
  return style;
}
