import { deflateRawSync } from 'node:zlib';
import { beforeEach, expect, it, vi } from 'vitest';
import { atlasLinks, forgetAtlasLinks, keepAtlasLinks, readAtlasLayers } from './atlas-links';

const pack = (value: unknown) => deflateRawSync(JSON.stringify(value)).toString('base64url');
const LINK = 'https://made-up-bucket.s3.amazonaws.com/orchards.geojson?X-Amz-Signature=abc';
const arrive = (hash: string) => { window.history.replaceState(null, '', `/map/update${hash}`); keepAtlasLinks(); };
const answers = (byAddress: Record<string, unknown>) => vi.fn(async (address: string) => ({ ok: address in byAddress, json: async () => byAddress[address] }));

beforeEach(() => { sessionStorage.clear(); vi.unstubAllGlobals(); });

it('keeps the links from Atlas and takes them out of the address', async () => {
  arrive(`#atlas=${pack({ Orchards: LINK })}`);
  expect(window.location.href).toMatch(/\/map\/update$/);
  expect(await atlasLinks()).toEqual({ Orchards: LINK });
  forgetAtlasLinks();
  expect(await atlasLinks()).toBeNull();
});

it('leaves other addresses alone', async () => {
  arrive('#top');
  expect(window.location.hash).toBe('#top');
  expect(await atlasLinks()).toBeNull();
});

it('takes nothing from a broken link, or from a place that is not where Atlas keeps its files', async () => {
  arrive('#atlas=broken');
  expect(await atlasLinks()).toBeNull();
  for (const address of ['https://example.com/a.geojson', 'http://made-up-bucket.s3.amazonaws.com/a', 'https://amazonaws.com.example.com/a', 'not a link']) {
    arrive(`#atlas=${pack({ Orchards: address })}`);
    expect(await atlasLinks()).toBeNull();
  }
});

it('reads the shapes of every layer', async () => {
  const shapes = [{ type: 'Feature', geometry: { type: 'Point', coordinates: [1, 2] }, properties: { name: 'Block A' } }];
  vi.stubGlobal('fetch', answers({ [LINK]: { type: 'FeatureCollection', features: shapes } }));
  expect(await readAtlasLayers({ Orchards: LINK })).toEqual({ Orchards: shapes });
});

it('unpacks the details Atlas puts one level deeper in some layers', async () => {
  const geometry = { type: 'Point', coordinates: [1, 2] };
  const deep = { type: 'Feature', geometry, properties: { id: 7, __centroid_x: 1, __centroid_y: 2, properties: { name: 'Block A', Trees: 12 } } };
  const flat = { type: 'Feature', geometry, properties: { id: 8, name: 'Block B' } };
  vi.stubGlobal('fetch', answers({ [LINK]: { features: [deep, flat, { type: 'Feature', geometry, properties: null }] } }));
  const { Orchards } = await readAtlasLayers({ Orchards: LINK });
  expect(Orchards!.map(({ properties }) => properties)).toEqual([{ name: 'Block A', Trees: 12 }, { id: 8, name: 'Block B' }, null]);
  expect(Orchards![0]!.geometry).toEqual(geometry);
});

it('stops when a layer does not come, so nothing disappears from the map', async () => {
  vi.stubGlobal('fetch', answers({ [LINK]: { features: [] }, [`${LINK}2`]: 'something else' }));
  await expect(readAtlasLayers({ Orchards: LINK, Gates: `${LINK}1` })).rejects.toThrow('Could not read Gates from Atlas. Press the button in Atlas again.');
  await expect(readAtlasLayers({ Orchards: LINK, Gates: `${LINK}2` })).rejects.toThrow('Could not read Gates');
});
