import { useEffect, useState, type ChangeEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getGetMapLayersQueryKey, getMapLayers, importPlaces, loadMapLayers, type MapLayersInput, type MapLayersResult, type PlaceImport, type PlaceImportResult,
} from '@workspace/api-client-react';
import { serverMessage } from '@/hooks/use-plan-actions';

type MapFile = { layers: NonNullable<MapLayersInput['layers']>; places: PlaceImport['places'] };
type Preview = { file: MapFile; layers: MapLayersResult['layers']; places: PlaceImportResult | null };

export function readMapFile(text: string): MapFile | null {
  try {
    const file = JSON.parse(text) as Partial<MapFile> | null;
    if (!file || typeof file.layers !== 'object' || !file.layers || Array.isArray(file.layers)) return null;
    return { layers: file.layers, places: Array.isArray(file.places) ? file.places : [] };
  } catch {
    return null;
  }
}

const button = 'min-h-11 rounded-xl px-4 text-sm font-semibold disabled:opacity-50';
const muted = 'text-sm text-[hsl(var(--muted-foreground))]';

/** Harnold only: loads the shapes and places Claude took out of Atlas, after showing what changes. */
export function MapShapesPanel() {
  const queryClient = useQueryClient();
  const map = useQuery({ queryKey: getGetMapLayersQueryKey(), queryFn: () => getMapLayers() }).data;
  const [preview, setPreview] = useState<Preview | null>(null);
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => { if (map) setLink(map.atlasLink); }, [map?.atlasLink]);

  const work = async (action: () => Promise<void>, fallback: string) => {
    setBusy(true);
    setMessage('');
    try {
      await action();
    } catch (cause) {
      setMessage(serverMessage(cause, fallback));
    } finally {
      setBusy(false);
    }
  };
  const refresh = () => queryClient.invalidateQueries({ predicate: ({ queryKey }) => ['/api/map/layers', '/api/places', 'place-shapes'].includes(String(queryKey[0])) });

  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0];
    event.target.value = '';
    if (!picked) return;
    setPreview(null);
    void work(async () => {
      const file = readMapFile(await picked.text());
      if (!file) { setMessage("That isn't a map file from Atlas."); return; }
      const { layers } = await loadMapLayers({ layers: file.layers });
      const places = file.places.length ? await importPlaces({ places: file.places }) : null;
      setPreview({ file, layers, places });
    }, 'Could not read the map file.');
  };

  const save = () => work(async () => {
    if (!preview) return;
    await loadMapLayers({ layers: preview.file.layers }, { dryRun: 'false' });
    if (preview.file.places.length) await importPlaces({ places: preview.file.places }, { dryRun: 'false' });
    setPreview(null);
    setMessage('Saved. The map and the places list are up to date.');
    await refresh();
  }, 'Could not save the map. Try again.');

  const saveLink = () => work(async () => {
    await loadMapLayers({ atlasLink: link.trim() }, { dryRun: 'false' });
    setMessage('Link saved.');
    await refresh();
  }, 'Could not save the link.');

  const changed = preview?.layers.filter((layer) => layer.changed) ?? [];
  const skipped = preview?.layers.reduce((sum, layer) => sum + layer.skipped, 0) ?? 0;
  const places = preview?.places;
  const placeLines: Array<[string, string[]]> = places ? [['New places', places.added], ['New names', places.renamed], ['Moved or changed', places.updated], ['Back again', places.restored], ['Hidden, not in Atlas any more', places.hidden]] : [];

  return (
    <section className="mb-6 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-5 md:p-7" data-testid="panel-map-shapes">
      <h2 className="font-serif text-3xl text-[hsl(var(--foreground))]">Farm map</h2>
      <p className={`mt-2 ${muted}`}>After you change shapes in Atlas, ask Claude for a new map file and load it here. You see what changes before it is saved. Only signed-in farm members can see the shapes.</p>
      <p className={`mt-2 ${muted}`}>{map?.updatedAt ? `Last loaded ${new Date(map.updatedAt).toLocaleDateString('en-NZ', { day: 'numeric', month: 'long', year: 'numeric' })}.` : 'Nothing loaded yet.'}</p>
      <label className={`${button} mt-4 inline-flex cursor-pointer items-center border border-[hsl(var(--border))] ${busy ? 'opacity-50' : ''}`}>
        Choose the map file
        <input type="file" accept=".json,application/json" disabled={busy} onChange={choose} className="sr-only" />
      </label>
      {preview && (
        <div data-testid="map-preview" className="mt-4 space-y-3 text-sm">
          <ul className="space-y-1">
            {changed.map((layer) => <li key={layer.key}><span className="font-semibold">{layer.label}</span>: {layer.before === layer.after ? `${layer.after} shapes, some changed` : `${layer.before} shapes now, ${layer.after} after`}</li>)}
          </ul>
          {!changed.length && <p>The shapes on the map stay the same.</p>}
          {skipped > 0 && <p>{skipped} shapes can't be drawn and are left out.</p>}
          {placeLines.filter(([, names]) => names.length).map(([label, names]) => <p key={label}><span className="font-semibold">{label} ({names.length})</span>: {names.slice(0, 12).join(', ')}{names.length > 12 ? ' and more' : ''}</p>)}
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => void save()} className={`${button} bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]`}>{busy ? 'Saving…' : 'Save to the map'}</button>
            <button type="button" disabled={busy} onClick={() => setPreview(null)} className={`${button} border border-[hsl(var(--border))]`}>Cancel</button>
          </div>
        </div>
      )}
      <div className="mt-5 flex flex-wrap items-end gap-3">
        <label className="min-w-60 flex-1 text-xs font-semibold">Link to the map in Atlas
          <input value={link} onChange={(event) => setLink(event.target.value)} placeholder="https://" className="field-input mt-1 text-sm" />
        </label>
        <button type="button" disabled={busy || link.trim() === (map?.atlasLink ?? '')} onClick={() => void saveLink()} className={`${button} border border-[hsl(var(--border))]`}>Save link</button>
      </div>
      {message && <p role="status" className="mt-3 text-sm">{message}</p>}
    </section>
  );
}
