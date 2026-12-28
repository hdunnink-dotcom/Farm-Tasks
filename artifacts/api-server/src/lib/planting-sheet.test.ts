import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ rows: vi.fn(), proxy: vi.fn() }));
vi.mock("@workspace/db", () => ({ farmMap: { id: "id" }, db: { select: () => ({ from: () => ({ where: state.rows }) }) } }));
vi.mock("./google-connectors", () => ({ GoogleConnectors: class { proxy = state.proxy; } }));

import { readPlantingPlan } from "./planting-sheet";

const mixes = [["Species", "Common name", "Nursery", "Unit price", "Dryland", "Notes"], ["Tallus testus", "tall one", "North", 7.77, 1, ""]];
const areas = [["Year", "Planting area", "Area ha", "Plants", "Zones", "Categories", "Status"], [2027, "Fern bank", 0.2, 101, 1, "Dryland", "Planned"]];
const answer = (body: unknown, ok = true) => ({ ok, status: ok ? 200 : 403, json: async () => body });

beforeEach(() => { vi.resetAllMocks(); state.rows.mockResolvedValue([{ plantingSheetId: "sheet-1" }]); });

describe("the planting plan sheet", () => {
  it("is read in one call, and its prices stay behind", async () => {
    state.proxy.mockResolvedValue(answer({ valueRanges: [{ values: mixes }, { values: areas }] }));
    const result = await readPlantingPlan();
    expect(result).toMatchObject({ sheet: "read", link: "https://docs.google.com/spreadsheets/d/sheet-1/edit", plan: { areas: [{ year: 2027, name: "Fern bank", plants: 101 }] } });
    expect(JSON.stringify(result)).not.toContain("7.77");
    expect(state.proxy).toHaveBeenCalledTimes(1);
    expect(state.proxy.mock.calls[0]![1]).toMatch(/^\/v4\/spreadsheets\/sheet-1\/values:batchGet\?/);
  });

  it("says when it is not linked, can't be opened or looks different", async () => {
    state.rows.mockResolvedValueOnce([{ plantingSheetId: "" }]);
    expect(await readPlantingPlan()).toEqual({ sheet: "none", link: "" });
    state.rows.mockResolvedValueOnce([]);
    expect(await readPlantingPlan()).toEqual({ sheet: "none", link: "" });
    expect(state.proxy).not.toHaveBeenCalled();
    const failed = { sheet: "failed", link: "https://docs.google.com/spreadsheets/d/sheet-1/edit" };
    state.proxy.mockResolvedValueOnce(answer({}, false));
    expect(await readPlantingPlan()).toEqual(failed);
    state.proxy.mockResolvedValueOnce(answer({ valueRanges: [{ values: [["Other"]] }, {}] }));
    expect(await readPlantingPlan()).toEqual(failed);
    state.proxy.mockRejectedValueOnce(new Error("no connection"));
    expect(await readPlantingPlan()).toEqual(failed);
  });
});
