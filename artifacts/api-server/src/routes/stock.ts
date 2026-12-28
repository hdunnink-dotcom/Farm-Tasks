import { Router, type IRouter } from "express";
import {
  CloseStockFlagResponse, FlagStockLowBody, FlagStockLowResponse, ListStockResponse, MarkStockArrivedBody, MarkStockArrivedResponse,
  MarkStockOrderedResponse, SetStockBody, SetStockResponse, UseStockBody, UseStockResponse,
} from "@workspace/api-zod";
import { isMaster, mayShop, requireMember } from "../lib/farm-access";
import * as store from "../lib/stock-store";
import { syncStockSheet } from "../lib/stock-sync";

const router: IRouter = Router();

type Member = NonNullable<Awaited<ReturnType<typeof requireMember>>>;
type Res = { status: (code: number) => { json: (body: unknown) => void } };
const by = (member: Member): store.StockBy => ({ id: member.clerkId, name: member.displayName });

function harnoldOnly(member: Member, res: Res, what: string): boolean {
  if (isMaster(member)) return true;
  res.status(403).json({ error: `Only Harnold can ${what}.` });
  return false;
}

router.get("/stock", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  try {
    res.set("Cache-Control", "no-store");
    res.json(ListStockResponse.parse(await store.listStock()));
  } catch (error) {
    req.log.error({ err: error }, "Could not load stock");
    res.status(502).json({ error: "Could not load the stock." });
  }
});

router.post("/stock/use", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  const body = UseStockBody.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Add what was used, up to 20 lines." }); return; }
  try {
    await store.takeOff(body.data.items, "used", { taskId: body.data.taskId, recordId: "" }, by(member));
    syncStockSheet(req.log);
    res.json(UseStockResponse.parse(await store.listStock()));
  } catch (error) {
    req.log.error({ err: error }, "Could not take stock off");
    res.status(502).json({ error: "Could not save the stock used." });
  }
});

router.put("/stock/:productId", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member || !harnoldOnly(member, res, "change stock counts")) return;
  const body = SetStockBody.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Counts are numbers, 0 or more." }); return; }
  try {
    const found = await store.setStock(req.params.productId, { onHand: body.data.onHand ?? null, lowAt: body.data.lowAt ?? null }, by(member));
    if (!found) { res.status(404).json({ error: "That product is not on the stock list." }); return; }
    syncStockSheet(req.log);
    res.json(SetStockResponse.parse(await store.listStock()));
  } catch (error) {
    req.log.error({ err: error }, "Could not save the count");
    res.status(502).json({ error: "Could not save the count." });
  }
});

router.post("/stock/:productId/low", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  const body = FlagStockLowBody.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Keep the note to 300 characters." }); return; }
  try {
    const flag = await store.raiseFlag(req.params.productId, body.data.note, by(member), "crew");
    if (!flag) { res.status(404).json({ error: "That product is not on the stock list." }); return; }
    res.json(FlagStockLowResponse.parse(flag));
  } catch (error) {
    req.log.error({ err: error }, "Could not save running low");
    res.status(502).json({ error: "Could not tell Harnold. Try again." });
  }
});

const flagRoute = (action: "ordered" | "arrived" | "close", what: string, run: (flagId: string, member: Member, body: unknown) => Promise<boolean | "bad">) =>
  router.post(`/stock/flags/:flagId/${action}`, async (req, res): Promise<void> => {
    const member = await requireMember(req, res);
    if (!member || (!mayShop(member) && !harnoldOnly(member, res, what))) return;
    try {
      const done = await run(req.params.flagId, member, req.body);
      if (done === "bad") { res.status(400).json({ error: "The amount is a number, 0 or more." }); return; }
      if (!done) { res.status(404).json({ error: "That is no longer on the To order list." }); return; }
      if (action === "arrived") syncStockSheet(req.log);
      const list = await store.listStock();
      const parse = action === "ordered" ? MarkStockOrderedResponse : action === "arrived" ? MarkStockArrivedResponse : CloseStockFlagResponse;
      res.json(parse.parse(list));
    } catch (error) {
      req.log.error({ err: error }, "Could not change the To order list");
      res.status(502).json({ error: "Could not change the To order list." });
    }
  });

flagRoute("ordered", "mark orders", (flagId) => store.orderFlag(flagId));
flagRoute("arrived", "mark orders arrived", async (flagId, member, raw) => {
  const body = MarkStockArrivedBody.safeParse(raw);
  if (!body.success) return "bad";
  return store.arriveFlag(flagId, body.data.amount ?? null, by(member));
});
flagRoute("close", "change the To order list", (flagId) => store.closeFlag(flagId));

export default router;
