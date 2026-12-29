import type { PlantCount } from '@workspace/api-client-react';
import { addCounts, comparePlanting, speciesFor, type MapFeature, type PlantingPlan, type SpeciesCount } from '@workspace/planner-rules';
import { plantsIn, type PlantingArea } from './planting-areas';

export type TableZone = { kind: string; plants: number; /** Square metres. */ size: number; spacing: string; species: SpeciesCount[] };
export type TableArea = {
  id: string; name: string; planted: boolean; status: 'Planted' | 'Partly planted' | 'To plant';
  /** What really went in, as far as it was filled in. */
  wentIn: number;
  /** Once something is filled in: every variety with what was planned and what went in. */
  varieties: Array<SpeciesCount & { planted: number }>;
  plants: number; size: number; zones: TableZone[];
  /** What the sheet has for this area, in words. Empty without the sheet. */
  sheet: string; differs: boolean;
};
export type TableYear = {
  year: number; areas: TableArea[]; plants: number; size: number;
  /** Every variety of the year together, most first. */
  species: SpeciesCount[];
  /** What really went in this year, per variety. */
  planted: PlantCount[]; wentIn: number; extras: PlantingPlan['extras'];
  onlyInSheet: Array<{ name: string; plants: number; note: string }>;
};

const detail = (shape: MapFeature, label: string) => shape.properties.details?.find(([name]) => name === label)?.[1] ?? '';
const number = (text: string) => Number(text.replace(/,/g, '').match(/^[\d.]+/)?.[0] ?? 0);
const squareMetres = (text: string) => Math.round(number(text) * (text.endsWith('ha') ? 10_000 : 1));
export const countText = (value: number) => value.toLocaleString('en-NZ');
export const areaSize = (size: number) => (!size ? '' : size < 1000 ? `${countText(size)} m²` : `${(size / 10_000).toFixed(2)} ha`);

/** An area's pieces, together per plant type. */
function zonesOf({ name, shapes }: PlantingArea, plan: PlantingPlan | null): TableZone[] {
  return [...new Set(shapes.map(({ properties }) => properties.kind ?? ''))].map((kind) => {
    const pieces = shapes.filter(({ properties }) => (properties.kind ?? '') === kind);
    const plants = pieces.map((piece) => number(detail(piece, 'Plants')));
    return {
      kind, plants: plants.reduce((sum, count) => sum + count, 0), size: pieces.reduce((sum, piece) => sum + squareMetres(detail(piece, 'Size')), 0),
      spacing: [...new Set(pieces.map((piece) => detail(piece, 'Spacing')).filter(Boolean))].join(', '),
      species: plan ? addCounts(plants.flatMap((count) => speciesFor(plan, name, kind, count))) : [],
    };
  }).sort((a, b) => b.plants - a.plants);
}

/** The varieties planned for an area, or its plant types where the sheet has no mix. */
export function plannedSpecies(area: PlantingArea, plan: PlantingPlan | null): PlantCount[] {
  return addCounts(zonesOf(area, plan).flatMap(({ kind, plants, species }): PlantCount[] => (species.length ? species.map(({ name, common, plants: count }) => ({ name, common, plants: count })) : plants ? [{ name: kind || 'Plants', common: '', plants }] : [])));
}

/** Planned beside planted: first what was planned, then what went in without being planned. */
function besidePlan(area: PlantingArea, plan: PlantingPlan | null): TableArea['varieties'] {
  if (!area.counts.length) return [];
  const planned = plannedSpecies(area, plan);
  const nursery = (name: string) => plan?.species.find((item) => item.name === name)?.nursery ?? '';
  const extra = area.counts.filter(({ name }) => !planned.some((item) => item.name === name));
  return [...planned, ...extra.map((item) => ({ ...item, plants: 0 }))].map((item) => ({ ...item, nursery: nursery(item.name), planted: area.counts.find(({ name }) => name === item.name)?.plants ?? 0 }));
}

/** Every planting year with its areas and varieties, and the sheet beside them. */
export function plantingYears(all: PlantingArea[], plan: PlantingPlan | null): TableYear[] {
  const differences = plan ? comparePlanting(all, plan.areas) : [];
  const years = [...new Set([...all.map(({ year }) => year), ...(plan?.offMap ?? []).map(({ year }) => year), ...differences.map(({ year }) => year)])].sort((a, b) => a - b);
  return years.map((year) => {
    const areas = all.filter((area) => area.year === year).map((area): TableArea => {
      const zones = zonesOf(area, plan);
      const difference = differences.find((item) => item.map !== null && item.year === year && item.name === area.name);
      const other = difference?.sheetYear && difference.sheetYear !== year ? ` in ${difference.sheetYear}` : '';
      return {
        id: area.id, name: area.name, planted: area.planted, status: area.planted ? 'Planted' : area.partPlanted ? 'Partly planted' : 'To plant', wentIn: plantsIn(area), varieties: besidePlan(area, plan), plants: area.plants, size: zones.reduce((sum, zone) => sum + zone.size, 0), zones, differs: Boolean(difference),
        sheet: !plan ? '' : !difference ? countText(area.plants) : difference.sheet === null ? 'Not there' : `${countText(difference.sheet)}${other}`,
      };
    });
    const extras = (plan?.extras ?? []).filter((item) => item.year === year);
    const extraSpecies = extras.map(({ species, plants }) => ({ common: '', nursery: '', ...plan?.species.find(({ name }) => name === species), name: species, plants }));
    return {
      year, areas, extras, plants: areas.reduce((sum, area) => sum + area.plants, 0), size: areas.reduce((sum, area) => sum + area.size, 0),
      planted: addCounts(all.filter((area) => area.year === year).flatMap(({ counts }) => counts)), wentIn: areas.reduce((sum, area) => sum + area.wentIn, 0),
      species: addCounts([...areas.flatMap(({ zones }) => zones.flatMap(({ species }) => species)), ...extraSpecies.map(({ name, common, nursery, plants }) => ({ name, common, nursery, plants }))]),
      onlyInSheet: [
        ...differences.filter((item) => item.map === null && item.year === year).map(({ name, sheet }) => ({ name, plants: sheet ?? 0, note: 'In the sheet, not on the map' })),
        ...(plan?.offMap ?? []).filter((item) => item.year === year).map(({ name, plants, note }) => ({ name, plants, note })),
      ],
    };
  });
}

const cell = (value: string | number) => { const text = String(value || ''); return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text; };

/** One line per variety, so it can be sorted and added up in Excel or Google Sheets. */
export function plantingCsv(years: TableYear[]): string {
  const rows: Array<Array<string | number>> = [['Year', 'Area', 'Status', 'Plant type', 'Size m2', 'Spacing', 'Variety', 'Common name', 'Nursery', 'Plants', 'Variety numbers', 'Planted']];
  for (const { year, areas, extras, species, onlyInSheet } of years) {
    for (const { name, planted, status, zones, plants, wentIn, varieties } of areas) {
      if (!zones.length) rows.push([year, name, status, '', '', '', '', '', '', plants, '', '']);
      for (const zone of zones) {
        const start = [year, name, status, zone.kind, zone.size, zone.spacing];
        if (!zone.species.length) rows.push([...start, '', '', '', zone.plants, '', '']);
        for (const item of zone.species) rows.push([...start, item.name, item.common, item.nursery, item.plants, planted && !wentIn ? 'Estimate, from the order mix' : 'Planned mix', '']);
      }
      for (const item of varieties) if (item.planted) rows.push([year, name, status, '', '', '', item.name, item.common, item.nursery, '', 'Really planted', item.planted]);
    }
    for (const extra of extras) {
      const known = species.find(({ name }) => name === extra.species);
      rows.push([year, extra.where, 'To plant', '', '', '', extra.species, known?.common ?? '', known?.nursery ?? '', extra.plants, 'Ordered on top', '']);
    }
    for (const item of onlyInSheet) rows.push([year, item.name, 'Not on the map', '', '', '', '', '', '', item.plants, item.note, '']);
  }
  // The mark at the start tells Excel the macrons are macrons.
  return `\ufeff${rows.map((row) => row.map(cell).join(',')).join('\r\n')}`;
}
