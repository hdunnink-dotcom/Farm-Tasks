import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ proxy: vi.fn(), entries: vi.fn() }));
vi.mock("./google-connectors", () => ({ GoogleConnectors: class { proxy = state.proxy; } }));
vi.mock("./months", () => ({ monthEntries: state.entries }));
vi.mock("@workspace/db", async (importOriginal) => ({ ...(await importOriginal<typeof import("@workspace/db")>()), db: {} }));

import { buildRoutines, routineLines, routineRows, updateRoutinesTab } from "./routines";

const entry = (date: string, hours: number, over: Record<string, unknown> = {}) => ({
  memberId: "kit", memberName: "Kit", taskId: "mow", taskTitle: "Mow", location: "Home block", date, hours, category: "Property & Grounds", activity: "Mowing", note: "", savedOn: "", changed: false, changedByName: "", ...over,
});
const HOURS = [
  entry("2026-10-05", 2), entry("2026-10-05", 3, { memberId: "lou" }), entry("2026-10-06", 1), entry("2026-10-19", 4), entry("2026-11-02", 5),
  entry("2026-11-03", 8, { category: "Yurts", activity: "Workshop" }), entry("2026-11-04", 2, { activity: "Fence repair" }),
];
const LOG = [
  ["2026-11-09", "Home block", "Codling moth traps weekly read, logged on Scouting tab", "", "Done"], ["2026-11-16", "Home block", "Codling moth traps weekly read (late)", "", "Done"],
  ["2026-11-02", "Home block", "Codling moth traps weekly read, logged on Scouting tab", "", "Done 2 Nov"], ["2026-11-10", "Home block", "Codling moth traps weekly read", "", "Not done"], ["2026-11-10", "Grapes", "Only once", "", "Done"],
];

describe("routines", () => {
  it("counts days close together as one time, and gives the usual hours and gap", () => {
    expect(buildRoutines(HOURS, [])).toEqual([
      { name: "Mowing", category: "Property & Grounds", place: "Home block", times: 3, gapDays: 14, months: ["Oct", "Nov"], hours: 5, lastDone: "2026-11-02", from: "Hours" },
    ]);
  });

  it("adds jobs the work log repeats, without the ones not done", () => {
    expect(buildRoutines([], LOG)).toEqual([
      { name: "Codling moth traps weekly read", category: "", place: "Home block", times: 3, gapDays: 7, months: ["Nov"], hours: null, lastDone: "2026-11-16", from: "Work log" },
    ]);
  });

  it("keeps what was written beside a routine", () => {
    const rows = routineRows(buildRoutines(HOURS, LOG), [["Mowing", "", "home block", "", "", "", "", "", "", "Use the big mower"], ["Old routine", "", "Shed", "", "", "", "", "", "", "Keep me"]]);
    expect(rows).toEqual([
      ["Mowing", "Property & Grounds", "Home block", 3, 14, "Oct, Nov", 5, "2026-11-02", "Hours", "Use the big mower"],
      ["Codling moth traps weekly read", "", "Home block", 3, 7, "Nov", "", "2026-11-16", "Work log", ""],
      ["Old routine", "", "Shed", "", "", "", "", "", "", "Keep me"],
    ]);
  });

  it("keeps notes apart when the hours and the work log have the same routine", () => {
    const both = buildRoutines(HOURS, [["2026-10-05", "Home block", "Mowing", "", "Done"], ["2026-11-02", "Home block", "Mowing", "", "Done"]]);
    const first = routineRows(both, []).map((row, index) => row.map((cell, column) => column === 9 ? `note ${index}` : String(cell)));
    expect(routineRows(both, first).map((row) => row[9])).toEqual(["note 0", "note 1"]);
    // Gone from the list and back again later, a note still finds its own line.
    const gone = routineRows([], first).map((row) => row.map(String));
    expect(routineRows(both, gone).map((row) => row[9])).toEqual(["note 0", "note 1"]);
  });

  it("reads as short lines for the bot", () => {
    expect(routineLines(buildRoutines(HOURS, LOG))).toEqual(["Mowing, Home block (Property & Grounds): about 5 h each time, about every 14 days, last on 2026-11-02", "Codling moth traps weekly read, Home block: about every 7 days, last on 2026-11-16"]);
  });
});

describe("the Routines tab", () => {
  const answer = (value: unknown) => new Response(JSON.stringify(value), { status: 200 });
  const paths = () => state.proxy.mock.calls.map((call) => `${call[2].method} ${decodeURIComponent(String(call[1]))}`);
  let title = "";
  let hasTab = true;
  beforeEach(() => {
    state.proxy.mockReset();
    state.entries.mockResolvedValue({ entries: HOURS, history: [] });
    title = "ROUTINES"; hasTab = true;
    state.proxy.mockImplementation(async (_service: string, path: string, options: { method: string }) => {
      const at = decodeURIComponent(path);
      if (options.method !== "GET") return answer({});
      if (at.includes("Work log")) return answer({ values: LOG });
      if (at.includes("fields=sheets.properties.title")) return answer({ sheets: hasTab ? [{ properties: { title: "Routines" } }] : [] });
      if (at.includes("Routines")) return answer({ values: title ? [[title], [], ["Routine"], ["Mowing", "", "Home block", "", "", "", "", "", "", "Note"]] : [] });
      return answer({});
    });
  });

  it("is made when it isn't there yet", async () => {
    hasTab = false;
    await updateRoutinesTab("2026-12-24");
    expect(paths().filter((path) => path.startsWith("POST"))[0]).toContain(":batchUpdate");
    expect(paths().at(-1)).toContain("PUT");
  });

  it("is written in one go, and longer old lists are cleared", async () => {
    await updateRoutinesTab("2026-12-24");
    const put = state.proxy.mock.calls.find((call) => call[2].method === "PUT")!;
    const { values } = JSON.parse(put[2].body);
    expect(values[3].slice(0, 3)).toEqual(["Mowing", "Property & Grounds", "Home block"]);
    expect(values[3][9]).toBe("Note");
    expect(String(put[1])).toContain("RAW");
  });

  it("leaves a tab alone that the app didn't make", async () => {
    title = "My own routines";
    await expect(updateRoutinesTab("2026-12-24")).rejects.toThrow("already has a Routines tab");
    expect(state.proxy.mock.calls.every((call) => call[2].method === "GET")).toBe(true);
  });
});
