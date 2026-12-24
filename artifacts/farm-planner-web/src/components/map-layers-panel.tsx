import { Switch } from '@/components/ui/switch';
import { ALWAYS_ON, layerColor } from '@/lib/farm-map-style';
import { groupIsOn, layerIsTicked, type LayerChoice } from '@/lib/map-layer-choice';
import { isPlanting, PLANT_COLORS, SHOWN_LAYERS, type plantingLegend, type ShownKey } from '@/lib/shown-layers';

/** Tick boxes for the layers that have shapes, by group, with a switch for each whole group. */
export function MapLayersPanel({ available, choice, onTick, onSwitchGroup, atlasLink, planting }: {
  available: Set<string>;
  choice: LayerChoice;
  onTick: (key: ShownKey) => void;
  onSwitchGroup: (group: string) => void;
  atlasLink: string;
  /** What stands in the ground per year, and the plant types on the map. */
  planting?: ReturnType<typeof plantingLegend>;
}) {
  const layers = SHOWN_LAYERS.filter((layer) => available.has(layer.key));
  const groups = [...new Set(layers.map((layer) => layer.group))];
  return (
    <div data-testid="map-layers-panel" className="max-h-full w-60 overflow-y-auto rounded-lg bg-[hsl(var(--card))] p-3 opacity-[0.98] shadow-lg">
      {!layers.length && <p className="text-xs text-[hsl(var(--muted-foreground))]">No shapes loaded yet.</p>}
      {groups.map((group) => (
        <fieldset key={group} aria-label={group} className="mb-2 border-b border-[hsl(var(--border))] pb-1 last:border-0">
          <label className="flex min-h-11 cursor-pointer items-center justify-between gap-2 text-sm font-semibold">
            {group}
            <Switch aria-label={`Show ${group}`} checked={groupIsOn(choice, group, available)} onCheckedChange={() => onSwitchGroup(group)} />
          </label>
          {layers.filter((layer) => layer.group === group).map((layer) => (
            <label key={layer.key} className={`flex min-h-9 items-center gap-2 text-sm ${choice.groupsOff[group] && layer.key !== ALWAYS_ON ? 'opacity-50' : ''}`}>
              <input type="checkbox" checked={layerIsTicked(choice, layer.key)} disabled={layer.key === ALWAYS_ON} onChange={() => onTick(layer.key)} />
              {!isPlanting(layer.key) && <span aria-hidden="true" className="size-3 shrink-0 rounded-sm" style={{ background: layerColor(layer.key) }} />}
              {layer.label}
              {planting?.notes[layer.key] && <span className="ml-auto text-xs text-[hsl(var(--muted-foreground))]">{planting.notes[layer.key]}</span>}
            </label>
          ))}
          {group === 'Planting' && planting && planting.kinds.length > 0 && (
            <div className="pb-2 text-xs text-[hsl(var(--muted-foreground))]">
              <ul className="mt-1 grid grid-cols-2 gap-1" aria-label="Plant types">
                {planting.kinds.map((kind) => <li key={kind} className="flex items-center gap-1.5"><span aria-hidden="true" className="size-3 shrink-0 rounded-sm" style={{ background: PLANT_COLORS[kind] }} />{kind}</li>)}
              </ul>
              <p className="mt-1.5">Dashed edge: still to plant.</p>
            </div>
          )}
        </fieldset>
      ))}
      {atlasLink && <a href={atlasLink} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center text-sm font-semibold text-[hsl(var(--primary))] underline">Open in Atlas</a>}
    </div>
  );
}
