import { useState } from 'react';
import type { FarmTask } from '@workspace/api-client-react';
import { FarmMap, useJobFocus, webglAvailable } from '@/components/farm-map';
import { addMarker, markersOf, moveMarker, removeMarker, withMarkers, type TaskMarker } from '@/lib/job-markers';
import type { MapJob } from '@/lib/job-map';
import { pinRows } from '@/lib/map-pins';

type JobMapProps = {
  job: MapJob & Partial<FarmTask> & { id: string };
  /** Saves moved, added and removed markers. Without it the map is only to look at. */
  onSave?: (spots: ReturnType<typeof withMarkers>) => unknown;
};

/** A job's own map on its card. Nothing when the phone can't draw maps, or the job has no spot and you can't give it one. */
export function JobMap(props: JobMapProps) {
  const [supported] = useState(webglAvailable);
  return supported ? <LiveJobMap {...props} /> : null;
}

const button = 'min-h-11 rounded-lg px-3 text-xs font-semibold shadow';
const plain = `${button} border border-[hsl(var(--border))] bg-[hsl(var(--card))]`;
const strong = `${button} bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]`;

function LiveJobMap({ job, onSave }: JobMapProps) {
  const { focus } = useJobFocus(job);
  /** The markers while they are being changed, and until they are saved. */
  const [draft, setDraft] = useState<TaskMarker[] | null>(null);
  const [editing, setEditing] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const markers = draft ?? markersOf(job);

  const start = () => { setDraft(markersOf(job)); setChosen(null); setEditing(true); };
  const save = async () => {
    setEditing(false);
    setChosen(null);
    try { await onSave?.(withMarkers(markers, new Date().toISOString())); } finally { setDraft(null); }
  };

  if (!focus?.bounds && !draft) {
    return onSave ? <button type="button" onClick={start} className={`${plain} shadow-none`}>Put a marker on the map</button> : null;
  }
  const at = markers.findIndex(({ id }) => id === chosen);
  const overlay = editing ? (
    <div className="absolute inset-x-2 bottom-2 space-y-2 rounded-lg bg-[hsl(var(--card))] p-2 shadow-lg sm:right-auto">
      <p className="text-xs">Drag a marker to move it. Tap the map to add one.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => void save()} className={strong}>Save markers</button>
        <button type="button" onClick={() => { setEditing(false); setChosen(null); setDraft(null); }} className={plain}>Cancel</button>
        {at >= 0 && <button type="button" onClick={() => { setDraft(removeMarker(markers, chosen!)); setChosen(null); }} className={`${plain} text-[hsl(var(--destructive))]`}>Remove marker {at + 1}</button>}
      </div>
    </div>
  ) : onSave && !draft ? <button type="button" onClick={start} className={`${plain} absolute bottom-2 left-2`}>Move or add markers</button> : undefined;

  return (
    <FarmMap
      job={job} height={editing ? 400 : 240} ariaLabel="Map of this job" selectedId={editing ? chosen : undefined} still={editing} overlay={overlay}
      pins={markers.map(({ id, latitude, longitude }, i) => ({ id, lat: latitude, lng: longitude, label: job.task, number: i + 1, done: Boolean(job.done), rows: pinRows(job) }))}
      {...(editing && {
        onSelect: setChosen,
        onAdd: (latitude: number, longitude: number) => { setDraft(addMarker(markers, latitude, longitude)); setChosen(null); },
        onMovePin: (id: string, latitude: number, longitude: number) => { setDraft(moveMarker(markers, id, latitude, longitude)); setChosen(id); },
      })}
    />
  );
}
