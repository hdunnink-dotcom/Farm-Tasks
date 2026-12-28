import type { ExpressionSpecification, FilterSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl';
import type { MapLayerKey } from '@workspace/planner-rules';
import { fileKey, isPlanting, OTHER_PLANTS, PLANT_COLORS, SHOWN_LAYERS, type ShownKey } from './shown-layers';

/** The farm and a little around it, as [west, south, east, north]. */
export const FARM_BOUNDS: [number, number, number, number] = [172.8935, -41.2195, 172.919, -41.202];

export const LINZ_ATTRIBUTION = 'Sourced from LINZ. CC BY 4.0';

/** The farm cut out of the LINZ photo flown between December 2024 and March 2025, at 25 cm. Made by scripts/farm-photo.py. */
export const PHOTO_FOLDER = 'farm-photo-2024';

/** Simple is a flat drawing; Aerial puts the same shapes on the 2024 photo. */
export type MapLook = 'simple' | 'aerial';

/** The background: flat green, with the 2024 photo ready on top. `base` is the web app's own address. */
export function farmMapStyle(base: string, look: MapLook = 'simple'): StyleSpecification {
  return {
    version: 8,
    sources: {
      aerial: {
        type: 'raster',
        tiles: [`${base}${PHOTO_FOLDER}/{z}/{x}/{y}.webp`],
        tileSize: 256,
        minzoom: 13,
        maxzoom: 19,
        // Nothing outside the cut is asked for: the server answers a missing file with the app's page.
        bounds: FARM_BOUNDS,
        attribution: LINZ_ATTRIBUTION,
      },
    },
    layers: [
      { id: 'land', type: 'background', paint: { 'background-color': '#eef0e2' } },
      { id: 'aerial', type: 'raster', source: 'aerial', layout: { visibility: look === 'aerial' ? 'visible' : 'none' } },
    ],
  };
}

/** How a layer is drawn: an area, a line, a point, or lines with points. */
type Drawing = {
  /** Mixed is lines and points, and areas too when it has a fill. */
  kind: 'area' | 'line' | 'point' | 'mixed'; color: string | ExpressionSpecification; fill?: number; width?: number; dash?: number[]; labelFrom?: number;
  /** Makes some lines wider than others. */
  wider?: ExpressionSpecification;
  /** The colour in the list of layers, when the shapes have several. */
  swatch?: string;
  labelAlong?: boolean;
};

const PLANTED = '#2f6b4f';
const plantColor = ['match', ['get', 'kind'], ...Object.entries(PLANT_COLORS).flat(), OTHER_PLANTS] as unknown as ExpressionSpecification;
/** Digger jobs, from what comes first to what can wait. */
export const PRIORITY_COLORS: Record<string, string> = { 5: '#c53030', 4: '#dd6b20', 3: '#b7791f', 2: '#4a7c59', 1: '#718096' };
const priorityColor = ['match', ['get', 'kind'], ...Object.entries(PRIORITY_COLORS).flatMap(([priority, color]) => [`Priority ${priority}`, color]), '#718096'] as unknown as ExpressionSpecification;
const isPlanned: ExpressionSpecification = ['==', ['get', 'status'], 'Planned'];

const DRAWINGS: Record<MapLayerKey, Drawing> = {
  boundary: { kind: 'area', color: '#24332b', fill: 0, width: 3 },
  paddocks: { kind: 'area', color: '#8aa06f', fill: 0.18, width: 1.2, labelFrom: 13 },
  orchards: { kind: 'area', color: '#c05621', fill: 0.2, width: 1.5, dash: [1, 1.5], labelFrom: 13.5 },
  gullies: { kind: 'area', color: '#3f8f5f', fill: 0.28, width: 1, labelFrom: 14 },
  wet: { kind: 'area', color: '#5b9bb5', fill: 0.3, width: 0.5 },
  biogro: { kind: 'area', color: '#b83280', fill: 0.12, width: 2, dash: [3, 2], labelFrom: 15 },
  planting: { kind: 'area', color: plantColor, fill: 0.5, width: 2, labelFrom: 15 },
  weeds: { kind: 'area', color: '#d69e2e', fill: 0.35, width: 1.5, dash: [2, 1] },
  culverts: { kind: 'point', color: '#6b46c1', labelFrom: 15 },
  wetland: { kind: 'mixed', color: '#0f766e', fill: 0.3, width: 2, dash: [2, 1.2], labelFrom: 16 },
  floods: { kind: 'line', color: '#7c3aed', width: 1, wider: ['match', ['get', 'kind'], 'Large', 2.4, 'Medium', 1.6, 1] },
  streams: { kind: 'mixed', color: '#2f9fd0', width: 1.8, labelFrom: 16, labelAlong: true },
  ponds: { kind: 'mixed', color: '#1f6fa8', fill: 0.65, width: 1.2, labelFrom: 15.5 },
  tracks: { kind: 'line', color: '#a08b6a', width: 1.8 },
  buildings: { kind: 'area', color: '#6d5a4b', fill: 0.75, width: 1, labelFrom: 16.5 },
  pipes: { kind: 'line', color: '#2b6cb0', width: 2 },
  power: { kind: 'mixed', color: '#b7950b', width: 2.4, dash: [3, 1.5], labelFrom: 16.5 },
  troughs: { kind: 'point', color: '#2b6cb0', labelFrom: 16 },
  tanks: { kind: 'point', color: '#1a365d', labelFrom: 15 },
  pumps: { kind: 'point', color: '#c53030', labelFrom: 15 },
  valves: { kind: 'point', color: '#319795', labelFrom: 17 },
  fences: { kind: 'line', color: '#744210', width: 1.8 },
  'fence-work': { kind: 'mixed', color: '#c53030', width: 2.4, dash: [2, 1], labelFrom: 16 },
  gates: { kind: 'point', color: '#744210', labelFrom: 16 },
  connections: { kind: 'line', color: '#805ad5', width: 2, dash: [1, 1] },
  yards: { kind: 'point', color: '#4a5568', labelFrom: 14 },
  digger: { kind: 'point', color: priorityColor, labelFrom: 15, swatch: PRIORITY_COLORS[5] },
};

const drawingOf = (key: ShownKey): Drawing => DRAWINGS[fileKey(key)];

/** How strongly an area is shaded: light on the photo, so the ground shows through. Planting keeps more, for its colours. */
export const areaShade = (key: ShownKey, look: MapLook): number => (drawingOf(key).fill ?? 0) * (look !== 'aerial' ? 1 : isPlanting(key) || shapeKind(key) === 'mixed' ? 0.6 : 0.25);
export const shapeKind = (key: ShownKey): Drawing['kind'] => drawingOf(key).kind;

export const layerSource = (key: string): string => `farm-${key}`;

/** The spots for a layer's names, apart from its shapes. */
export const nameSource = (source: string): string => `${source}-names`;

/** The dot or line colour next to a layer's name. */
export function layerColor(key: ShownKey): string {
  const { color, swatch } = drawingOf(key);
  return swatch ?? (typeof color === 'string' ? color : PLANTED);
}

/** Everything that draws one layer of shapes, each with its own id that starts with the source. */
export function shapeLayers(key: ShownKey): LayerSpecification[] {
  const { kind, color, fill = 0, width = 1.5, dash, wider } = drawingOf(key);
  const filled = kind === 'mixed' && fill > 0;
  const notPoint: FilterSpecification = ['!=', ['geometry-type'], 'Point'];
  const wide = (times: number) => (wider ? ['*', wider, width * times] as ExpressionSpecification : width * times);
  const source = layerSource(key);
  const layers: LayerSpecification[] = [];
  if (kind === 'area' || filled) layers.push({ id: `${source}:fill`, type: 'fill', source, paint: { 'fill-color': color, 'fill-opacity': fill }, ...(filled ? { filter: notPoint } : {}) });
  const line = (part: string, dashes?: number[], filter?: FilterSpecification): LayerSpecification => ({
    id: `${source}:${part}`, type: 'line', source, layout: { 'line-join': 'round' },
    paint: { 'line-color': color, 'line-width': ['interpolate', ['linear'], ['zoom'], 14, wide(0.7), 18, wide(1.6)], ...(dashes ? { 'line-dasharray': dashes } : {}) },
    ...(filter ? { filter } : {}),
  });
  // Planting still to come has a dashed edge.
  if (isPlanting(key)) layers.push(line('line', undefined, ['!', isPlanned]), line('planned', [2, 1.2], isPlanned));
  else if (kind !== 'point') layers.push(line('line', dash, kind === 'mixed' ? notPoint : undefined));
  if (kind === 'point' || kind === 'mixed') {
    layers.push({
      id: `${source}:point`, type: 'circle', source,
      paint: { 'circle-color': color, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1.5, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 13, 2, 18, 7] },
      ...(kind === 'mixed' ? { filter: ['==', ['geometry-type'], 'Point'] as FilterSpecification } : {}),
    });
  }
  return layers;
}

/** The names of a layer's shapes, drawn above every shape. */
export function labelLayer(key: ShownKey): LayerSpecification | null {
  const { kind, labelFrom, labelAlong } = drawingOf(key);
  if (labelFrom === undefined) return null;
  return {
    id: `${layerSource(key)}:label`, type: 'symbol', source: nameSource(layerSource(key)), minzoom: labelFrom,
    layout: { 'text-field': ['coalesce', ['get', 'name'], ''], 'text-size': 12, 'text-max-width': labelAlong ? 40 : 8, ...(labelAlong ? { 'text-rotate': ['coalesce', ['get', 'turn'], 0] as ExpressionSpecification, 'text-rotation-alignment': 'map' as const } : kind === 'area' ? {} : { 'text-offset': [0, 0.9], 'text-anchor': 'top' }) },
    paint: { 'text-color': '#24332b', 'text-halo-color': '#ffffff', 'text-halo-width': 1.6 },
  };
}

/** The farm's own outline is always on, so there is always something to find your way by. */
export const ALWAYS_ON: ShownKey = 'boundary';
export const BOUNDARY_COLOR: Record<MapLook, string> = { simple: '#24332b', aerial: '#ffe45c' };

export const START_LAYERS: ShownKey[] = SHOWN_LAYERS.filter((layer) => layer.start).map((layer) => layer.key);

/** The areas of an overview, such as hand release, each in its own colour. */
export const AREAS_SOURCE = 'farm-areas';
export function areaLayers(): LayerSpecification[] {
  const color: ExpressionSpecification = ['get', 'color'];
  return [
    { id: `${AREAS_SOURCE}:fill`, type: 'fill', source: AREAS_SOURCE, paint: { 'fill-color': color, 'fill-opacity': 0.55 } },
    { id: `${AREAS_SOURCE}:line`, type: 'line', source: AREAS_SOURCE, layout: { 'line-join': 'round' }, paint: { 'line-color': color, 'line-width': 2.5 } },
    {
      id: `${AREAS_SOURCE}:label`, type: 'symbol', source: nameSource(AREAS_SOURCE), minzoom: 14.5,
      layout: { 'text-field': ['get', 'name'], 'text-size': 12, 'text-max-width': 8 },
      paint: { 'text-color': '#24332b', 'text-halo-color': '#ffffff', 'text-halo-width': 1.6 },
    },
  ];
}
