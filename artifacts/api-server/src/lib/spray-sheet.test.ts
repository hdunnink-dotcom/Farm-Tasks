import { describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ log: [] as string[], filled: 0 }));

vi.mock("./google-connectors", () => ({
  GoogleConnectors: class {
    async proxy(_service: string, path: string, init: { method?: string; body?: string }) {
      await new Promise((resolve) => setTimeout(resolve, 5));
      if ((init.method ?? "GET") === "GET") {
        calls.log.push(`read ${calls.filled}`);
        const values = Array.from({ length: calls.filled }, () => ["used"]);
        return new Response(JSON.stringify({ values }), { status: 200 });
      }
      const body = JSON.parse(init.body ?? "{}") as { data: Array<{ range: string; values: string[][] }> };
      calls.log.push(`write ${body.data[0].range}`);
      calls.filled += body.data[0].values.length;
      return new Response("{}", { status: 200 });
    }
  },
}));

import { writeCopperRows } from "./spray-sheet";

describe("writeCopperRows", () => {
  it("writes two sends one after the other so neither overwrites the other", async () => {
    const row = ["a", "b", "c", "d", "e", "f", "g", "note"];
    await Promise.all([writeCopperRows([row]), writeCopperRows([row])]);
    const writes = calls.log.filter((line) => line.startsWith("write"));
    expect(writes).toEqual(["write 'BioGro copper load'!A11:G11", "write 'BioGro copper load'!A12:G12"]);
  });
});
