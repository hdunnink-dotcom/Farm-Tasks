import { useEffect, useRef, useState } from 'react';
import type { Map as MapLibreMap, Marker } from 'maplibre-gl';
import { useMapConfig } from '@/hooks/use-map-config';
import { FARM_BOUNDS, farmMapStyle } from '@/lib/farm-map-style';
import type { MapPin } from '@/lib/map-pins';

export type FarmMapProps = {
  pins: MapPin[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  /** When set, tapping the map calls this with the tapped point. */
  onPick?: (latitude: number, longitude: number) => void;
  height?: number;
  ariaLabel?: string;
};

export function webglAvailable(): boolean {
  if (typeof WebGL2RenderingContext === 'undefined' && typeof WebGLRenderingContext === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

const frame = 'w-full overflow-hidden rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--muted))]';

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

function LiveFarmMap({ pins, selectedId, onSelect, onPick, height = 280, ariaLabel = 'Farm map' }: FarmMapProps) {
  const config = useMapConfig();
  const ready = config.isSuccess || config.isError;
  const linzKey = config.data?.linzApiKey ?? null;
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const libRef = useRef<typeof import('maplibre-gl') | null>(null);
  const markers = useRef<Marker[]>([]);
  const latest = useRef({ pins, onSelect, onPick });
  latest.current = { pins, onSelect, onPick };
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const pinKey = pins.map((pin) => `${pin.id}:${pin.lat}:${pin.lng}:${pin.number}:${pin.done}`).join('|');

  useEffect(() => {
    if (!ready || !box.current) return;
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
          style: farmMapStyle(linzKey),
          bounds: FARM_BOUNDS,
          fitBoundsOptions: { padding: 8 },
          maxZoom: 19,
          cooperativeGestures: true,
          attributionControl: { compact: true },
        });
        map.addControl(new maplibre.NavigationControl({ showCompass: false }), 'top-right');
        map.addControl(new maplibre.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: false }), 'top-right');
        map.on('click', (event) => latest.current.onPick?.(event.lngLat.lat, event.lngLat.lng));
        libRef.current = maplibre;
        mapRef.current = map;
        setLoaded(true);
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
  }, [ready, linzKey]);

  useEffect(() => {
    const map = mapRef.current;
    const lib = libRef.current;
    if (!loaded || !map || !lib) return;
    markers.current.forEach((marker) => marker.remove());
    markers.current = latest.current.pins.map((pin) => new lib.Marker({
      element: pinElement(pin, pin.id === selectedId, () => latest.current.onSelect?.(pin.id)),
    }).setLngLat([pin.lng, pin.lat]).addTo(map));
    const selected = latest.current.pins.find((pin) => pin.id === selectedId);
    if (selected) map.easeTo({ center: [selected.lng, selected.lat], zoom: Math.max(map.getZoom(), 17), duration: 400 });
    else if (latest.current.pins.length === 1) map.easeTo({ center: [latest.current.pins[0].lng, latest.current.pins[0].lat], zoom: Math.max(map.getZoom(), 17), duration: 400 });
    else if (latest.current.pins.length > 1) {
      const lngs = latest.current.pins.map((pin) => pin.lng);
      const lats = latest.current.pins.map((pin) => pin.lat);
      map.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], { padding: 48, maxZoom: 17, duration: 400 });
    }
  }, [loaded, pinKey, selectedId]);

  useEffect(() => {
    const map = mapRef.current;
    if (loaded && map) map.getCanvas().style.cursor = onPick ? 'crosshair' : '';
  }, [loaded, onPick]);

  if (failed) return <MapUnavailable height={height} />;
  return (
    <div className={frame} style={{ height }} data-testid="farm-map">
      <div ref={box} role="application" aria-label={ariaLabel} style={{ width: '100%', height: '100%' }} />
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

/** The farm map: LINZ aerial photos (when a key is set) with numbered task pins. */
export function FarmMap(props: FarmMapProps) {
  const [supported] = useState(webglAvailable);
  if (!supported) return <MapUnavailable height={props.height ?? 280} />;
  return <LiveFarmMap {...props} />;
}
