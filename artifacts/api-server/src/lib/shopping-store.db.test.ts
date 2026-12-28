import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

/** Runs only against a scratch database: FARM_DB_TESTS=1 with its DATABASE_URL. */
describe.skipIf(!process.env.FARM_DB_TESTS)("shopping list in the database", () => {
  const KIT = { id: "kit", name: "Kit" };
  const LOU = { id: "lou", name: "Lou" };
  const clear = async () => {
    const { db, farmSprayProducts, farmStockFlags, farmStockMoves } = await import("@workspace/db");
    await db.delete(farmStockFlags); await db.delete(farmStockMoves); await db.delete(farmSprayProducts);
  };
  const store = () => import("./shopping-store");
  const onHand = async () => (await (await import("./stock-store")).listStock()).items[0]!.onHand;
  const add = async (id: string, name: string, extra = {}) => (await store()).addShopping({ id, name, ...extra }, KIT);
  const mark = async (id: string, status: "needed" | "ordered" | "bought" | "removed", stockAmount: number | null = null) => (await store()).markShopping(id, { status, stockAmount, at: new Date() }, LOU);
  const names = async () => (await (await store()).readShopping()).rows.map((row) => `${row.productName}: ${row.status}`);

  beforeAll(async () => {
    const { db } = await import("@workspace/db");
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    await migrate(db, { migrationsFolder: fileURLToPath(new URL("../../../../lib/db/drizzle", import.meta.url)) });
  });
  beforeEach(async () => {
    await clear();
    const { db, farmSprayProducts } = await import("@workspace/db");
    await db.insert(farmSprayProducts).values({ id: "p1", name: "Sea tonic", unit: "L", onHand: "3", lowAt: "5" });
  });
  afterAll(clear);

  it("adds once, however often the phone sends it, and writes a shop one way", async () => {
    await add("s1", " Fence staples ", { shop: "Farm shop", amount: "2 boxes" });
    await add("s1", "Fence staples", { shop: "Farm shop" });
    await add("s2", "Gloves", { shop: "farm SHOP " });
    const { rows, shops } = await (await store()).readShopping();
    expect(rows.map((row) => [row.productName, row.shop, row.amount, row.raisedByName])).toEqual([["Fence staples", "Farm shop", "2 boxes", "Kit"], ["Gloves", "Farm shop", "", "Kit"]]);
    expect(shops).toEqual(["Farm shop"]);
  });

  it("keeps a stock product on the list once, and other things off the stock list", async () => {
    const stock = await import("./stock-store");
    await stock.raiseFlag("p1", "Last drum", KIT, "crew");
    const merged = await add("s1", "sea tonic", { shop: "Farm shop", amount: "20 L", note: "For the trees" });
    await add("s1", "sea tonic", { shop: "Farm shop", amount: "20 L", note: "For the trees" });
    await add("s2", "Gloves");
    expect(merged).toMatchObject({ productId: "p1", shop: "Farm shop", amount: "20 L", note: "Last drum / For the trees" });
    expect(await names()).toEqual(["Sea tonic: needed", "Gloves: needed"]);
    expect((await stock.listStock()).flags.map((flag) => flag.productName)).toEqual(["Sea tonic"]);
  });

  it("puts what was bought on the count once, and takes it off again when put back", async () => {
    await add("s1", "Sea tonic");
    await mark("s1", "bought", 20);
    await mark("s1", "bought", 20);
    expect(await onHand()).toBe(23);
    expect((await (await store()).readShopping()).rows[0]).toMatchObject({ status: "arrived", closedByName: "Lou" });
    await mark("s1", "needed");
    expect(await onHand()).toBe(3);
    await mark("s1", "bought", 10);
    expect(await onHand()).toBe(13);
  });

  it("leaves a product uncounted again after a wrong tick", async () => {
    await (await import("./stock-store")).setStock("p1", { onHand: null, lowAt: null }, KIT);
    await add("s1", "Sea tonic");
    await mark("s1", "bought", 20);
    expect(await onHand()).toBe(20);
    await mark("s1", "needed");
    expect(await onHand()).toBeNull();
  });

  it("waits when ordered, goes off when removed, and a late order does not undo buying", async () => {
    await add("s1", "Gloves"); await add("s2", "Staples");
    await mark("s1", "ordered"); await mark("s2", "removed");
    expect(await names()).toEqual(["Gloves: ordered"]);
    await mark("s1", "bought"); await mark("s1", "ordered"); await mark("s1", "removed");
    expect(await names()).toEqual(["Gloves: arrived"]);
    expect(await mark("nope", "bought")).toBe(false);
  });

  it("changes an open thing only", async () => {
    await add("s1", "Gloves", { shop: "Farm shop" });
    const { changeShopping } = await store();
    expect(await changeShopping("s1", { name: "Long gloves", neededBy: "2027-01-05", shop: "" })).toMatchObject({ productName: "Long gloves", neededBy: "2027-01-05", shop: "" });
    await mark("s1", "bought");
    expect(await changeShopping("s1", { name: "Hat" })).toBeNull();
  });
});
