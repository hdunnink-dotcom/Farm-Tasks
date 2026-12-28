import { createPortal } from 'react-dom';
import type { FarmTask } from '@workspace/api-client-react';
import { NoteBlocks } from '@/components/route-print-sheet';
import { printedMap } from '@/lib/map-jobs';
import { pinRows } from '@/lib/map-pins';
import type { MapPicture } from '@/lib/map-picture';
import { parsePrintNotes } from '@/lib/print-notes';
import { hasTaskCoordinates } from '@/lib/task-map-links';

/** Printed in their own way, or no use on paper. */
const APART = ['When', 'Who', 'Steps', 'Notes', 'Photos'];

/** On paper: the map with numbered pins on its own page, then the jobs on it by number. */
export function MapPrintSheet({ title, note = '', jobs, today, picture }: { title: string; note?: string; jobs: FarmTask[]; today: string; picture: MapPicture }) {
  const { spots, jobs: listed } = printedMap(jobs, today, (spot) => picture.at(spot) !== null);
  const unplaced = jobs.filter((job) => !hasTaskCoordinates(job));
  const printed = new Intl.DateTimeFormat('en-NZ', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date());
  return createPortal(
    <article className="print-planner-sheet route-print map-print" aria-hidden="true" data-testid="map-print-sheet">
      <section className={`map-print-page ${picture.width > picture.height ? 'is-wide' : ''}`}>
        <header>
          <div><p className="route-print-eyebrow">Farm map</p><h1>{title}</h1></div>
          <p className="route-print-meta">{listed.length} job{listed.length === 1 ? '' : 's'} on this map{note && `. ${note}`}<br />Printed {printed}</p>
        </header>
        <div className="map-print-picture" style={{ aspectRatio: `${picture.width} / ${picture.height}` }}>
          <img src={picture.image} alt="" />
          {spots.map((spot) => { const { x, y } = picture.at(spot)!; const part = (value: number) => `${Number((value * 100).toFixed(2))}%`; return <span key={spot.number} className="map-print-pin" style={{ left: part(x), top: part(y) }}>{spot.number}</span>; })}
        </div>
      </section>
      {(listed.length > 0 || unplaced.length > 0) && (
        <section className="route-print-instructions map-print-jobs">
          <h2>Jobs on the map</h2>
          {listed.map(({ task, numbers }) => {
            const rows = pinRows(task);
            const value = (label: string) => rows.find(([name]) => name === label)?.[1] ?? '';
            const { blocks, record } = parsePrintNotes(task.notes ?? '');
            return (
              <section key={task.id} className="route-print-card" data-testid={`map-print-job-${task.id}`}>
                <div className="route-print-card-head">
                  <span className="route-print-number">{numbers.join(', ')}</span>
                  <div><h3>{task.task}</h3><p>{[value('When') || 'No day yet', value('Who')].filter(Boolean).join(' · ')}</p></div>
                </div>
                {rows.filter(([label]) => !APART.includes(label)).map(([label, text]) => <p key={label} className="map-print-row"><b>{label}</b> {text}</p>)}
                {(task.subtasks ?? []).length > 0 && <div className="route-print-steps">{task.subtasks.map((step) => <p key={step.id}><span className={step.done ? 'is-done' : ''} />{step.title}</p>)}</div>}
                <NoteBlocks blocks={blocks} />
                {record.length > 0 && <div className="route-print-record"><p>{record.join(' ')}</p><p className="route-print-fill">Litres ____ &nbsp; Batch ____ &nbsp; Weather ________ &nbsp; Initials ____</p></div>}
              </section>
            );
          })}
          {unplaced.length > 0 && <p className="route-print-legend">No place on the map yet: {unplaced.map((job) => job.task).join('; ')}.</p>}
        </section>
      )}
    </article>,
    document.body,
  );
}
