import { describe, expect, it } from "vitest";
import { PLACE_GROUPS, diffPlaceImport, matchPlaceIds, normalisePlaceGroup, placePoint, type PlaceRecord } from "./places";

function place(id: string, name: string, extra: Partial<PlaceRecord> = {}): PlaceRecord {
  return {
    id, name, group: "Orchards", subgroup: "", geometry: null, latitude: null, longitude: null,
    hidden: false, hiddenReason: "", source: "atlas", atlasRef: id, ...extra,
  };
}

describe("place groups", () => {
  it("keeps the agreed folder order", () => {
    expect(PLACE_GROUPS).toEqual(["Orchards", "Gullies", "Paddocks", "Plantings", "Buildings and yards", "Water", "Garden", "Fences and gates", "Other"]);
  });

  it("puts an unknown group in Other and ignores case", () => {
    expect(normalisePlaceGroup("gullies")).toBe("Gullies");
    expect(normalisePlaceGroup("Swamp")).toBe("Other");
  });
});

describe("placePoint", () => {
  it("uses a point as it is", () => {
    expect(placePoint({ type: "Point", coordinates: [172.9, -41.2] })).toEqual({ latitude: -41.2, longitude: 172.9 });
  });

  it("uses the middle of a shape's box", () => {
    const square = { type: "Polygon", coordinates: [[[172, -41], [173, -41], [173, -42], [172, -42], [172, -41]]] };
    expect(placePoint(square)).toEqual({ latitude: -41.5, longitude: 172.5 });
  });

  it("gives null for no shape", () => {
    expect(placePoint(null)).toBeNull();
  });
});

describe("diffPlaceImport", () => {
  const existing = [
    place("a1", "Block A"),
    place("a2", "Old name"),
    place("a3", "Gone block"),
    place("m1", "Hand made", { source: "manual", atlasRef: "" }),
    place("a4", "Hidden by Harnold", { hidden: true, hiddenReason: "harnold" }),
    place("a5", "Was gone", { hidden: true, hiddenReason: "import" }),
  ];
  const diff = diffPlaceImport(existing, [
    { atlasRef: "a1", name: "Block A", group: "Orchards" },
    { atlasRef: "a2", name: "New name", group: "Orchards" },
    { atlasRef: "a4", name: "Hidden by Harnold", group: "Orchards" },
    { atlasRef: "a5", name: "Was gone", group: "Orchards" },
    { atlasRef: "n1", name: "Fresh paddock", group: "Paddocks" },
  ]);

  it("lists new places", () => {
    expect(diff.added.map((p) => p.name)).toEqual(["Fresh paddock"]);
  });

  it("brings back a place the last import hid", () => {
    expect(diff.restored.map((r) => r.place.name)).toEqual(["Was gone"]);
  });

  it("lists renamed places as old to new", () => {
    expect(diff.renamed.map((r) => `${r.place.name} > ${r.input.name}`)).toEqual(["Old name > New name"]);
  });

  it("hides Atlas places that are missing, never hand-made ones", () => {
    expect(diff.hidden.map((p) => p.name)).toEqual(["Gone block"]);
  });

  it("keeps a place Harnold hid hidden", () => {
    expect(diff.unchanged.map((p) => p.name)).toEqual(["Block A", "Hidden by Harnold"]);
  });
});

describe("matchPlaceIds", () => {
  const places = [place("p1", "Apple Block"), place("p2", "Gully 9"), place("p3", "Hidden", { hidden: true })];

  it("matches each comma part, ignoring case and spaces", () => {
    expect(matchPlaceIds("apple block,  gully 9", places)).toEqual(["p1", "p2"]);
  });

  it("skips parts with no match and hidden places", () => {
    expect(matchPlaceIds("Shed, Hidden", places)).toEqual([]);
  });
});
