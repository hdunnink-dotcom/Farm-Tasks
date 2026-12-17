import express from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { aucklandDate, defaultSprayRules } from "@workspace/planner-rules";

const state = vi.hoisted(() => ({
  requireMember: vi.fn(),
  isMaster: vi.fn(),
  findTask: vi.fn(),
  store: {
    getProducts: vi.fn(), saveProducts: vi.fn(), getRules: vi.fn(), saveRules: vi.fn(), getBlocks: vi.fn(), saveBlocks: vi.fn(),
    recentRecords: vi.fn(), storeRecord: vi.fn(), findRecord: vi.fn(), listRecords: vi.fn(), claimForSending: vi.fn(),
    finishSending: vi.fn(), markNotApplied: vi.fn(),
  },
  sheet: { readRegister: vi.fn(), appendDiaryRows: vi.fn(), writeCopperRows: vi.fn() },
}));

vi.mock("../lib/farm-access", () => ({ requireMember: state.requireMember, isMaster: state.isMaster }));
vi.mock("../lib/farm-sheet", () => ({ findSheetTask: state.findTask }));
vi.mock("../lib/spray-store", () => state.store);
vi.mock("../lib/spray-sheet", () => state.sheet);

import router from "./spray";

async function request(method: "GET" | "PUT" | "POST", path: string, body?: unknown) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.log = { error: vi.fn(), warn: vi.fn() } as unknown as typeof req.log;
    next();
  });
  app.use(router);
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("no port");
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}${path}`, {
      method,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : null };
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

const KIT = { clerkId: "kit", displayName: "Kit", role: "worker", status: "active" };
const HARNOLD = { clerkId: "harnold", displayName: "Harnold", role: "master", status: "active" };
const TODAY = aucklandDate(new Date());
const nordox = { id: "p-nordox", name: "Nordox 75WG", unit: "kg", tags: ["copper"], approved: true, approvalNote: "Farmlands 2925", copperFraction: 0.75, hidden: false, source: "register" };
const recordInput = {
  taskId: "j7", date: TODAY,
  blocks: [{ placeId: "stone", name: "Stonefruit block", litres: 25, crop: "", areaHa: null }],
  products: [{ productId: "p-nordox", name: "Nordox 75WG", amount: 90, unit: "g", batch: "B1" }],
  tankLitres: 25, tanks: 1, weather: "Fine", equipment: "Knapsack", warnings: [], checkedWithHarnold: false,
};
const stored = {
  ...recordInput, id: "r1", taskTitle: "Copper on the stonefruit", operatorId: "kit", operatorName: "Kit",
  products: [{ ...recordInput.products[0], tags: ["copper"], copperFraction: 0.75 }],
  status: "waiting", target: "", justification: "", sentAt: null, sentByName: "", createdAt: "2026-12-17T01:00:00.000Z",
};

beforeEach(() => {
  vi.clearAllMocks();
  state.isMaster.mockImplementation((member: { role: string }) => member.role === "master");
  state.requireMember.mockResolvedValue(KIT);
  state.findTask.mockResolvedValue({ id: "j7", task: "Copper on the stonefruit", assigneeIds: ["kit"] });
  state.store.getProducts.mockResolvedValue([nordox]);
  state.store.getRules.mockResolvedValue(defaultSprayRules());
  state.store.getBlocks.mockResolvedValue([{ placeId: "stone", crop: "Stonefruit", areaHa: 0.041 }]);
  state.store.recentRecords.mockResolvedValue([{ ...stored, status: "sent" }]);
  state.store.saveProducts.mockImplementation(async (list: unknown) => list);
  state.store.saveRules.mockImplementation(async (list: unknown) => list);
  state.store.storeRecord.mockResolvedValue(stored);
  state.store.findRecord.mockResolvedValue(stored);
  state.store.listRecords.mockResolvedValue([stored]);
  state.store.finishSending.mockImplementation(async (id: string, values: Record<string, unknown>) => ({ ...stored, ...values }));
  state.store.markNotApplied.mockResolvedValue({ ...stored, status: "not-applied" });
  state.sheet.appendDiaryRows.mockResolvedValue(undefined);
  state.sheet.writeCopperRows.mockResolvedValue(undefined);
});

describe("GET /spray/setup", () => {
  it("gives any member the stock list, rules, recent sprays and block details", async () => {
    const response = await request("GET", "/spray/setup");
    expect(response.status).toBe(200);
    expect(response.body.products[0].name).toBe("Nordox 75WG");
    expect(response.body.rules.length).toBeGreaterThan(5);
    expect(response.body.recent).toEqual([{ date: TODAY, placeIds: ["stone"], tags: ["copper"] }]);
    expect(response.body.blocks).toEqual([{ placeId: "stone", crop: "Stonefruit", areaHa: 0.041 }]);
  });
});

describe("stock list and rules", () => {
  it("lets only Harnold change them", async () => {
    expect((await request("PUT", "/spray/products", { products: [nordox] })).status).toBe(403);
    expect((await request("PUT", "/spray/rules", { rules: defaultSprayRules() })).status).toBe(403);
    expect((await request("POST", "/spray/products/import")).status).toBe(403);
    state.requireMember.mockResolvedValue(HARNOLD);
    expect((await request("PUT", "/spray/products", { products: [nordox] })).status).toBe(200);
    expect(state.store.saveProducts).toHaveBeenCalledWith([expect.objectContaining({ name: "Nordox 75WG" })]);
    expect((await request("PUT", "/spray/rules", { rules: defaultSprayRules() })).status).toBe(200);
    expect(state.store.saveRules).toHaveBeenCalled();
  });

  it("loads the stock list from the input register", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    state.sheet.readRegister.mockResolvedValue([
      ["Nordox 75WG", "Farmlands", "750 g/kg copper", "Restricted - copper", "", "", "90 g / 100 L", "", "Farmlands 2925"],
      ["Biomarinus Fish Hydrolysate", "Biomarinus NZ", "Fish", "Biological - biostimulant", "", "", "1 L / 100 L", "", "Bio Marinus 5252"],
    ]);
    const response = await request("POST", "/spray/products/import");
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ added: 1, updated: 1 });
    expect(response.body.products.map((p: { name: string }) => p.name)).toEqual(["Nordox 75WG", "Biomarinus Fish Hydrolysate"]);
  });
});

describe("PUT /spray/records/:id", () => {
  it("stores the worker's record with them as operator and the product tags from stock", async () => {
    const response = await request("PUT", "/spray/records/r1", recordInput);
    expect(response.status).toBe(200);
    expect(state.store.storeRecord).toHaveBeenCalledWith("r1", expect.objectContaining({
      taskId: "j7", taskTitle: "Copper on the stonefruit", operatorId: "kit", operatorName: "Kit",
      products: [expect.objectContaining({ name: "Nordox 75WG", tags: ["copper"], copperFraction: 0.75 })],
    }));
  });

  it("refuses a missing job, a day still to come, and someone else's record id", async () => {
    state.findTask.mockResolvedValueOnce(undefined);
    expect((await request("PUT", "/spray/records/r1", recordInput)).status).toBe(404);
    expect((await request("PUT", "/spray/records/r1", { ...recordInput, date: "2999-01-01" })).status).toBe(400);
    state.store.storeRecord.mockResolvedValueOnce({ ...stored, operatorId: "lou" });
    expect((await request("PUT", "/spray/records/r1", recordInput)).status).toBe(409);
  });
});

describe("Harnold's BioGro check", () => {
  const send = { blocks: [{ placeId: "stone", name: "Stonefruit block", litres: 25, crop: "Stonefruit", areaHa: 0.041 }], target: "Shot hole", justification: "Leaf fall", weather: "Fine" };

  it("is Harnold's only", async () => {
    expect((await request("GET", "/spray/records?status=waiting")).status).toBe(403);
    expect((await request("POST", "/spray/records/r1/send", send)).status).toBe(403);
    expect((await request("POST", "/spray/records/r1/not-applied")).status).toBe(403);
  });

  it("sends a waiting record to the diary and copper load once, and remembers the block", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    state.store.claimForSending.mockResolvedValue(stored);
    const response = await request("POST", "/spray/records/r1/send", send);
    expect(response.status).toBe(200);
    expect(state.sheet.appendDiaryRows).toHaveBeenCalledWith([expect.arrayContaining(["APPLIED", TODAY, "Stonefruit block", "Stonefruit", "0.041 ha"])]);
    expect(state.sheet.writeCopperRows).toHaveBeenCalledWith([expect.arrayContaining(["Stonefruit block", "0.041", "Nordox 75WG", "0.0225", "0.75"])]);
    expect(state.store.finishSending).toHaveBeenCalledWith("r1", expect.objectContaining({ status: "sent", sentByName: "Harnold", target: "Shot hole" }));
    expect(state.store.saveBlocks).toHaveBeenCalledWith([{ placeId: "stone", crop: "Stonefruit", areaHa: 0.041 }]);
  });

  it("only remembers blocks that are on the places list", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    state.store.claimForSending.mockResolvedValue(stored);
    const blocks = [...send.blocks, { placeId: "", name: "Home block", litres: 10, crop: "Citrus", areaHa: 0.075 }];
    const response = await request("POST", "/spray/records/r1/send", { ...send, blocks });
    expect(response.status).toBe(200);
    expect(state.store.saveBlocks).toHaveBeenCalledWith([{ placeId: "stone", crop: "Stonefruit", areaHa: 0.041 }]);
  });

  it("does not write again for a record already sent", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    state.store.claimForSending.mockResolvedValue(null);
    state.store.findRecord.mockResolvedValue({ ...stored, status: "sent" });
    const response = await request("POST", "/spray/records/r1/send", send);
    expect(response.status).toBe(200);
    expect(response.body.status).toBe("sent");
    expect(state.sheet.appendDiaryRows).not.toHaveBeenCalled();
  });

  it("puts the record back to waiting when the diary can't be written", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    state.store.claimForSending.mockResolvedValue(stored);
    state.sheet.appendDiaryRows.mockRejectedValue(new Error("Sheets down"));
    const response = await request("POST", "/spray/records/r1/send", send);
    expect(response.status).toBe(502);
    expect(state.store.finishSending).toHaveBeenCalledWith("r1", expect.objectContaining({ status: "waiting" }));
    expect(state.sheet.writeCopperRows).not.toHaveBeenCalled();
  });

  it("says a record is still being sent, not that it is not applied", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    state.store.claimForSending.mockResolvedValue(null);
    state.store.findRecord.mockResolvedValue({ ...stored, status: "waiting" });
    const response = await request("POST", "/spray/records/r1/send", send);
    expect(response.status).toBe(409);
    expect(response.body.error).toBe("This record is being sent. Wait a minute and try again.");
    state.store.markNotApplied.mockResolvedValue(null);
    const marked = await request("POST", "/spray/records/r1/not-applied");
    expect(marked.status).toBe(409);
    expect(marked.body.error).toBe("This record is being sent. Wait a minute and try again.");
  });

  it("still writes the copper line when remembering the blocks fails", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    state.store.claimForSending.mockResolvedValue(stored);
    state.store.saveBlocks.mockRejectedValueOnce(new Error("DB blip"));
    const response = await request("POST", "/spray/records/r1/send", send);
    expect(response.status).toBe(200);
    expect(state.sheet.writeCopperRows).toHaveBeenCalled();
  });

  it("lists waiting records and marks one not applied", async () => {
    state.requireMember.mockResolvedValue(HARNOLD);
    const list = await request("GET", "/spray/records?status=waiting");
    expect(list.status).toBe(200);
    expect(state.store.listRecords).toHaveBeenCalledWith("waiting");
    expect(list.body.records[0].id).toBe("r1");
    const marked = await request("POST", "/spray/records/r1/not-applied");
    expect(marked.body.status).toBe("not-applied");
  });
});
