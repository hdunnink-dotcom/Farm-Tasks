import { MAP_LAYERS, type MapLayerKey } from '@workspace/planner-rules';
import { ALWAYS_ON, layerColor } from '@/lib/farm-map-style';

/** Tick boxes for the layers that have shapes, by group. */
export function MapLayersPanel({ available, shown, onToggle, atlasLink }: {
  available: Set<string>;
  shown: Set<string>;
  onToggle: (key: MapLayerKey) => void;
  atlasLink: string;
}) {
  const layers = MAP_LAYERS.filter((layer) => available.has(layer.key));
  const groups = [...new Set(layers.map((layer) => layer.group))];
  return (
    <div data-testid="map-layers-panel" className="max-h-full w-60 overflow-y-auto rounded-lg bg-[hsl(var(--card))] p-3 opacity-[0.98] shadow-lg">
      {!layers.length && <p className="text-xs text-[hsl(var(--muted-foreground))]">No shapes loaded yet.</p>}
      {groups.map((group) => (
        <fieldset key={group} className="mb-2">
          <legend className="text-xs font-semibold">{group}</legend>
          {layers.filter((layer) => layer.group === group).map((layer) => (
            <label key={layer.key} className="flex min-h-9 items-center gap-2 text-sm">
              <input type="checkbox" checked={shown.has(layer.key)} disabled={layer.key === ALWAYS_ON} onChange={() => onToggle(layer.key)} />
              <span aria-hidden="true" className="size-3 shrink-0 rounded-sm" style={{ background: layerColor(layer.key) }} />
              {layer.label}
            </label>
          ))}
        </fieldset>
      ))}
      {atlasLink && <a href={atlasLink} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center text-sm font-semibold text-[hsl(var(--primary))] underline">Open in Atlas</a>}
    </div>
  );
}
