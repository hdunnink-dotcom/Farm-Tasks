import { describe, expect, it } from "vitest";
import { keepCounts } from "./spray-store";

describe("keepCounts", () => {
  it("keeps each product's count and low level by id when the stock list is saved again", () => {
    const rows = keepCounts([{ id: "p1", name: "Sea tonic renamed" }, { id: "p9", name: "New one" }], [{ id: "p1", onHand: "12.5", lowAt: "5" }, { id: "p2", onHand: "3", lowAt: null }]);
    expect(rows).toEqual([
      { id: "p1", name: "Sea tonic renamed", onHand: "12.5", lowAt: "5" },
      { id: "p9", name: "New one", onHand: null, lowAt: null },
    ]);
  });
});
