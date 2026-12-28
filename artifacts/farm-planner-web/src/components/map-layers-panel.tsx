import { useState } from 'react';
import { MAP_GROUPS } from '@workspace/planner-rules';
import { Switch } from '@/components/ui/switch';
import { ALWAYS_ON, layerColor, PRIORITY_COLORS } from '@/lib/farm-map-style';
import { groupIsOn, layerIsTicked, openQuickView, QUICK_VIEWS, type LayerChoice } from '@/lib/map-layer-choice';
import { isPlanting, PLANT_COLORS, SHOWN_LAYERS, type plantingLegend, type ShownKey } from '@/lib/shown-layers';

/** Quick views on top; under them the layers that have shapes, by group: a switch for the whole group, and a tick for each layer when it is opened. */
export function MapLayersPanel({ available, choice, onTick, onSwitchGroup, onView, atlasLink, planting }: {
  available: Set<string>;
  choice: LayerChoice;
  onTick: (key: ShownKey) => void;
  onSwitchGroup: (group: string) => void;
  onView: (name: string) => void;
  atlasLink: string;
  /** What stands in the ground per year, and the plant types on the map. */
  planting?: ReturnType<typeof plantingLegend>;
}) {
  const layers = SHOWN_LAYERS.filter((layer) => available.has(layer.key));
  const inGroup = (group: string) => layers.filter((layer) => layer.group === group).sort((a, b) => Number(b.start) - Number(a.start));
  const groups = MAP_GROUPS.filter((group) => inGroup(group).length);
  const [open, setOpen] = useState<string[]>([]);
  const view = openQuickView(choice, available);
  const muted = 'text-[hsl(var(--muted-foreground))]';
  return (
    <div data-testid="map-layers-panel" className="max-h-full w-72 overflow-y-auto rounded-lg bg-[hsl(var(--card))] p-3 opacity-[0.98] shadow-lg">
      {!layers.length && <p className="text-xs text-[hsl(var(--muted-foreground))]">No shapes loaded yet.</p>}
      {layers.length > 0 && (
        <div role="group" aria-label="Quick views" className="mb-2 flex flex-wrap gap-1.5 border-b border-[hsl(var(--border))] pb-3">
          {QUICK_VIEWS.map((name) => (
            <button key={name} type="button" aria-pressed={name === view} onClick={() => onView(name)} className={`min-h-9 rounded-full border px-3 text-xs font-semibold ${name === view ? 'border-transparent bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]' : 'border-[hsl(var(--border))]'}`}>{name}</button>
          ))}
        </div>
      )}
      {groups.map((group) => (
        <fieldset key={group} aria-label={group} className="mb-2 border-b border-[hsl(var(--border))] pb-1 last:border-0">
          <div className="flex min-h-11 items-center justify-between gap-2">
            <button type="button" aria-expanded={open.includes(group)} onClick={() => setOpen(open.includes(group) ? open.filter((item) => item !== group) : [...open, group])} className="flex min-h-11 flex-1 items-center gap-1.5 text-left text-sm font-semibold">
              <span aria-hidden="true" className={`inline-block transition-transform ${open.includes(group) ? 'rotate-90' : ''}`}>›</span>
              {group}
            </button>
            <Switch aria-label={`Show ${group}`} checked={groupIsOn(choice, group, available)} onCheckedChange={() => onSwitchGroup(group)} />
          </div>
          {open.includes(group) && inGroup(group).map((layer) => (
            <label key={layer.key} className={`flex min-h-9 items-center gap-2 text-sm ${choice.groupsOff[group] && layer.key !== ALWAYS_ON ? 'opacity-50' : ''}`}>
              <input type="checkbox" checked={layerIsTicked(choice, layer.key)} disabled={layer.key === ALWAYS_ON} onChange={() => onTick(layer.key)} />
              {!isPlanting(layer.key) && <span aria-hidden="true" className="size-3 shrink-0 rounded-sm" style={{ background: layerColor(layer.key) }} />}
              {layer.label}
              {planting?.notes[layer.key] && <span className="ml-auto text-xs text-[hsl(var(--muted-foreground))]">{planting.notes[layer.key]}</span>}
            </label>
          ))}
          {open.includes(group) && layers.some((layer) => layer.group === group && layer.key === 'digger') && (
            <div className={`flex items-center gap-2 pb-2 text-xs ${muted}`}>
              Priority
              <ul className="flex gap-1.5" aria-label="Digger job priority">
                {Object.entries(PRIORITY_COLORS).reverse().map(([priority, color]) => <li key={priority} className="flex size-5 items-center justify-center rounded-full font-semibold text-white" style={{ background: color }}>{priority}</li>)}
              </ul>
            </div>
          )}
          {open.includes(group) && group === 'Gullies and planting' && planting && planting.kinds.length > 0 && (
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
