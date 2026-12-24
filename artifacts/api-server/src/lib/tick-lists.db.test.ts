import { fileURLToPath } from "node:url";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

/** On a scratch Postgres only, see work-setup.db.test.ts. */
describe.skipIf(!process.env.FARM_DB_TESTS)("tick lists on real tables", () => {
  let tables: typeof import("@workspace/db");
  let lists: typeof import("./tick-lists");
  // Wednesday 9 December 2026 on the farm.
  const now = new Date("2026-12-09T00:00:00Z");
  const nextWeek = new Date("2026-12-16T00:00:00Z");
  const save = (id: string, over = {}, at = now) => lists.saveTickList(id, { name: "Machines", every: "week", lines: ["Oil", "Water"], memberIds: [], ...over }, at);
  const line = async (id: string, index = 0) => (await lists.listTickLists("sam", true, now)).find((list) => list.id === id)!.lines[index]!;
  const tick = async (over = {}, at = now, all = false) => lists.setTick({ listId: "l1", lineId: (await line("l1")).id, period: "2026-12-07", done: true, memberId: "kit", memberName: "Kit", at, ...over }, all, at);

  beforeAll(async () => {
    tables = await import("@workspace/db");
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    await migrate(tables.db, { migrationsFolder: fileURLToPath(new URL("../../../../lib/db/drizzle", import.meta.url)) });
    lists = await import("./tick-lists");
  });
  beforeEach(async () => { await tables.db.delete(tables.farmListTicks); await tables.db.delete(tables.farmLists); });

  it("shares a tick with the crew, and the first one keeps it", async () => {
    await save("l1");
    expect(await tick()).toBe("saved");
    expect(await tick({ memberId: "lou", memberName: "Lou" })).toBe("saved");
    const [list] = await lists.listTickLists("lou", false, now);
    expect(list).toMatchObject({ period: "2026-12-07", missed: [], lines: [{ text: "Oil", tickedBy: "Kit", tickedAt: now.toISOString() }, { text: "Water", tickedBy: null }] });
    await tick({ done: false });
    expect((await line("l1")).tickedBy).toBeNull();
  });

  it("starts again on Monday, tells Harnold what was left open, and takes last week's late ticks", async () => {
    await save("l1");
    await tick();
    await save("l1", { lines: ["Oil", "Water", "Tyres"] }, nextWeek);
    const [list] = await lists.listTickLists("sam", true, nextWeek);
    expect(list!.lines.every((item) => item.tickedBy === null)).toBe(true);
    expect(list!.missed).toEqual(["Water"]);
    expect(await tick({ lineId: list!.lines[1]!.id }, nextWeek)).toBe("saved");
    expect((await lists.listTickLists("sam", true, nextWeek))[0]!.missed).toEqual([]);
    expect(await tick({ period: "2026-11-30" }, nextWeek)).toBe("closed");
  });

  it("is only for the people picked, and Harnold", async () => {
    await save("l1", { memberIds: ["lou"] });
    expect(await lists.listTickLists("kit", false, now)).toEqual([]);
    expect(await tick()).toBe("notYours");
    expect(await tick({}, now, true)).toBe("saved");
  });

  it("goes with its ticks", async () => {
    await save("l1");
    const { id } = await line("l1");
    await tick();
    await lists.deleteTickList("l1");
    expect(await lists.setTick({ listId: "l1", lineId: id, period: "2026-12-07", done: true, memberId: "kit", memberName: "Kit", at: now }, false, now)).toBe("gone");
    expect(await tables.db.select().from(tables.farmListTicks)).toEqual([]);
  });
});
