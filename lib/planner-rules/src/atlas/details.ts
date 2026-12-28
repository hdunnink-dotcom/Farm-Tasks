import { areaOf, inside, lengthOf, pointsIn, sharesOf } from "./overlap";
import { isLeftOut, plantingYear, type AtlasGeometry, type AtlasSources } from "./shapes";

type Properties = Record<string, unknown>;
type Rows = Array<[label: string, value: string]>;
type Points = ReturnType<typeof pointsIn>;
type Area = { year: number; name: string; status: string; plants: number; size: number; zones: number; points: Points };

const text = (value: unknown) => String(value ?? "").replace(/\s+/g, " ").trim();
/** Notes from the field app come wrapped in page code, with photo links that only work on the computer they were made on. */
export const plainNote = (value: unknown): string => {
  const note = text(String(value ?? "").replace(/<[^>]*>/g, " "));
  return /^description:\s*comment:\s*activity:$/i.test(note) ? "" : note;
};
export const sizeText = (squareMetres: number): string => (!(squareMetres > 0) ? "" : squareMetres < 1000 ? `${Math.round(squareMetres)} m²` : `${(squareMetres / 10_000).toFixed(2)} ha`);
const metres = (value: unknown) => (Number(value) > 0 ? `${Math.round(Number(value))} m` : "");
const count = (value: unknown) => Number(value).toLocaleString("en-NZ");
const plantsText = (value: unknown) => (Number(value) > 0 ? `${count(value)} plant${Number(value) === 1 ? "" : "s"}` : "");

/** "Silt loam 60%, Hill soils 40%", to the nearest 5; just the name when it is nearly all one. */
export function sharesText(shares: Array<[string, number]>, least = 0.1): string {
  const [most] = shares;
  if (!most || most[1] < least) return "";
  if (most[1] >= 0.9) return most[0];
  return shares.filter(([, share]) => share >= least).map(([label, share]) => `${label} ${Math.round(share * 20) * 5}%`).join(", ");
}

const PLANT_TYPES: Array<[RegExp, string]> = [[/^aquatic/i, "Aquatic"], [/^wetland/i, "Wetland"], [/^riparian/i, "Riparian"], [/^dryland/i, "Dryland"], [/^tagasaste/i, "Tagasaste"], [/^silvo/i, "Silvopasture"]];
export const plantType = (value: unknown): string => PLANT_TYPES.find(([words]) => words.test(text(value)))?.[1] ?? text(value);

const SLOPES: Record<string, string> = { 1: "Flat to gentle", 2: "Rolling", 3: "Strongly rolling", 4: "Steep", 5: "Very steep" };

/** Where the lines come from that are not on the shape itself. `sources` holds the Atlas layers by name. */
export function detailMaker(sources: AtlasSources): (key: string, properties: Properties, geometry: AtlasGeometry) => Rows {
  const layer = (name: string) => sources[name] ?? [];
  const resown = Object.keys(sources).flatMap((name) => { const year = /^Resowing (20\d\d)$/.exec(name)?.[1]; return year ? [{ year, shapes: layer(name) }] : []; }).sort((a, b) => a.year.localeCompare(b.year));
  const drainage = Object.entries(sources).find(([name]) => /^s-map-soil-drainage/.test(name))?.[1] ?? [];
  const areas = new Map<string, Area>();
  for (const [layerName, shapes] of Object.entries(sources)) {
    const year = plantingYear(layerName);
    if (!year) continue;
    for (const { geometry, properties } of shapes) {
      const p = properties ?? {};
      if (isLeftOut(p.Status)) continue;
      const name = text(p["Planting area"]);
      const key = `${year}|${name}`;
      const area = areas.get(key) ?? { year, name, status: text(p.Status), plants: 0, size: 0, zones: 0, points: [] };
      area.plants += Number(p.Plants) || 0;
      area.size += Number(p["Area m2"]) || areaOf(geometry);
      area.zones += 1;
      area.points.push(...pointsIn(geometry));
      areas.set(key, area);
    }
  }
  const areaText = (area: Area) => [area.name, plantsText(area.plants), sizeText(area.size)].filter(Boolean).join(", ");

  /** A planting counts for the ground that holds at least a third of it. */
  const plantingRows = (geometry: AtlasGeometry): Rows => {
    const rows = new Map<string, string[]>();
    for (const area of [...areas.values()].sort((a, b) => a.year - b.year)) {
      const share = area.points.filter((point) => inside(geometry, point)).length / (area.points.length || 1);
      if (share < 0.33) continue;
      const label = `${area.status === "Planned" ? "To plant" : "Planted"} ${area.year}`;
      rows.set(label, [...(rows.get(label) ?? []), areaText(area)]);
    }
    return [...rows].map(([label, list]): [string, string] => [label, list.join("; ")]);
  };
  const ground = (geometry: AtlasGeometry): { points: Points; rows: Rows } => {
    const points = pointsIn(geometry);
    return {
      points,
      rows: [
        ["Soil type", sharesText(sharesOf(points, layer("Soil types"), (p) => text(p.Soil)))],
        ["Drainage", sharesText(sharesOf(points, drainage, (p) => text(p.Drainage)))],
        ["Slope", sharesText(sharesOf(points, layer("Slope classes"), (p) => SLOPES[text(p["Slope class"]).charAt(0)] ?? ""), 0.2)],
      ],
    };
  };

  const makers: Record<string, (p: Properties, geometry: AtlasGeometry) => Rows> = {
    paddocks: (p, geometry) => {
      const { points, rows } = ground(geometry);
      const sown = resown.flatMap(({ year, shapes }) => {
        const share = sharesOf(points, shapes, () => year)[0]?.[1] ?? 0;
        return share < 0.1 ? [] : [share >= 0.8 ? year : `${year}, about ${Math.round(share * 20) * 5}% of it`];
      });
      const troughs = layer("Troughs by paddock").filter(({ properties }) => text(properties?.Paddock).toLowerCase() === text(p.Name).toLowerCase()).map(({ properties }) => text(properties?.Trough));
      const planted = plantingRows(geometry);
      return [["Paddock number", text(p.Number)], ["Size", sizeText(areaOf(geometry))], ...rows, ["Resown", resown.length ? sown.join("; ") || "Nothing on file" : ""], ["Troughs", troughs.join(", ")], ...planted];
    },
    gullies: (_, geometry) => {
      if (!areaOf(geometry)) return [];
      const planted = plantingRows(geometry);
      if (areas.size && !planted.length) planted.push(["Planting", "Nothing on file"]);
      return [["Size", sizeText(areaOf(geometry))], ...ground(geometry).rows, ...planted];
    },
    orchards: (p, geometry) => [
      ["Size on the map", sizeText(areaOf(geometry))], ["Size for rates", p["Managed area (ha)"] ? `${text(p["Managed area (ha)"])} ha` : ""], ["Crop", text(p.Crop)], ["Trees", text(p.Trees)],
      ["Planted", text(p.Planted)], ["Varieties", text(p.Varieties)], ["Rootstock", text(p.Rootstock)], ["Spray volume", text(p["Spray volume"])],
      ["Soil test", text(p["Soil test"])], ["Block rules", text(p["Block rules"])], ["Plan", text(p["Development plan note"])], ...(text(p.Crop) ? [] : ground(geometry).rows),
    ],
    planting: (p, geometry) => {
      const area = areas.get(`${p.Year}|${text(p["Planting area"])}`);
      return [
        ["Plant type", plantType(p["Plant category"])], [text(p.Status) === "Planned" ? "To plant" : "Planted", text(p.Year)], ["Plants", Number(p.Plants) > 0 ? count(p.Plants) : ""],
        ["Size", sizeText(Number(p["Area m2"]) || areaOf(geometry))], ["Spacing", p["Spacing m"] ? `${text(p["Spacing m"])} m` : ""],
        ["Pots", p["Pot spacing m"] ? `one pot of about ${text(p["Plants per pot"])} plants every ${text(p["Pot spacing m"])} m` : ""], ["Note", p["Pot spacing m"] ? "" : text(p.Notes)],
        ["Whole area", area && area.zones > 1 ? [plantsText(area.plants), sizeText(area.size)].filter(Boolean).join(", ") : ""],
      ];
    },
    wet: (p, geometry) => [["How wet", text(p["Wet rating"]).replace(/^\d\s*/, "")], ["Size", sizeText(areaOf(geometry))], ["Ground cover", text(p["Ground cover"])], ["Greener in summer", text(p["Greener in summer"])], ["Check number", text(p["Check ID"])]],
    biogro: (_, geometry) => [["Size", sizeText(areaOf(geometry))]],
    weeds: (_, geometry) => [["Size", sizeText(areaOf(geometry))]],
    culverts: (p) => [["Note", text(p.Notes)]],
    digger: (p) => [["Priority", text(p.Priority)], ["Note", text(p.Notes)]],
    ponds: (p) => [["Where", text(p.Where)], ["Size", sizeText(Number(p["Size m2"]))], ["Note", text(p.Note)]],
    streams: (_, geometry) => [["Length", metres(lengthOf(geometry))]],
    floods: (p) => [["Flow", text(p["Flow size"]).replace(/^\d\s*/, "")], ["Water comes from", p["Catchment (ha)"] ? `${text(p["Catchment (ha)"])} ha` : ""]],
    wetland: (p) => {
      const when = p.Site ? "2027" : text(p["Priority year"] ?? p["Year in the dam plan"]);
      return [
        ["To build", /20\d\d/.test(when) ? when : "No year yet"], ["Where", text(p.Where)], ["Type", text(p.Structure) || text(p.Type)], ["Gully", text(p["Gully block"])], ["Height", text(p.Height)],
        ["Wet area", sizeText(Number(p["Expected wet area m2"]))], ["Wet after", sizeText(Number(p["Wet after m2"]))], ["Pond behind it", sizeText(Number(p["Pond area (m2)"]))], ["Water held", Number(p["Water held m3"]) > 0 ? `${text(p["Water held m3"])} m³` : ""],
        ["What to build", text(p["What to build"])], ["Materials", text(p.Materials)], ["Planting here", text(p["Planting link"])], ["Check first", text(p["Check first"]) || text(p["Field check"])],
      ];
    },
    tracks: (p, geometry) => [["Type", text(p.Type)], ["Length", metres(p["Length m"] || lengthOf(geometry))], ["Steepest part", text(p["Steepest 20 m"])], ["Grade", text(p["Grade class"])]],
    buildings: (p, geometry) => [["Type", text(p.Type)], ["Floor on the map", sizeText(areaOf(geometry))], ["Services", text(p.Services)], ["Note", text(p.Notes)]],
    gates: (p) => [["Between", text(p.Paddocks)], ["For", text(p.Category)], ["Note", text(p.Note)]],
    connections: (p) => [["Gate", text(p.Gate)]],
  };
  const line = (p: Properties, geometry: AtlasGeometry): Rows => [["Length", metres(lengthOf(geometry))], ["Note", plainNote(p.description)]];
  for (const key of ["pipes", "fences", "fence-work", "power"]) makers[key] = line;
  for (const key of ["troughs", "tanks", "pumps", "valves"]) makers[key] = (p) => [["Note", plainNote(p.description)]];

  /** The card lines of one shape, without the empty ones. */
  return (key, properties, geometry) => (makers[key]?.(properties, geometry) ?? []).filter(([, value]) => value);
}
