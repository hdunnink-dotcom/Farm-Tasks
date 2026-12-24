import { MAP_LAYERS, type MapLayerKey } from '@workspace/planner-rules';
import { Switch } from '@/components/ui/switch';
import { ALWAYS_ON, layerColor } from '@/lib/farm-map-style';
import { groupIsOn, layerIsTicked, type LayerChoice } from '@/lib/map-layer-choice';

/** Tick boxes for the layers that have shapes, by group, with a switch for each whole group. */
export function MapLayersPanel({ available, choice, onTick, onSwitchGroup, atlasLink }: {
  available: Set<string>;
  choice: LayerChoice;
  onTick: (key: MapLayerKey) => void;
  onSwitchGroup: (group: string) => void;
  atlasLink: string;
}) {
  const layers = MAP_LAYERS.filter((layer) => available.has(layer.key));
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
