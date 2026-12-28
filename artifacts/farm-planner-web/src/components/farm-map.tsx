import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { GeoJSONSource, GeoJSONSourceSpecification, Map as MapLibreMap, Marker } from 'maplibre-gl';
import { aucklandDate, geometryBounds, type MapFeature } from '@workspace/planner-rules';
import { MapCard } from '@/components/map-card';
import { MapLayersPanel } from '@/components/map-layers-panel';
import { useMapLayers, usePlaceShapes } from '@/hooks/use-map-layers';
import { backCloses } from '@/lib/back-closes';
import { ALWAYS_ON, areaLayers, AREAS_SOURCE, areaShade, BOUNDARY_COLOR, FARM_BOUNDS, farmMapStyle, labelLayer, layerSource, nameSource, shapeKind, shapeLayers, type MapLook } from '@/lib/farm-map-style';
import { fadeAround, jobFocus, type JobFocus, type MapJob } from '@/lib/job-map';
import { joinChoice, keepChoice, keptChoice, NOTHING_CHOSEN, openingChoice, quickView, shownLayers, switchGroup, tickLayer, type LayerChoice } from '@/lib/map-layer-choice';
import { labelSpots } from '@/lib/map-labels';
import type { MapPin } from '@/lib/map-pins';
import { takeMapPicture, type MapPicture } from '@/lib/map-picture';
import { toast } from '@/hooks/use-toast';
import { cardOf, isPlanting, jobLayers, plantingLegend, SHOWN_LAYERS, shownShapes, type CardInfo, type ShownKey } from '@/lib/shown-layers';
import { placeAt } from '@/lib/where-rules';

export type FarmMapProps = {
  pins: MapPin[];
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
  /** Opens a job from its pin's card in full screen. */
  onOpen?: (id: string) => void;
  /** Links the places on the map to all the work there. */
  workLinks?: boolean;
  /** When set, tapping the map calls this with the tapped point and the farm area there. */
  onPick?: (latitude: number, longitude: number, placeId: string | null) => void;
  /** When set, tapping the map calls this with the tapped point, for a new marker. */
  onAdd?: (latitude: number, longitude: number) => void;
  /** Lets the pins be dragged with a finger or the mouse. */
  onMovePin?: (id: string, latitude: number, longitude: number) => void;
  /** Adds a Move pins button, and one on the card of a pin, which gives that pin. */
  onStartMove?: (id?: string) => void;
  /** Keeps the view where it is while the pins change. */
  still?: boolean;
  /** Shown on the map, in full screen too. */
  overlay?: ReactNode;
  /** Farm areas picked so far, coloured in. Pass it with onPick. */
  pickedIds?: string[];
  height?: number;
  ariaLabel?: string;
  /** The job the map is about: it opens with that job's layers and area. */
  job?: MapJob;
  /** The map is the page: one finger moves it, a pin always shows its card, and it only moves to go to a place. */
  page?: boolean;
  /** As high as the box it is in. */
  fill?: boolean;
  /** A button on the map that turns something on or off, in full screen too. */
  toggle?: { label: string; on: boolean; onClick: () => void };
  /** Adds a Print button. It gives the picture of what the map shows, once full screen is closed. */
  onPrint?: (picture: MapPicture) => void;
  /** An overview with its own list and details next to the map, such as hand release. */
  field?: FieldOverview;
};

export type FieldOverview = {
  /** Coloured in and tapped in place of the farm's own shapes. */
  areas?: FieldArea[];
  openId?: string | null;
  onTap?: (id: string | null) => void;
  /** Brought into view each time a new one is given. */
  goTo: [number, number, number, number] | null;
  /** The open one's details, for full screen, where the list can't be seen. */
  card?: { title: string; content: ReactNode };
  /** A button on the full screen map, where the one next to the list can't be reached. */
  action?: { label: string; onClick: () => void };
};
export type FieldArea = { id: string; name: string; color: string; shapes: MapFeature[] };

const LOOK_KEY = 'farm-map-look';
const NO_LAYERS: Record<string, unknown[]> = {};
type ShapeData = Exclude<GeoJSONSourceSpecification['data'], string>;
const collection = (features: unknown[]) => ({ type: 'FeatureCollection', features }) as ShapeData;

function keptLook(): MapLook {
  try {
    return localStorage.getItem(LOOK_KEY) === 'aerial' ? 'aerial' : 'simple';
  } catch {
    return 'simple';
  }
}

/** The shapes under a tap, topmost first. Points and lines are thin, so close by counts too; a line that is only close by comes last. */
export function tappedShapes(map: Pick<MapLibreMap, 'queryRenderedFeatures'>, { x, y }: { x: number; y: number }): Array<{ key: ShownKey; index: number }> {
  const within = (away: number) => map.queryRenderedFeatures([[x - away, y - away], [x + away, y + away]]).flatMap((hit) => {
    const key = SHOWN_LAYERS.find((layer) => layerSource(layer.key) === hit.source)?.key;
    return key && key !== ALWAYS_ON && typeof hit.id === 'number' ? [{ key, index: hit.id }] : [];
  });
  const around = within(8);
  const areas = [within(0), around].map((hits) => hits.filter(({ key }) => shapeKind(key) === 'area')).find((hits) => hits.length) ?? [];
  const hits = [...around.filter(({ key }) => ['point', 'mixed'].includes(shapeKind(key))), ...within(3).filter(({ key }) => shapeKind(key) === 'line'), ...areas, ...around];
  const inArea = (key: ShownKey, index: number) => areas.some((area) => area.key === key && area.index === index);
  return hits.filter((hit, i) => (shapeKind(hit.key) !== 'area' || inArea(hit.key, hit.index)) && hits.findIndex((other) => other.key === hit.key && other.index === hit.index) === i).slice(0, 6);
}

/** What to say when the farm itself is missing from the map. */
export function mapNote(shapes: { isSuccess: boolean; isError: boolean; isFetching: boolean }, hasBoundary: boolean): string {
  if (hasBoundary || shapes.isFetching) return '';
  if (shapes.isError) return 'Could not load the farm shapes. Try again with signal.';
  return shapes.isSuccess ? 'The farm shapes are not loaded yet. Harnold loads the map file in Settings, Farm map.' : '';
}

export function webglAvailable(): boolean {
  if (typeof WebGL2RenderingContext === 'undefined' && typeof WebGLRenderingContext === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

/** Never changes while the map is open: the map library adds its own class to it for full screen. */
const frame = 'relative w-full overflow-hidden rounded-xl [&:fullscreen]:rounded-none [&.maplibregl-pseudo-fullscreen]:rounded-none border border-[hsl(var(--border))] bg-[hsl(var(--muted))]';

function pinElement(pin: MapPin, selected: boolean, movable: boolean, onClick: () => void): HTMLElement {
  const holder = document.createElement('div');
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = pin.text?.slice(0, 4) ?? String(pin.number);
  button.setAttribute('aria-label', pin.jobs || pin.text !== undefined ? pin.label : `Task ${pin.number}: ${pin.label}`);
  const size = selected || movable ? 36 : 28;
  // A finger needs more room than the marker shows.
  if (movable) holder.style.padding = '6px';
  Object.assign(button.style, {
    width: `${size}px`,
    height: `${size}px`,
    borderRadius: '50%',
    border: '2px solid #ffffff',
    background: pin.color ?? (pin.done ? '#6b7f73' : '#2f6b4f'),
    color: '#ffffff',
    font: '700 13px/1 system-ui, sans-serif',
    boxShadow: selected ? '0 0 0 4px rgba(47,107,79,.35), 0 2px 6px rgba(0,0,0,.5)' : '0 1px 4px rgba(0,0,0,.55)',
    cursor: movable ? 'grab' : 'pointer',
    padding: '0',
  } satisfies Partial<CSSStyleDeclaration>);
  holder.addEventListener('click', (event) => { event.stopPropagation(); onClick(); });
  holder.appendChild(button);
  return holder;
}

/** The job's layers, area and box, once its shapes are here. */
export function useJobFocus(job?: MapJob): { focus: JobFocus | null; layers: Record<string, unknown[]>; atlasLink: string } {
  const shapes = useMapLayers().data;
  const layers = shapes?.layers ?? NO_LAYERS;
  const places = usePlaceShapes(Boolean(job?.placeIds?.length)).data;
  const jobKey = job ? JSON.stringify([job.task, job.group, job.workType, job.placeIds, job.latitude, job.longitude]) : '';
  // eslint-disable-next-line react-hooks/exhaustive-deps -- jobKey stands for the parts of the job the map uses
  const focus = useMemo(() => (job ? jobFocus(job, aucklandDate(new Date()), places ?? [], layers) : null), [jobKey, places, layers]);
  return { focus, layers, atlasLink: shapes?.atlasLink ?? '' };
}

/** The width under which the app uses its phone layout. */
const PHONE = '(max-width: 1023px)';
const TAP_SETTLES_MS = 600;

/** Puts the map above everything else in the app, also when it sits inside a job's window. */
function onTop(map: HTMLElement | null, on: boolean) {
  if (!map?.showPopover) return;
  if (on) { map.popover = 'manual'; map.showPopover(); } else map.removeAttribute('popover');
}

function LiveFarmMap({ pins, selectedId, onSelect, onOpen, workLinks, onPick, onAdd, onMovePin, onStartMove, still = false, overlay, pickedIds, height = 280, ariaLabel = 'Farm map', job, page = false, fill = false, toggle, onPrint, field }: FarmMapProps) {
  const picking = Boolean(onPick);
  const { focus, layers, atlasLink } = useJobFocus(picking ? { task: '', placeIds: pickedIds ?? [] } : job);
  const areas = usePlaceShapes(picking).data;
  const tappedAt = useRef(0);
  const [look, setLook] = useState<MapLook>(keptLook);
  const [panelOpen, setPanelOpen] = useState(false);
  const [kept] = useState(keptChoice);
  /** Changes made on this map; these win over the job's own layers. */
  const [byHand, setByHand] = useState<LayerChoice>(NOTHING_CHOSEN);
  const shapes = useMemo(() => shownShapes(layers), [layers]);
  const jobKeys = focus ? jobLayers(focus.view, shapes).join() : '';
  const choice = useMemo(() => joinChoice(openingChoice(kept, jobKeys.split(',').filter(Boolean) as ShownKey[]), byHand), [kept, byHand, jobKeys]);
  const hasAreas = Boolean(field?.areas);
  // The overview's own colours take the place of the planting layers.
  const shown = useMemo(() => new Set([...shownLayers(choice)].filter((key) => !hasAreas || !isPlanting(key))), [choice, hasAreas]);
  const choose = (change: LayerChoice) => {
    setByHand(joinChoice(byHand, change));
    keepChoice(change);
  };
  const available = useMemo(() => new Set(Object.keys(shapes)), [shapes]);
  const planting = useMemo(() => plantingLegend(shapes), [shapes]);
  /** What was tapped: shapes on one spot, or a pin with its jobs. */
  const [tapped, setTapped] = useState<{ shapes: Array<{ key: ShownKey; index: number }>; at: number } | { pin: string; at: number } | null>(null);
  const [fullScreen, setFullScreen] = useState(false);
  const shapesQuery = useMapLayers();
  const box = useRef<HTMLDivElement>(null);
  const frameBox = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const libRef = useRef<typeof import('maplibre-gl') | null>(null);
  const markers = useRef<Marker[]>([]);
  const latest = useRef({ pins, onSelect, onPick, onAdd, onMovePin, still, areas, field, large: page, cards: page });
  /** Nothing about the job shows beside the map, so its card shows on it. */
  const large = page || fullScreen;
  /** On a phone the card would cover a small map, so it waits for full screen. */
  const showCards = large || !window.matchMedia?.(PHONE).matches;
  latest.current = { pins, onSelect, onPick, onAdd, onMovePin, still, areas, field, large, cards: showCards };
  const movable = Boolean(onMovePin);
  const tapping = Boolean(onPick || onAdd);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const pinKey = pins.map((pin) => `${pin.id}:${pin.lat}:${pin.lng}:${pin.number}:${pin.done}:${pin.text ?? ''}:${pin.color ?? ''}:${pin.fixed ?? ''}`).join('|');

  useEffect(() => {
    if (!box.current) return;
    let cancelled = false;
    let map: MapLibreMap | null = null;
    let leave = () => {};
    void (async () => {
      try {
        const [lib, worker] = await Promise.all([
          import('maplibre-gl'),
          import('maplibre-gl/dist/maplibre-gl-worker.mjs?url'),
          import('maplibre-gl/dist/maplibre-gl.css'),
        ]);
        if (cancelled || !box.current) return;
        const maplibre = (lib as { default?: typeof import('maplibre-gl') }).default ?? lib;
        // Vite does not copy maplibre's worker file on its own, so hand it the built address.
        maplibre.setWorkerUrl(worker.default);
        map = new maplibre.Map({
          container: box.current,
          style: farmMapStyle(new URL(import.meta.env.BASE_URL, window.location.href).href, keptLook()),
          bounds: FARM_BOUNDS,
          fitBoundsOptions: { padding: 8 },
          maxZoom: 19,
          attributionControl: { compact: true },
        });
        map.addControl(new maplibre.NavigationControl({ showCompass: false }), 'top-right');
        map.addControl(new maplibre.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: false }), 'top-right');
        // On a phone the map fills the app instead of the screen: Chrome lays its own message over a page that takes the screen.
        const inApp = window.matchMedia?.(PHONE).matches ?? false;
        const whole = frameBox.current;
        const back = backCloses(() => whole?.querySelector<HTMLButtonElement>('.maplibregl-ctrl-shrink')?.click());
        const full = new maplibre.FullscreenControl({ container: whole ?? undefined, pseudo: inApp });
        full.on('fullscreenstart', () => { setFullScreen(true); if (inApp) { onTop(whole, true); back.opened(); } });
        full.on('fullscreenend', () => { setFullScreen(false); if (inApp) { onTop(whole, false); back.closed(); } if (!page && window.matchMedia?.(PHONE).matches) setTapped(null); });
        leave = () => back.closed();
        map.addControl(full, 'top-right');
        const live = map;
        // Full screen shows the same piece of farm, larger.
        let size = { width: box.current.clientWidth, height: box.current.clientHeight };
        live.on('resize', () => {
          const next = { width: live.getContainer().clientWidth, height: live.getContainer().clientHeight };
          const grown = Math.min(next.width / size.width, next.height / size.height);
          size = next;
          if (Number.isFinite(grown) && (grown > 1.25 || (grown > 0 && grown < 0.8))) live.setZoom(live.getZoom() + Math.log2(grown));
        });
        live.on('click', (event) => {
          const { onPick, onAdd } = latest.current;
          if (onPick || onAdd) {
            const { lat, lng } = event.lngLat;
            tappedAt.current = Date.now();
            onAdd?.(lat, lng);
            onPick?.(lat, lng, placeAt(latest.current.areas ?? [], lat, lng)?.id ?? null);
            return;
          }
          if (latest.current.onMovePin) return;
          const overview = latest.current.field;
          if (overview) {
            const id = overview.areas ? live.queryRenderedFeatures(event.point).find((hit) => hit.source === AREAS_SOURCE)?.properties.place : undefined;
            overview.onTap?.(typeof id === 'string' ? id : null);
            latest.current.onSelect?.(null);
            return;
          }
          const hits = latest.current.cards ? tappedShapes(live, event.point) : [];
          setTapped(hits.length ? { shapes: hits, at: 0 } : null);
          if (hits.length) setPanelOpen(false);
          // In full screen a tap beside the pins lets go of the job, and the map stays where it is.
          if (latest.current.large) { tappedAt.current = Date.now(); latest.current.onSelect?.(null); }
        });
        live.on('load', () => {
          if (cancelled) return;
          for (const source of [...SHOWN_LAYERS.map(({ key }) => layerSource(key)), AREAS_SOURCE].flatMap((id) => [id, nameSource(id)])) live.addSource(source, { type: 'geojson', data: collection([]) });
          live.addSource('farm-fade', { type: 'geojson', data: collection([]) });
          live.addSource('farm-tapped', { type: 'geojson', data: collection([]) });
          live.addSource('farm-focus', { type: 'geojson', data: collection([]) });
          SHOWN_LAYERS.forEach(({ key }) => shapeLayers(key).forEach((layer) => live.addLayer(layer)));
          areaLayers().filter(({ type }) => type !== 'symbol').forEach((layer) => live.addLayer(layer));
          live.addLayer({ id: 'farm-fade', type: 'fill', source: 'farm-fade', paint: { 'fill-color': '#eef0e2', 'fill-opacity': 0.55, 'fill-antialias': false } });
          live.addLayer({ id: 'farm-picked', type: 'fill', source: 'farm-focus', paint: { 'fill-color': '#2f6b4f', 'fill-opacity': 0 } });
          live.addLayer({ id: 'farm-focus', type: 'line', source: 'farm-focus', paint: { 'line-color': '#1f3d2d', 'line-width': 2.5, 'line-dasharray': [2, 1.5] } });
          live.moveLayer(`${layerSource(ALWAYS_ON)}:line`);
          SHOWN_LAYERS.forEach(({ key }) => { const label = labelLayer(key); if (label) live.addLayer(label); });
          areaLayers().filter(({ type }) => type === 'symbol').forEach((layer) => live.addLayer(layer));
          live.addLayer({ id: 'farm-tapped:edge', type: 'line', source: 'farm-tapped', filter: ['!=', ['geometry-type'], 'Point'], paint: { 'line-color': '#ffffff', 'line-width': 7, 'line-opacity': 0.9 } });
          live.addLayer({ id: 'farm-tapped:line', type: 'line', source: 'farm-tapped', filter: ['!=', ['geometry-type'], 'Point'], paint: { 'line-color': '#d53f8c', 'line-width': 3.5 } });
          live.addLayer({ id: 'farm-tapped:point', type: 'circle', source: 'farm-tapped', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 12, 'circle-opacity': 0, 'circle-stroke-color': '#d53f8c', 'circle-stroke-width': 3.5 } });
          libRef.current = maplibre;
          mapRef.current = live;
          setLoaded(true);
        });
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      leave();
      markers.current.forEach((marker) => marker.remove());
      markers.current = [];
      map?.remove();
      mapRef.current = null;
      setLoaded(false);
    };
  }, []);

  // The shapes, and which of them show.
  useEffect(() => {
    const map = mapRef.current;
    if (!loaded || !map) return;
    for (const { key } of SHOWN_LAYERS) {
      (map.getSource(layerSource(key)) as GeoJSONSource | undefined)?.setData(collection((shapes[key] ?? []).map(({ properties: { details: _details, ...properties }, ...shape }, id) => ({ ...shape, id, properties }))));
      if (labelLayer(key)) (map.getSource(nameSource(layerSource(key))) as GeoJSONSource | undefined)?.setData(collection(labelSpots(shapes[key] ?? [])));
    }
    setTapped(null);
  }, [loaded, shapes]);

  const spot = tapped && 'shapes' in tapped ? tapped.shapes[tapped.at] : undefined;
  const tappedShape = spot && shown.has(spot.key) ? shapes[spot.key]?.[spot.index] : undefined;
  useEffect(() => {
    // A place without a shape gets a ring on its spot.
    const spot = page && focus?.bounds && !focus.shapes.length ? { type: 'Feature', geometry: { type: 'Point', coordinates: focus.bounds.slice(0, 2) } } : undefined;
    const marked = tappedShape ?? spot;
    if (loaded) (mapRef.current?.getSource('farm-tapped') as GeoJSONSource | undefined)?.setData(collection(marked ? [{ ...marked, properties: {} }] : []));
  }, [loaded, tappedShape, page, focus]);

  useEffect(() => {
    const map = mapRef.current;
    if (!loaded || !map) return;
    for (const { key } of SHOWN_LAYERS) {
      const visibility = shown.has(key) ? 'visible' : 'none';
      [...shapeLayers(key), labelLayer(key)].forEach((layer) => { if (layer) map.setLayoutProperty(layer.id, 'visibility', visibility); });
      if (map.getLayer(`${layerSource(key)}:fill`)) map.setPaintProperty(`${layerSource(key)}:fill`, 'fill-opacity', areaShade(key, look));
    }
    map.setLayoutProperty('aerial', 'visibility', look === 'aerial' ? 'visible' : 'none');
    map.setPaintProperty(`${layerSource(ALWAYS_ON)}:line`, 'line-color', BOUNDARY_COLOR[look]);
    map.setPaintProperty('farm-fade', 'fill-color', look === 'aerial' ? '#101a14' : '#eef0e2');
  }, [loaded, shown, look]);

  useEffect(() => {
    const map = mapRef.current;
    if (!loaded || !map) return;
    const shapes: MapFeature[] = focus?.shapes ?? [];
    (map.getSource('farm-focus') as GeoJSONSource).setData(collection(shapes));
    (map.getSource('farm-fade') as GeoJSONSource).setData(collection(picking ? [] : fadeAround(shapes)));
    map.setPaintProperty('farm-picked', 'fill-opacity', picking ? 0.45 : 0);
  }, [loaded, focus, picking]);

  // The overview's areas, the open one with an edge, and going to the one picked from the list.
  const fieldAreas = field?.areas;
  useEffect(() => {
    if (!loaded) return;
    const features = (fieldAreas ?? []).flatMap(({ id, name, color, shapes }) => shapes.map(({ type, geometry }) => ({ type, geometry, properties: { place: id, name, color } })));
    (mapRef.current?.getSource(AREAS_SOURCE) as GeoJSONSource | undefined)?.setData(collection(features));
    (mapRef.current?.getSource(nameSource(AREAS_SOURCE)) as GeoJSONSource | undefined)?.setData(collection(labelSpots(features)));
  }, [loaded, fieldAreas]);
  const openArea = field?.openId;
  useEffect(() => {
    if (!loaded || !fieldAreas) return;
    const shapes = fieldAreas.find(({ id }) => id === openArea)?.shapes ?? [];
    (mapRef.current?.getSource('farm-tapped') as GeoJSONSource | undefined)?.setData(collection(shapes.map(({ type, geometry }) => ({ type, geometry, properties: {} }))));
  }, [loaded, fieldAreas, openArea, tappedShape, focus]);
  const goTo = field?.goTo;
  useEffect(() => {
    if (loaded && goTo) mapRef.current?.fitBounds(goTo, { padding: 48, maxZoom: 17, duration: 400 });
  }, [loaded, goTo]);

  const lit = selectedId ?? (page && tapped && 'pin' in tapped ? tapped.pin : null);
  const wentTo = useRef<JobFocus | 'farm' | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    const lib = libRef.current;
    if (!loaded || !map || !lib) return;
    markers.current.forEach((marker) => marker.remove());
    markers.current = latest.current.pins.map((pin) => {
      const drags = movable && !pin.fixed;
      const element = pinElement(pin, pin.id === lit, drags, () => {
        if (!movable && !latest.current.field) { setTapped({ pin: pin.id, at: 0 }); setPanelOpen(false); }
        latest.current.onSelect?.(pin.id);
      });
      const marker = new lib.Marker({ element, draggable: drags }).setLngLat([pin.lng, pin.lat]).addTo(map);
      marker.on('dragend', () => {
        const { lat, lng } = marker.getLngLat();
        tappedAt.current = Date.now();
        latest.current.onMovePin?.(pin.id, lat, lng);
      });
      return marker;
    });
    if (page) {
      const farm = geometryBounds(((shapes[ALWAYS_ON] ?? []) as MapFeature[]).map((shape) => shape.geometry));
      if (focus?.bounds && wentTo.current !== focus) { setTapped(null); map.fitBounds(focus.bounds, { padding: 48, maxZoom: 18, duration: 400 }); }
      // It opens on the whole farm, as large as it goes.
      else if (!wentTo.current && farm) map.fitBounds(farm, { padding: 24, duration: 0 });
      wentTo.current = focus ?? (wentTo.current || (farm ? 'farm' : null));
      return;
    }
    // In full screen the map only moves by hand.
    if (latest.current.still || latest.current.large || Date.now() - tappedAt.current < TAP_SETTLES_MS) return;
    const selected = latest.current.pins.find((pin) => pin.id === selectedId);
    if (focus?.shapes.length && focus.bounds) map.fitBounds(focus.bounds, { padding: 36, maxZoom: 18, duration: 400 });
    else if (selected) map.easeTo({ center: [selected.lng, selected.lat], zoom: Math.max(map.getZoom(), 17), duration: 400 });
    else if (latest.current.pins.length === 1) map.easeTo({ center: [latest.current.pins[0].lng, latest.current.pins[0].lat], zoom: Math.max(map.getZoom(), 17), duration: 400 });
    else if (latest.current.pins.length > 1) {
      const lngs = latest.current.pins.map((pin) => pin.lng);
      const lats = latest.current.pins.map((pin) => pin.lat);
      map.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], { padding: 48, maxZoom: 17, duration: 400 });
    } else map.fitBounds(FARM_BOUNDS, { padding: 8, duration: 400 });
  }, [loaded, pinKey, lit, focus, page, shapes, movable]);

  const switchLook = () => {
    const next = look === 'simple' ? 'aerial' : 'simple';
    setLook(next);
    try { localStorage.setItem(LOOK_KEY, next); } catch { /* It just starts simple next time. */ }
  };
  // Outside full screen the page itself shows the job of a pin, under the map.
  const pin = tapped && 'pin' in tapped && large ? pins.find((item) => item.id === tapped.pin) : undefined;
  const jobs = pin ? pin.jobs ?? [{ id: pin.id, title: pin.label, rows: pin.rows ?? [] }] : [];
  // Where jobs share a spot the marker counts them, so then its number says nothing about one job.
  const number = pin && !pin.jobs ? pin.number : undefined;
  const cards: CardInfo[] = pin ? jobs.map(({ title, rows }) => ({ title, number, kind: 'Job', rows, place: '' }))
    : tapped && 'shapes' in tapped && tappedShape ? tapped.shapes.map(({ key, index }) => cardOf(key, shapes[key]?.[index]?.properties ?? {})) : [];
  const leaveFullScreen = () => frameBox.current?.querySelector<HTMLButtonElement>('.maplibregl-ctrl-shrink')?.click();
  const [printing, setPrinting] = useState(false);
  const print = async () => {
    const [lib, map] = [libRef.current, mapRef.current];
    if (!lib || !map) return;
    setPrinting(true);
    try {
      const picture = await takeMapPicture(lib as never, map);
      // The paper lies behind a map that fills the screen.
      leaveFullScreen();
      onPrint?.(picture);
    } catch {
      toast({ title: 'The map could not be printed. Try again.', variant: 'destructive' });
    } finally {
      setPrinting(false);
    }
  };
  const openPin = () => {
    // The job opens over the page, which full screen hides.
    leaveFullScreen();
    const opened = jobs[tapped?.at ?? 0];
    if (opened) onOpen?.(opened.id);
  };
  const photoOn = look === 'aerial';
  const note = mapNote(shapesQuery, available.has(ALWAYS_ON));
  const mapButton = 'min-h-9 rounded-lg px-3 text-xs font-semibold shadow';

  useEffect(() => {
    const map = mapRef.current;
    if (!loaded || !map) return;
    map.getCanvas().style.cursor = tapping ? 'crosshair' : '';
    if (tapping || movable) setTapped(null);
    // While tapping spots on a phone one finger moves the map. With a mouse the wheel still scrolls the form.
    if (page || (tapping && window.matchMedia?.('(pointer: coarse)').matches)) map.cooperativeGestures.disable();
    else map.cooperativeGestures.enable();
  }, [loaded, tapping, movable, page]);

  const size = fill ? '100%' : height;
  const fieldCard = fullScreen ? field?.card : undefined;
  const fieldAction = fullScreen && !panelOpen ? field?.action : undefined;
  if (failed) return <MapUnavailable height={size} />;
  return (
    <div ref={frameBox} className={frame} style={{ height: size }} data-testid="farm-map">
      <div ref={box} role="application" aria-label={ariaLabel} style={{ width: '100%', height: '100%' }} />
      <div className="pointer-events-none absolute left-2 right-14 top-2 flex flex-wrap gap-2 *:pointer-events-auto">
        <button type="button" aria-expanded={panelOpen} onClick={() => setPanelOpen(!panelOpen)} className={`${mapButton} bg-[hsl(var(--card))]`}>Layers</button>
        <button type="button" aria-pressed={photoOn} onClick={switchLook} className={`${mapButton} ${photoOn ? 'bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]' : 'bg-[hsl(var(--card))]'}`}>2024 photo</button>
        {toggle && <button type="button" aria-pressed={toggle.on} onClick={toggle.onClick} className={`${mapButton} ${toggle.on ? 'bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]' : 'bg-[hsl(var(--card))]'}`}>{toggle.label}</button>}
        {onPrint && loaded && <button type="button" disabled={printing} onClick={() => void print()} className={`${mapButton} bg-[hsl(var(--card))]`}>{printing ? 'Drawing…' : 'Print'}</button>}
        {onStartMove && loaded && <button type="button" onClick={() => { setPanelOpen(false); onStartMove(); }} className={`${mapButton} bg-[hsl(var(--card))]`}>Move pins</button>}
      </div>
      {note && !panelOpen && <p role="status" data-testid="map-note" className="pointer-events-none absolute left-2 right-14 top-14 rounded-lg bg-[hsl(var(--card))] p-2 text-xs shadow">{note}</p>}
      {panelOpen && (
        <div className="absolute bottom-2 left-2 top-14 flex items-start">
          <MapLayersPanel available={available} choice={choice} planting={planting} atlasLink={atlasLink} onTick={(key) => choose(tickLayer(choice, key))} onSwitchGroup={(group) => choose(switchGroup(choice, group, available))} onView={(name) => choose(quickView(name, available))} />
        </div>
      )}
      {fieldAction && <button type="button" onClick={fieldAction.onClick} className={`${mapButton} absolute left-2 top-14 min-h-11 bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]`}>{fieldAction.label}</button>}
      {!panelOpen && !cards.length && !fieldCard && overlay}
      {fieldCard && !panelOpen && (
        <section aria-label={fieldCard.title} data-testid="field-card" className="absolute bottom-9 left-2 right-2 max-h-[55%] overflow-y-auto overscroll-contain rounded-lg bg-[hsl(var(--card))] p-3 shadow-lg sm:left-auto sm:right-14 sm:max-h-[75%] sm:w-96">
          <h3 className="mb-1 text-base font-semibold">{fieldCard.title}</h3>
          {fieldCard.content}
        </section>
      )}
      <MapCard
        cards={cards} at={tapped?.at ?? 0} workLinks={workLinks}
        onPick={(at) => setTapped(tapped && { ...tapped, at })}
        onClose={() => { setTapped(null); if (pin) onSelect?.(null); }}
        onOpen={pin && onOpen ? openPin : undefined}
        onMove={pin && !pin.fixed && onStartMove ? () => onStartMove(pin.id) : undefined}
      />
    </div>
  );
}

function MapUnavailable({ height }: { height: number | string }) {
  return (
    <div className={`${frame} flex items-center justify-center p-4 text-center text-xs text-[hsl(var(--muted-foreground))]`} style={{ height }} data-testid="farm-map-unavailable">
      The map cannot open on this device. Pins and coordinates still save with each task.
    </div>
  );
}

/** The farm map: the farm's shapes, drawn simply or on the 2024 photo, with numbered task pins. */
export function FarmMap(props: FarmMapProps) {
  const [supported] = useState(webglAvailable);
  if (!supported) return <MapUnavailable height={props.fill ? '100%' : props.height ?? 280} />;
  return <LiveFarmMap {...props} />;
}
