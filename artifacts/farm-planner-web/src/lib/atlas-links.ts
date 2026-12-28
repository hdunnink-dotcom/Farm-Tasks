import type { AtlasSources } from '@workspace/planner-rules/atlas';

type AtlasShape = AtlasSources[string][number];

/** The button in Atlas opens the app with this in the address: a short lived link to the shapes of each layer, packed small. */
const HASH = '#atlas=';
const KEY = 'atlas-links';

/** Runs before the app starts, so the links are not in the address when it asks someone to sign in. */
export function keepAtlasLinks(): void {
  if (!window.location.hash.startsWith(HASH)) return;
  try {
    sessionStorage.setItem(KEY, window.location.hash.slice(HASH.length));
  } catch {
    // Storage blocked: pressing the button again shows the same.
  }
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
}

export function forgetAtlasLinks(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing was kept.
  }
}

async function unpack(packed: string): Promise<string> {
  const bytes = Uint8Array.from(atob(packed.replace(/-/g, '+').replace(/_/g, '/')), (character) => character.charCodeAt(0));
  const inflate = new DecompressionStream('deflate-raw');
  const writer = inflate.writable.getWriter();
  const [text] = await Promise.all([new Response(inflate.readable).text(), writer.write(bytes).then(() => writer.close())]);
  return text;
}

/** Atlas keeps its files on Amazon. Nothing else is opened. */
function isAtlasFile(address: unknown): address is string {
  try {
    const { protocol, hostname } = new URL(String(address));
    return protocol === 'https:' && hostname.endsWith('.amazonaws.com');
  } catch {
    return false;
  }
}

/** The link of each layer, when the button in Atlas opened the app. */
export async function atlasLinks(): Promise<Record<string, string> | null> {
  try {
    const packed = sessionStorage.getItem(KEY);
    if (!packed) return null;
    const links = JSON.parse(await unpack(packed)) as Record<string, unknown>;
    const entries = Object.entries(links ?? {});
    return entries.length && entries.every(([, address]) => isAtlasFile(address)) ? links as Record<string, string> : null;
  } catch {
    return null;
  }
}

/** Atlas writes the details of some layers one level deeper, next to its own numbers. */
function plainShape(shape: AtlasShape): AtlasShape {
  const deeper = shape.properties?.properties;
  return deeper && typeof deeper === 'object' ? { ...shape, properties: deeper as Record<string, unknown> } : shape;
}

/** All layers or none: one that is missing would otherwise take its shapes off the map. */
export async function readAtlasLayers(links: Record<string, string>): Promise<AtlasSources> {
  return Object.fromEntries(await Promise.all(Object.entries(links).map(async ([name, address]) => {
    const file = await fetch(address).then((answer) => (answer.ok ? answer.json() : null)).catch(() => null) as { features?: unknown } | null;
    if (!Array.isArray(file?.features)) throw new Error(`Could not read ${name} from Atlas. Press the button in Atlas again.`);
    return [name, (file.features as AtlasShape[]).map(plainShape)] as const;
  }))) as AtlasSources;
}
