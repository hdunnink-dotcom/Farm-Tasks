import { useEffect, useMemo, useRef, useState } from 'react';
import type { GeoJSONSource, GeoJSONSourceSpecification, Map as MapLibreMap, Marker, Popup } from 'maplibre-gl';
import { aucklandDate, MAP_LAYERS, type MapFeature, type MapFeatureInfo, type MapLayerKey } from '@workspace/planner-rules';
import { MapLayersPanel } from '@/components/map-layers-panel';
import { useMapLayers, usePlaceShapes } from '@/hooks/use-map-layers';
import { ALWAYS_ON, areaShade, BOUNDARY_COLOR, FARM_BOUNDS, farmMapStyle, labelLayer, layerSource, plantingFilter, shapeLayers, type MapLook } from '@/lib/farm-map-style';
import { fadeAround, jobFocus, type JobFocus, type MapJob } from '@/lib/job-map';
import { joinChoice, keepChoice, keptChoice, NOTHING_CHOSEN, openingChoice, shownLayers, switchGroup, tickLayer, type LayerChoice } from '@/lib/map-layer-choice';
import type { MapPin } from '@/lib/map-pins';
import { placeAt } from '@/lib/where-rules';

export type FarmMapProps = {
  pins: MapPin[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  /** When set, tapping the map calls this with the tapped point and the farm area there. */
  onPick?: (latitude: number, longitude: number, placeId: string | null) => void;
  /** Farm areas picked so far, coloured in. Pass it with onPick. */
  pickedIds?: string[];
  height?: number;
  ariaLabel?: string;
  /** The job the map is about: it opens with that job's layers and area. */
  job?: MapJob;
};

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

/** "Area 14, 2025, Planted, 0.07 ha" */
export function shapeText(layer: string, info: MapFeatureInfo): string {
  const label = MAP_LAYERS.find((item) => item.key === layer)?.label ?? '';
  return [info.name || label, info.year, info.status, info.ha ? `${info.ha} ha` : ''].filter(Boolean).join(', ');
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

const frame = 'relative w-full overflow-hidden rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--muted))]';

function pinElement(pin: MapPin, selected: boolean, onClick: () => void): HTMLElement {
  const holder = document.createElement('div');
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = String(pin.number);
  button.setAttribute('aria-label', `Task ${pin.number}: ${pin.label}`);
  const size = selected ? 36 : 28;
  Object.assign(button.style, {
    width: `${size}px`,
    height: `${size}px`,
    borderRadius: '50%',
    border: '2px solid #ffffff',
    background: pin.done ? '#6b7f73' : '#2f6b4f',
    color: '#ffffff',
    font: '700 13px/1 system-ui, sans-serif',
    boxShadow: selected ? '0 0 0 4px rgba(47,107,79,.35), 0 2px 6px rgba(0,0,0,.5)' : '0 1px 4px rgba(0,0,0,.55)',
    cursor: 'pointer',
    padding: '0',
  } satisfies Partial<CSSStyleDeclaration>);
  button.addEventListener('click', (event) => { event.stopPropagation(); onClick(); });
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

/** After a tap the map stays where it is; a place picked from the list is brought into view. */
const TAP_SETTLES_MS = 600;

function LiveFarmMap({ pins, selectedId, onSelect, onPick, pickedIds, height = 280, ariaLabel = 'Farm map', job }: FarmMapProps) {
  const picking = Boolean(onPick);
  const { focus, layers, atlasLink } = useJobFocus(picking ? { task: '', placeIds: pickedIds ?? [] } : job);
  const areas = usePlaceShapes(picking).data;
  const tappedAt = useRef(0);
  const [look, setLook] = useState<MapLook>(keptLook);
  const [panelOpen, setPanelOpen] = useState(false);
  const [kept] = useState(keptChoice);
  /** Changes made on this map; these win over the job's own layers. */
  const [byHand, setByHand] = useState<LayerChoice>(NOTHING_CHOSEN);
  const jobLayers = focus?.view.layers.join() ?? '';
  const choice = useMemo(() => joinChoice(openingChoice(kept, jobLayers.split(',').filter(Boolean) as MapLayerKey[]), byHand), [kept, byHand, jobLayers]);
  const shown = useMemo(() => shownLayers(choice), [choice]);
  const choose = (change: LayerChoice) => {
    setByHand(joinChoice(byHand, change));
    keepChoice(change);
  };
  const available = useMemo(() => new Set(Object.keys(layers).filter((key) => layers[key]?.length)), [layers]);
  const shapesQuery = useMapLayers();
  const box = useRef<HTMLDivElement>(null);
  const frameBox = useRef<HTMLDivElement>(null);
  const popup = useRef<Popup | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const libRef = useRef<typeof import('maplibre-gl') | null>(null);
  const markers = useRef<Marker[]>([]);
  const latest = useRef({ pins, onSelect, onPick, areas });
  latest.current = { pins, onSelect, onPick, areas };
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const pinKey = pins.map((pin) => `${pin.id}:${pin.lat}:${pin.lng}:${pin.number}:${pin.done}`).join('|');

  useEffect(() => {
    if (!box.current) return;
    let cancelled = false;
    let map: MapLibreMap | null = null;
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
          // While picking on a phone one finger moves the map. With a mouse the wheel still scrolls the form.
          cooperativeGestures: !(latest.current.onPick && window.matchMedia?.('(pointer: coarse)').matches),
          attributionControl: { compact: true },
        });
        map.addControl(new maplibre.NavigationControl({ showCompass: false }), 'top-right');
        map.addControl(new maplibre.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: false }), 'top-right');
        map.addControl(new maplibre.FullscreenControl({ container: frameBox.current ?? undefined }), 'top-right');
        const live = map;
        live.on('click', (event) => {
          popup.current?.remove();
          if (latest.current.onPick) {
            const { lat, lng } = event.lngLat;
            tappedAt.current = Date.now();
            latest.current.onPick(lat, lng, placeAt(latest.current.areas ?? [], lat, lng)?.id ?? null);
            return;
          }
          const near = 6;
          const hit = live.queryRenderedFeatures([[event.point.x - near, event.point.y - near], [event.point.x + near, event.point.y + near]])
            .find((feature) => String(feature.source).startsWith('farm-') && !['farm-boundary', 'farm-focus', 'farm-fade'].includes(String(feature.source)));
          if (hit) popup.current = new maplibre.Popup({ closeButton: false, maxWidth: '220px' }).setLngLat(event.lngLat).setText(shapeText(String(hit.source).slice(5), hit.properties as MapFeatureInfo)).addTo(live);
        });
        live.on('load', () => {
          if (cancelled) return;
          for (const { key } of MAP_LAYERS) live.addSource(layerSource(key), { type: 'geojson', data: collection([]) });
          live.addSource('farm-fade', { type: 'geojson', data: collection([]) });
          live.addSource('farm-focus', { type: 'geojson', data: collection([]) });
          MAP_LAYERS.forEach(({ key }) => shapeLayers(key).forEach((layer) => live.addLayer(layer)));
          live.addLayer({ id: 'farm-fade', type: 'fill', source: 'farm-fade', paint: { 'fill-color': '#eef0e2', 'fill-opacity': 0.55, 'fill-antialias': false } });
          live.addLayer({ id: 'farm-picked', type: 'fill', source: 'farm-focus', paint: { 'fill-color': '#2f6b4f', 'fill-opacity': 0 } });
          live.addLayer({ id: 'farm-focus', type: 'line', source: 'farm-focus', paint: { 'line-color': '#1f3d2d', 'line-width': 2.5, 'line-dasharray': [2, 1.5] } });
          live.moveLayer(`${layerSource(ALWAYS_ON)}:line`);
          MAP_LAYERS.forEach(({ key }) => { const label = labelLayer(key); if (label) live.addLayer(label); });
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
    for (const { key } of MAP_LAYERS) (map.getSource(layerSource(key)) as GeoJSONSource | undefined)?.setData(collection(layers[key] ?? []));
  }, [loaded, layers]);

  useEffect(() => {
    const map = mapRef.current;
    if (!loaded || !map) return;
    for (const { key } of MAP_LAYERS) {
      const visibility = shown.has(key) ? 'visible' : 'none';
      [...shapeLayers(key), labelLayer(key)].forEach((layer) => { if (layer) map.setLayoutProperty(layer.id, 'visibility', visibility); });
      if (map.getLayer(`${layerSource(key)}:fill`)) map.setPaintProperty(`${layerSource(key)}:fill`, 'fill-opacity', areaShade(key, look));
    }
    map.setLayoutProperty('aerial', 'visibility', look === 'aerial' ? 'visible' : 'none');
    map.setPaintProperty(`${layerSource(ALWAYS_ON)}:line`, 'line-color', BOUNDARY_COLOR[look]);
    map.setPaintProperty('farm-fade', 'fill-color', look === 'aerial' ? '#101a14' : '#eef0e2');
  }, [loaded, shown, look]);

  const planting = focus?.view.planting;
  useEffect(() => {
    const map = mapRef.current;
    if (!loaded || !map) return;
    // Switched on by hand, the planting layer shows every year.
    const filter = byHand.layers.planting ? null : plantingFilter(planting);
    for (const part of ['fill', 'line', 'label']) map.setFilter(`${layerSource('planting')}:${part}`, filter);
  }, [loaded, planting, byHand.layers.planting]);

  useEffect(() => {
    const map = mapRef.current;
    if (!loaded || !map) return;
    const shapes: MapFeature[] = focus?.shapes ?? [];
    (map.getSource('farm-focus') as GeoJSONSource).setData(collection(shapes));
    (map.getSource('farm-fade') as GeoJSONSource).setData(collection(picking ? [] : fadeAround(shapes)));
    map.setPaintProperty('farm-picked', 'fill-opacity', picking ? 0.45 : 0);
  }, [loaded, focus, picking]);

  useEffect(() => {
    const map = mapRef.current;
    const lib = libRef.current;
    if (!loaded || !map || !lib) return;
    markers.current.forEach((marker) => marker.remove());
    markers.current = latest.current.pins.map((pin) => new lib.Marker({
      element: pinElement(pin, pin.id === selectedId, () => latest.current.onSelect?.(pin.id)),
    }).setLngLat([pin.lng, pin.lat]).addTo(map));
    if (Date.now() - tappedAt.current < TAP_SETTLES_MS) return;
    const selected = latest.current.pins.find((pin) => pin.id === selectedId);
    if (focus?.shapes.length && focus.bounds) map.fitBounds(focus.bounds, { padding: 36, maxZoom: 18, duration: 400 });
    else if (selected) map.easeTo({ center: [selected.lng, selected.lat], zoom: Math.max(map.getZoom(), 17), duration: 400 });
    else if (latest.current.pins.length === 1) map.easeTo({ center: [latest.current.pins[0].lng, latest.current.pins[0].lat], zoom: Math.max(map.getZoom(), 17), duration: 400 });
    else if (latest.current.pins.length > 1) {
      const lngs = latest.current.pins.map((pin) => pin.lng);
      const lats = latest.current.pins.map((pin) => pin.lat);
      map.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], { padding: 48, maxZoom: 17, duration: 400 });
    } else map.fitBounds(FARM_BOUNDS, { padding: 8, duration: 400 });
  }, [loaded, pinKey, selectedId, focus]);

  const switchLook = () => {
    const next = look === 'simple' ? 'aerial' : 'simple';
    setLook(next);
    try { localStorage.setItem(LOOK_KEY, next); } catch { /* It just starts simple next time. */ }
  };
  const photoOn = look === 'aerial';
  const note = mapNote(shapesQuery, available.has(ALWAYS_ON));
  const mapButton = 'min-h-9 rounded-lg px-3 text-xs font-semibold shadow';

  useEffect(() => {
    const map = mapRef.current;
    if (loaded && map) map.getCanvas().style.cursor = onPick ? 'crosshair' : '';
  }, [loaded, onPick]);

  if (failed) return <MapUnavailable height={height} />;
  return (
    <div ref={frameBox} className={frame} style={{ height }} data-testid="farm-map">
      <div ref={box} role="application" aria-label={ariaLabel} style={{ width: '100%', height: '100%' }} />
      <div className="absolute left-2 top-2 flex gap-2">
        <button type="button" aria-expanded={panelOpen} onClick={() => setPanelOpen(!panelOpen)} className={`${mapButton} bg-[hsl(var(--card))]`}>Layers</button>
        <button type="button" aria-pressed={photoOn} onClick={switchLook} className={`${mapButton} ${photoOn ? 'bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]' : 'bg-[hsl(var(--card))]'}`}>2024 photo</button>
      </div>
      {note && !panelOpen && <p role="status" data-testid="map-note" className="pointer-events-none absolute left-2 right-14 top-14 rounded-lg bg-[hsl(var(--card))] p-2 text-xs shadow">{note}</p>}
      {panelOpen && (
        <div className="absolute bottom-2 left-2 top-14 flex items-start">
          <MapLayersPanel available={available} choice={choice} atlasLink={atlasLink} onTick={(key) => choose(tickLayer(choice, key))} onSwitchGroup={(group) => choose(switchGroup(choice, group, available))} />
        </div>
      )}
    </div>
  );
}

function MapUnavailable({ height }: { height: number }) {
  return (
    <div className={`${frame} flex items-center justify-center p-4 text-center text-xs text-[hsl(var(--muted-foreground))]`} style={{ height }} data-testid="farm-map-unavailable">
      The map cannot open on this device. Pins and coordinates still save with each task.
    </div>
  );
}

/** A job's own map on its card. Nothing when the job has no spot, or the phone can't draw maps. */
export function JobMap({ job }: { job: MapJob & { id: string; done?: boolean } }) {
  const [supported] = useState(webglAvailable);
  return supported ? <LiveJobMap job={job} /> : null;
}

function LiveJobMap({ job }: { job: MapJob & { id: string; done?: boolean } }) {
  const { focus } = useJobFocus(job);
  if (!focus?.bounds) return null;
  const pinned = typeof job.latitude === 'number' && typeof job.longitude === 'number';
  return <LiveFarmMap job={job} height={240} ariaLabel="Map of this job" pins={pinned ? [{ id: job.id, lat: job.latitude as number, lng: job.longitude as number, label: job.task, number: 1, done: Boolean(job.done) }] : []} />;
}

/** The farm map: the farm's shapes, drawn simply or on the 2024 photo, with numbered task pins. */
export function FarmMap(props: FarmMapProps) {
  const [supported] = useState(webglAvailable);
  if (!supported) return <MapUnavailable height={props.height ?? 280} />;
  return <LiveFarmMap {...props} />;
}
