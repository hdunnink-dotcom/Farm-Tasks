import { beforeEach, describe, expect, it, vi } from "vitest";

const proxy = vi.hoisted(() => vi.fn());
vi.mock("./google-connectors", () => ({ GoogleConnectors: class { proxy = proxy; } }));

import { dateSerial } from "./budget-rows";
import { readBudgetSheet, writeLabour, writeMonth } from "./budget-sheet";

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const ID = "sheet-id-sheet-id-sheet-id";
const row = (date: string, name: string) => [dateSerial(date) + 0.5, name, "Orchards", "Pruning", 2, ""];
const sent = () => JSON.parse(proxy.mock.calls.at(-1)![2].body);

beforeEach(() => proxy.mockReset());

describe("readBudgetSheet", () => {
  it("splits the hours tab at its Date header", async () => {
    proxy.mockResolvedValue(reply({ valueRanges: [
      { values: [["Kit", 30]] },
      { values: [["LABOUR"], ["Orchards TOTAL", "Budget", 3], [], ["Date", "Name"], row("2026-11-03", "Kit")] },
      { values: [["Orchards", "Orchards"]] }, { values: [["Committed At"]] },
    ] }));
    const sheet = await readBudgetSheet(ID);
    expect(sheet.staff[0]).toMatchObject({ name: "Kit", rate: 30 });
    expect(sheet).toMatchObject({ firstRow: 4, hours: [row("2026-11-03", "Kit")], top: [["LABOUR"], ["Orchards TOTAL", "Budget", 3], []] });
    expect(proxy.mock.calls[0]![1]).toContain("valueRenderOption=UNFORMATTED_VALUE");
  });
  it("says so when the sheet can't be read", async () => {
    proxy.mockResolvedValue(reply({}, 403));
    await expect(readBudgetSheet(ID)).rejects.toThrow(/budget sheet/i);
  });
});

describe("writeMonth", () => {
  const properties = { sheets: [{ properties: { sheetId: 7, title: "Actuals vs Budget", gridProperties: { rowCount: 6 } } }] };
  const tab = (rows: unknown[][]) => ({ values: [["LABOUR"], ["Date", "Name"], ...rows] });

  it("writes only from the first changed row, in one call, and adds rows when the tab is full", async () => {
    proxy.mockResolvedValueOnce(reply(properties)).mockResolvedValueOnce(reply(tab([row("2026-10-01", "Kit"), row("2026-11-03", "Kit")]))).mockResolvedValueOnce(reply({}));
    await writeMonth(ID, "2026-11", [row("2026-11-04", "Kit"), [dateSerial("2026-11-05") + 0.5, "Lou", "Orchards", "", 3, "=1+1"], row("2026-11-06", "Kit"), row("2026-11-07", "Kit")]);
    const { requests } = sent();
    expect(requests[0]).toEqual({ appendDimension: { sheetId: 7, dimension: "ROWS", length: 1 } });
    expect(requests[1].updateCells.start).toEqual({ sheetId: 7, rowIndex: 3, columnIndex: 0 });
    expect(requests[1].updateCells.rows).toHaveLength(4);
    // Text is stored as text, so a note can never become a formula.
    expect(requests[1].updateCells.rows[1].values[5]).toEqual({ userEnteredValue: { stringValue: "=1+1" } });
    expect(requests[2].repeatCell).toMatchObject({ range: { sheetId: 7, startRowIndex: 3, endRowIndex: 7, startColumnIndex: 0, endColumnIndex: 1 } });
  });
  it("clears rows left over when the month got shorter", async () => {
    proxy.mockResolvedValueOnce(reply(properties)).mockResolvedValueOnce(reply(tab([row("2026-11-03", "Kit"), row("2026-11-04", "Kit")]))).mockResolvedValueOnce(reply({}));
    await writeMonth(ID, "2026-11", [row("2026-11-03", "Kit")]);
    expect(sent().requests[0].updateCells.rows).toEqual([{ values: Array.from({ length: 6 }, () => ({})) }]);
  });
  it("sends nothing when nothing changed", async () => {
    proxy.mockResolvedValueOnce(reply(properties)).mockResolvedValueOnce(reply(tab([row("2026-11-03", "Kit")])));
    await writeMonth(ID, "2026-11", [row("2026-11-03", "Kit")]);
    expect(proxy).toHaveBeenCalledTimes(2);
  });
});

describe("writeLabour", () => {
  it("writes the two columns on the tab of the budget year", async () => {
    proxy.mockResolvedValueOnce(reply({ values: [["Line", "Own labour hours", "Own labour cost"], ["Firewood"]] })).mockResolvedValueOnce(reply({}));
    expect(await writeLabour(ID, 2027, [{ category: "Firewood", activity: "Cutting", hours: 4, cost: 40 }])).toEqual({ noLine: [] });
    expect(decodeURIComponent(proxy.mock.calls[0]![1])).toContain("'Projects 2027'!");
    expect(sent().data).toEqual([{ range: "'Projects 2027'!B2", values: [[4]] }, { range: "'Projects 2027'!C2", values: [[40]] }]);
  });
  it("reports a tab without the columns, and a missing tab", async () => {
    proxy.mockResolvedValueOnce(reply({ values: [["Line"]] })).mockResolvedValueOnce(reply({}, 400));
    expect(await writeLabour(ID, 2027, [])).toBeNull();
    expect(await writeLabour(ID, 2027, [])).toBeNull();
  });
});
