import { describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ reads: [] as string[], writes: [] as unknown[] }));

vi.mock("./google-connectors", () => ({
  GoogleConnectors: class {
    async proxy(_service: string, path: string, init: { method?: string; body?: string }) {
      if ((init.method ?? "GET") === "GET") {
        calls.reads.push(decodeURIComponent(path));
        return new Response(JSON.stringify({ values: [["Grochem Lime Sulphur"], ["Soil conditioner", "", "", "", "", "", "", "", "5 bags"]] }), { status: 200 });
      }
      calls.writes.push(JSON.parse(init.body ?? "{}"));
      return new Response("{}", { status: 200 });
    }
  },
}));

import { writeOnHand } from "./spray-sheet";

describe("writeOnHand", () => {
  it("writes the counts under the On hand (app) header in column I and never touches column H", async () => {
    const items = [{ productId: "p4", name: "Lime sulphur", unit: "L" as const, onHand: 12.5, lowAt: null, low: false }];
    await writeOnHand(items);
    expect(calls.reads[0]).toContain("'Inputs'!A5:I80");
    expect(calls.writes).toEqual([{
      valueInputOption: "RAW",
      data: [{ range: "'Inputs'!I4:I6", values: [["On hand (app)"], ["12.5 L"], ["5 bags"]] }],
    }]);
  });
});
