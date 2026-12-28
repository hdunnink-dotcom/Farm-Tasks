import type { Map as MapLibreMap } from 'maplibre-gl';

/** The map drawn once more at the size of an A4 page, so it is as sharp and as easy to read from any screen. */
export type MapPicture = {
  image: string;
  width: number; height: number;
  /** Where a spot is on the picture, from 0 to 1, or nothing when it lies outside. */
  at: (spot: { latitude: number; longitude: number }) => { x: number; y: number } | null;
};

/** The room on the page inside its edges, under the title, at 96 dots an inch. */
export const PAPER = { landscape: { width: 1040, height: 610 }, portrait: { width: 712, height: 930 } };
const SHARP = 2.5;
const SLOWEST_MS = 15_000;

type Lib = { Map: new (options: Record<string, unknown>) => MapLibreMap };

/** Draws what the map shows now, with its layers, on a page as wide or as high as the view. */
export async function takeMapPicture(lib: Lib, map: MapLibreMap): Promise<MapPicture> {
  const { clientWidth, clientHeight } = map.getContainer();
  const { width, height } = PAPER[clientWidth >= clientHeight ? 'landscape' : 'portrait'];
  const box = document.createElement('div');
  Object.assign(box.style, { position: 'fixed', left: '-10000px', top: '0', width: `${width}px`, height: `${height}px` } satisfies Partial<CSSStyleDeclaration>);
  document.body.appendChild(box);
  let paper: MapLibreMap | undefined;
  try {
    paper = new lib.Map({
      container: box, style: map.getStyle(), bounds: map.getBounds(), fitBoundsOptions: { padding: 0 }, maxZoom: 20,
      interactive: false, attributionControl: false, fadeDuration: 0, pixelRatio: SHARP, canvasContextAttributes: { preserveDrawingBuffer: true },
    });
    const drawn = paper;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('The map took too long to draw.')), SLOWEST_MS);
      drawn.once('idle', () => { clearTimeout(timer); resolve(); });
    });
    const image = drawn.getCanvas().toDataURL('image/jpeg', 0.9);
    const bounds = drawn.getBounds();
    const [west, south, east, north] = [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()];
    return { image, width, height, at: pictureSpots([west, south, east, north]) };
  } finally {
    paper?.remove();
    box.remove();
  }
}

/** The farm is small enough to count a degree as the same length all over the page. */
export function pictureSpots([west, south, east, north]: [number, number, number, number]): MapPicture['at'] {
  return ({ latitude, longitude }) => {
    const x = (longitude - west) / (east - west);
    const y = (north - latitude) / (north - south);
    return x >= 0 && x <= 1 && y >= 0 && y <= 1 ? { x, y } : null;
  };
}
