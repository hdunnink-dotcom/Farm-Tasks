import { useEffect, useState, type ChangeEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getGetMapLayersQueryKey, getMapLayers, importPlaces, loadMapLayers, type MapLayersInput, type MapLayersResult, type PlaceImport, type PlaceImportResult,
} from '@workspace/api-client-react';
import { serverMessage } from '@/hooks/use-plan-actions';
import { atlasLinks, forgetAtlasLinks, readAtlasLayers } from '@/lib/atlas-links';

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

/** Harnold only: takes the shapes and places from Atlas, after showing what changes. */
export function MapShapesPanel() {
  const queryClient = useQueryClient();
  const map = useQuery({ queryKey: getGetMapLayersQueryKey(), queryFn: () => getMapLayers() }).data;
  const [preview, setPreview] = useState<Preview | null>(null);
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [reading, setReading] = useState(false);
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

  const look = async (file: MapFile) => {
    const { layers } = await loadMapLayers({ layers: file.layers });
    const places = file.places.length ? await importPlaces({ places: file.places }) : null;
    setPreview({ file, layers, places });
  };

  // The button in Atlas opened the app: get the shapes and show what changes.
  useEffect(() => {
    let left = false;
    void (async () => {
      const links = await atlasLinks();
      if (!links || left) return;
      setBusy(true);
      setReading(true);
      try {
        const [sources, { atlasMap }] = await Promise.all([readAtlasLayers(links), import('@workspace/planner-rules/atlas')]);
        const { layers, places, missing } = atlasMap(sources);
        if (left) return;
        if (missing.length) { setMessage(`Not in what Atlas sent: ${missing.join(', ')}. Nothing was changed.`); return; }
        await look({ layers, places });
      } catch (cause) {
        if (!left) setMessage(cause instanceof Error && /from Atlas/.test(cause.message) ? cause.message : serverMessage(cause, 'Could not read the map from Atlas. Press the button there again.'));
      } finally {
        if (!left) { setBusy(false); setReading(false); }
      }
    })();
    return () => { left = true; };
  }, []);
  const cancel = () => { forgetAtlasLinks(); setPreview(null); };

  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0];
    event.target.value = '';
    if (!picked) return;
    setPreview(null);
    void work(async () => {
      const file = readMapFile(await picked.text());
      if (!file) { setMessage("That isn't a map file from Atlas."); return; }
      await look(file);
    }, 'Could not read the map file.');
  };

  const save = () => work(async () => {
    if (!preview) return;
    await loadMapLayers({ layers: preview.file.layers }, { dryRun: 'false' });
    if (preview.file.places.length) await importPlaces({ places: preview.file.places }, { dryRun: 'false' });
    forgetAtlasLinks();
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
      <p className={`mt-2 ${muted}`}>After you change shapes in Atlas, open &quot;Send to farm app&quot; there and press the button. The app opens and shows what changes before anything is saved. Only signed-in farm members can see the shapes.</p>
      <p className={`mt-2 ${muted}`}>{map?.updatedAt ? `Last loaded ${new Date(map.updatedAt).toLocaleDateString('en-NZ', { day: 'numeric', month: 'long', year: 'numeric' })}.` : 'Nothing loaded yet.'}</p>
      {reading && <p role="status" className="mt-4 text-sm font-semibold">Reading the map from Atlas. This can take half a minute.</p>}
      <label className={`${button} mt-4 inline-flex cursor-pointer items-center border border-[hsl(var(--border))] ${busy ? 'opacity-50' : ''}`}>
        Or choose a map file
        <input type="file" accept=".json,application/json" disabled={busy} onChange={choose} className="sr-only" />
      </label>
      {preview && (
        <div data-testid="map-preview" className="mt-4 space-y-3 text-sm">
          <ul className="space-y-1">
            {changed.map((layer) => <li key={layer.key}><span className="font-semibold">{layer.label}</span>: {layer.before === layer.after ? `${layer.after} shapes, some changed` : `${layer.before} shapes now, ${layer.after} after`}</li>)}
          </ul>
          {!changed.length && <p>{placeLines.some(([, names]) => names.length) ? 'The shapes on the map stay the same.' : 'The map is already up to date.'}</p>}
          {skipped > 0 && <p>{skipped} shapes can't be drawn and are left out.</p>}
          {placeLines.filter(([, names]) => names.length).map(([label, names]) => <p key={label}><span className="font-semibold">{label} ({names.length})</span>: {names.slice(0, 12).join(', ')}{names.length > 12 ? ' and more' : ''}</p>)}
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => void save()} className={`${button} bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]`}>{busy ? 'Saving…' : 'Save to the map'}</button>
            <button type="button" disabled={busy} onClick={cancel} className={`${button} border border-[hsl(var(--border))]`}>Cancel</button>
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
