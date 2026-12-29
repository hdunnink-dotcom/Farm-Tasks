import { Fragment, useMemo, useState } from 'react';
import type { Place } from '@workspace/api-client-react';
import type { MapFeature } from '@workspace/planner-rules';
import { ChevronDown, Download } from 'lucide-react';
import { usePlantingPlan, usePlantings } from '@/hooks/use-field-log';
import { useMapLayers } from '@/hooks/use-map-layers';
import { plantingAreas } from '@/lib/planting-areas';
import { areaSize, countText, plantingCsv, plantingYears, type TableArea, type TableYear } from '@/lib/planting-table';
import { button, chip, MapOrTable, muted } from './field-parts';

const number = 'whitespace-nowrap py-1.5 pl-3 text-right tabular-nums';
const head = 'py-2 text-left text-xs font-semibold text-[hsl(var(--muted-foreground))]';
/** Too much for a phone: opening the area shows it there. */
const wide = 'hidden sm:table-cell';

function download(years: TableYear[], only: number | null) {
  const url = URL.createObjectURL(new Blob([plantingCsv(years)], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `Plantings ${only ?? 'all years'}.csv`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** The varieties of one area, per plant type. */
function Varieties({ area }: { area: TableArea }) {
  if (area.varieties.length) {
    return (
      <div data-testid={`varieties-${area.id}`} className="max-w-xl pb-3 pl-6">
        <table aria-label={`Planned and planted in ${area.name}`} className="w-full text-sm">
          <thead><tr><th className={head}>Variety</th><th className={`${head} text-right`}>Planned</th><th className={`${head} text-right`}>Planted</th></tr></thead>
          <tbody>
            {area.varieties.map((item) => <tr key={item.name} className="border-t border-[hsl(var(--border))]"><td className="py-1.5">{item.common || item.name}</td><td className={number}>{countText(item.plants)}</td><td className={`${number} font-semibold`}>{countText(item.planted)}</td></tr>)}
          </tbody>
          <tfoot><tr className="border-t border-[hsl(var(--border))] font-semibold"><td className="py-1.5">Together</td><td className={number}>{countText(area.varieties.reduce((sum, item) => sum + item.plants, 0))}</td><td className={number}>{countText(area.wentIn)}</td></tr></tfoot>
        </table>
      </div>
    );
  }
  return (
    <div data-testid={`varieties-${area.id}`} className="grid gap-x-8 gap-y-3 pb-3 pl-6 sm:grid-cols-2 2xl:grid-cols-3">
      {!area.zones.length && <p className={muted}>This area has no shape on the map.</p>}
      {area.zones.map(({ kind, plants, size, spacing, species }) => (
        <div key={kind}>
          <p className="text-sm font-semibold">{kind || 'No plant type'}</p>
          <p className={muted}>{[plants > 0 && `${countText(plants)} plants`, areaSize(size), spacing && `${spacing} apart`].filter(Boolean).join(', ') || 'No numbers on the map'}</p>
          <ul className="mt-1 text-sm">
            {species.map((item) => <li key={item.name} className="flex justify-between gap-3"><span>{item.common || item.name}</span><span className="tabular-nums">{countText(item.plants)}</span></li>)}
          </ul>
          {!species.length && plants > 0 && <p className={muted}>The sheet has no mix for this plant type.</p>}
        </div>
      ))}
      {area.planted && area.zones.some(({ species }) => species.length > 0) && <p className={`${muted} sm:col-span-full`}>These varieties are an estimate from the order mix. What really went in was not filled in.</p>}
    </div>
  );
}

/** Every planting area with its numbers and varieties, beside what the planting plan sheet says. */
export function PlantingTable({ scope, myName, places, today, height, onView }: { scope: string; myName: string; places: Place[]; today: string; height: number; onView: (view: 'planting' | 'table') => void }) {
  const { plantings } = usePlantings(scope, myName);
  const features = useMapLayers().data?.layers.planting as MapFeature[] | undefined;
  const { data: sheet, isError } = usePlantingPlan(scope);
  const plan = sheet?.plan ?? null;
  const [only, setOnly] = useState<number | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const all = useMemo(() => plantingYears(plantingAreas({ features: features ?? [], places, marks: plantings.marks, jobs: [], from: plantings.releaseFrom, today }), plan), [features, places, plantings, today, plan]);
  const years = only && all.some(({ year }) => year === only) ? all.filter(({ year }) => year === only) : all;
  const differ = years.reduce((sum, year) => sum + year.areas.filter((area) => area.differs).length + year.onlyInSheet.filter(({ note }) => note === 'In the sheet, not on the map').length, 0);
  const said = plan ? (differ ? `${differ} ${differ === 1 ? 'area differs' : 'areas differ'} between the map and the sheet.` : 'The map and the sheet say the same.')
    : sheet?.sheet === 'none' ? 'The planting plan sheet is not linked yet, so there are no varieties.'
      : sheet || isError ? 'The planting plan sheet could not be read, so there are no varieties. The numbers are from the map.' : 'Reading the planting plan sheet…';
  const varieties = years.length === 1 ? years[0]! : null;
  /** The column is there once somebody filled in what went in. */
  const filled = years.some(({ wentIn }) => wentIn > 0);
  const inVariety = (year: TableYear, name: string) => year.planted.find((item) => item.name === name)?.plants ?? 0;
  const varietyRows = varieties ? [...varieties.species, ...varieties.planted.filter(({ name }) => !varieties.species.some((item) => item.name === name)).map((item) => ({ ...item, nursery: '', plants: 0 }))] : [];

  return (
    <div style={{ height }} className="overflow-y-auto overscroll-contain px-2 pb-6">
      <div className="flex flex-wrap items-start gap-x-6">
      <MapOrTable table onView={onView} />
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Planting year">
        {[null, ...all.map(({ year }) => year)].map((year) => <button key={year ?? 'all'} type="button" aria-pressed={only === year} onClick={() => setOnly(year)} className={`${chip(only === year)} min-h-9 px-2.5 text-xs`}>{year ?? 'All years'}</button>)}
      </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-sm">
        <p role="status">{said}</p>
        {sheet?.link && <a href={sheet.link} target="_blank" rel="noreferrer" className="flex min-h-9 items-center font-semibold underline">Open the sheet</a>}
        <button type="button" onClick={() => download(years, only)} disabled={!years.length} className={`${button} flex items-center gap-2`}><Download size={16} aria-hidden="true" />Download</button>
      </div>
      {!all.length && <p className="text-sm">No planting areas on the farm map yet.</p>}
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(20rem,1fr)]">
        {years.length > 0 && <table aria-label="Planting areas" className={`w-full text-sm ${varieties ? '' : 'max-w-6xl xl:col-span-full'}`}>
          <thead className="sticky top-0 z-10 bg-[hsl(var(--background))]">
            <tr><th className={head}>Area</th><th className={`${head} ${wide}`}>Plant types</th><th className={`${head} ${wide} text-right`}>Size</th><th className={`${head} text-right`}>{filled ? 'Planned' : 'Plants'}</th>{filled && <th className={`${head} pl-3 text-right`}>Planted</th>}{plan && <th className={`${head} pl-3 text-right`}>In the sheet</th>}<th className={`${head} whitespace-nowrap pl-3`}>Status</th></tr>
          </thead>
          {years.map(({ year, areas, plants, size, wentIn, onlyInSheet }) => (
            <tbody key={year}>
              <tr className="border-t border-[hsl(var(--border))] bg-[hsl(var(--muted))] font-semibold">
                <th scope="rowgroup" className="py-1.5 pl-2 text-left">{year}</th><td className={wide}>{areas.length} {areas.length === 1 ? 'area' : 'areas'}</td><td className={`${number} ${wide}`}>{areaSize(size)}</td><td className={number}>{plants > 0 && countText(plants)}</td>{filled && <td className={number}>{wentIn > 0 && countText(wentIn)}</td>}{plan && <td />}<td />
              </tr>
              {areas.map((area) => {
                const open = area.id === openId;
                return (
                  <Fragment key={area.id}>
                    <tr className="border-t border-[hsl(var(--border))]">
                      <td><button type="button" aria-expanded={open} onClick={() => setOpenId(open ? null : area.id)} className="flex min-h-11 w-full items-center gap-1.5 text-left font-medium sm:min-h-9"><ChevronDown size={16} aria-hidden="true" className={`shrink-0 ${open ? '' : '-rotate-90'}`} />{area.name}</button></td>
                      <td className={wide}>{area.zones.map(({ kind }) => kind).filter(Boolean).join(', ')}</td>
                      <td className={`${number} ${wide}`}>{areaSize(area.size)}</td>
                      <td className={number}>{area.plants ? countText(area.plants) : <span title="Not known" className={muted}>?</span>}</td>
                      {filled && <td className={number}>{area.wentIn > 0 && countText(area.wentIn)}</td>}
                      {plan && <td className={number}><span className={area.differs ? 'rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-950' : ''}>{area.sheet}</span></td>}
                      <td className="whitespace-nowrap pl-3">{area.status}</td>
                    </tr>
                    {open && <tr><td colSpan={5 + Number(Boolean(plan)) + Number(filled)}><Varieties area={area} /></td></tr>}
                  </Fragment>
                );
              })}
              {onlyInSheet.map(({ name, plants: count, note }) => (
                <tr key={name} className="border-t border-[hsl(var(--border))]">
                  <td className="py-1.5 pl-6"><span>{name}</span><span className={`block ${muted}`}>{note}</span></td><td className={wide} /><td className={wide} /><td />{filled && <td />}
                  <td className={number}><span className="rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-950">{countText(count)}</span></td><td className="pl-3">Not on the map</td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>}
        {varieties && varietyRows.length > 0 && (
          <div>
            <table aria-label="Varieties" className="w-full text-sm">
              <thead><tr><th className={head}>Variety</th><th className={head}>Nursery</th><th className={`${head} text-right`}>{filled ? 'Planned' : 'Plants'}</th>{filled && <th className={`${head} pl-3 text-right`}>Planted</th>}</tr></thead>
              <tbody>
                {varietyRows.map((item) => <tr key={item.name} className="border-t border-[hsl(var(--border))]"><td className="py-1.5">{item.common || item.name}{item.common && item.common !== item.name && <span className={`block ${muted}`}>{item.name}</span>}</td><td>{item.nursery}</td><td className={number}>{countText(item.plants)}</td>{filled && <td className={number}>{countText(inVariety(varieties, item.name))}</td>}</tr>)}
              </tbody>
              <tfoot><tr className="border-t border-[hsl(var(--border))] font-semibold"><td className="py-1.5" colSpan={2}>Together</td><td className={number}>{countText(varieties.species.reduce((sum, item) => sum + item.plants, 0))}</td>{filled && <td className={number}>{countText(varieties.wentIn)}</td>}</tr></tfoot>
            </table>
            {varieties.extras.map((item) => <p key={item.where + item.species} className={`mt-1 ${muted}`}>With {countText(item.plants)} {varieties.species.find(({ name }) => name === item.species)?.common || item.species} for {item.where}.</p>)}
            {varieties.areas.some(({ planted, wentIn }) => planted && !wentIn) && <p className={`mt-1 ${muted}`}>For planted areas without numbers filled in this is an estimate from the order mix.</p>}
          </div>
        )}
        {!varieties && plan && <p className={muted}>Pick a year to see its varieties together, or open an area to see them there.</p>}
      </div>
    </div>
  );
}
