import { describe, expect, it } from "vitest";
import { factsToStore, keepCounts } from "./spray-store";

describe("keepCounts", () => {
  it("keeps each product's count and low level by id when the stock list is saved again", () => {
    const rows = keepCounts([{ id: "p1", name: "Sea tonic renamed" }, { id: "p9", name: "New one" }], [{ id: "p1", onHand: "12.5", lowAt: "5" }, { id: "p2", onHand: "3", lowAt: null }]);
    expect(rows).toEqual([
      { id: "p1", name: "Sea tonic renamed", onHand: "12.5", lowAt: "5" },
      { id: "p9", name: "New one", onHand: null, lowAt: null },
    ]);
  });
});

describe("factsToStore", () => {
  const product = { id: "p1", name: "Fulvic Express Liquid", unit: "L" as const, tags: [], approved: true, approvalNote: "", copperFraction: null, hidden: false, source: "manual" };
  const published = { phLow: 3.5, phHigh: 4.5, phNote: "New Zealand Humates safety sheet." };
  const old = [{ id: "p1", phLow: "6", phHigh: "6", phNote: "Strip", howTo: "Shake" }];

  it("leaves the published figures out, so a later correction still reaches them", () => {
    expect(factsToStore({ ...product, ...published }, [])).toMatchObject({ phLow: null, phHigh: null, phNote: null });
  });

  it("stores the farm's own pH and instructions, also when cleared", () => {
    expect(factsToStore({ ...product, phLow: 4, phHigh: 4, phNote: "Strip", howTo: "" }, old)).toEqual({ phLow: "4", phHigh: "4", phNote: "Strip", howTo: "" });
    expect(factsToStore({ ...product, phLow: null, phHigh: null, phNote: "" }, [])).toMatchObject({ phLow: null, phNote: "" });
  });

  it("keeps what is stored when an older phone sends none", () => {
    expect(factsToStore(product, old)).toEqual({ phLow: "6", phHigh: "6", phNote: "Strip", howTo: "Shake" });
  });
});
