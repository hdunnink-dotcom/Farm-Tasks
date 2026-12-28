import { Router, type IRouter } from "express";
import { AddShoppingBody, AddShoppingResponse, ChangeShoppingBody, ChangeShoppingResponse, ListShoppingResponse, MarkShoppingBody } from "@workspace/api-zod";
import { aucklandDate, maybeInput, neededDay } from "@workspace/planner-rules";
import { isMaster, mayShop, requireMember } from "../lib/farm-access";
import { listSheetTasks, type SheetTask } from "../lib/farm-sheet";
import * as store from "../lib/shopping-store";
import { syncStockSheet } from "../lib/stock-sync";
import { crewMayFind, workerSees } from "../lib/task-access";

const router: IRouter = Router();
type Member = NonNullable<Awaited<ReturnType<typeof requireMember>>>;

const GONE = "That is no longer on the shopping list.";
const by = (member: Member) => ({ id: member.clerkId, name: member.displayName });
const mayFind = (member: Member, task: SheetTask) => isMaster(member) || workerSees(task, member.clerkId) || crewMayFind(task);
const jobDays = (task: SheetTask) => (task.scheduledDates?.length ? task.scheduledDates : [String(task.calendarStart ?? "").slice(0, 10)]).filter(Boolean);

/** The list as this member sees it: names of jobs they may not find are left out. */
async function shown(rows: store.ShoppingRow[], member: Member) {
  const tasks = rows.some((row) => row.taskId) ? await listSheetTasks() : [];
  const today = aucklandDate(new Date());
  return rows.map((row) => {
    const task = row.taskId ? tasks.find((item) => item.id === row.taskId) : undefined;
    return {
      id: row.id, name: row.productName, amount: row.amount, shop: row.shop, neededBy: row.neededBy,
      by: neededDay(row.neededBy, task ? jobDays(task) : [], today), note: row.note,
      status: row.status === "arrived" ? "bought" : row.status, productId: row.unit ? row.productId : "", unit: row.unit ?? "",
      checkPortal: row.unit ? !row.approved : maybeInput(row.productName),
      taskId: task && mayFind(member, task) ? task.id : "", taskName: task && mayFind(member, task) ? task.task : "",
      addedByName: row.source === "count" ? "Low count" : row.raisedByName, mine: row.raisedById === member.clerkId,
      orderedAt: row.orderedAt?.toISOString() ?? null, boughtAt: row.status === "arrived" ? row.closedAt?.toISOString() ?? null : null, boughtByName: row.closedByName,
    };
  });
}

router.get("/shopping", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  try {
    const { rows, shops } = await store.readShopping();
    res.set("Cache-Control", "no-store");
    res.json(ListShoppingResponse.parse({ items: await shown(rows, member), shops, canShop: mayShop(member) }));
  } catch (error) {
    req.log.error({ err: error }, "Could not load the shopping list");
    res.status(502).json({ error: "Could not load the shopping list." });
  }
});

router.post("/shopping", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  const body = AddShoppingBody.safeParse(req.body);
  if (!body.success || !body.data.name.trim()) { res.status(400).json({ error: "Say what to buy, up to 120 letters." }); return; }
  try {
    if (body.data.taskId) {
      const task = (await listSheetTasks()).find((item) => item.id === body.data.taskId);
      if (!task || !mayFind(member, task)) { res.status(404).json({ error: "Job not found." }); return; }
    }
    const row = await store.addShopping(body.data, by(member));
    res.json(AddShoppingResponse.parse((await shown([row], member))[0]));
  } catch (error) {
    req.log.error({ err: error }, "Could not add to the shopping list");
    res.status(502).json({ error: "Could not add it to the shopping list." });
  }
});

router.patch("/shopping/:itemId", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  const body = ChangeShoppingBody.safeParse(req.body);
  if (!body.success || body.data.name?.trim() === "") { res.status(400).json({ error: "Say what to buy, up to 120 letters." }); return; }
  try {
    const current = await store.findShopping(req.params.itemId);
    if (current && !mayShop(member) && current.raisedById !== member.clerkId) { res.status(403).json({ error: "You can only change what you added yourself." }); return; }
    const row = current && await store.changeShopping(req.params.itemId, body.data);
    if (!row) { res.status(410).json({ error: GONE }); return; }
    res.json(ChangeShoppingResponse.parse((await shown([row], member))[0]));
  } catch (error) {
    req.log.error({ err: error }, "Could not change the shopping list");
    res.status(502).json({ error: "Could not change the shopping list." });
  }
});

router.post("/shopping/:itemId/mark", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  const body = MarkShoppingBody.safeParse(req.body);
  const at = body.success && body.data.at ? new Date(body.data.at) : new Date();
  if (!body.success || Number.isNaN(at.getTime())) { res.status(400).json({ error: "The amount is a number, 0 or more." }); return; }
  try {
    const current = await store.findShopping(req.params.itemId);
    const own = body.data.status === "removed" && current?.raisedById === member.clerkId;
    if (!mayShop(member) && !own) { res.status(403).json({ error: "Only the people who do the shopping can tick things off." }); return; }
    const now = new Date();
    const done = current && await store.markShopping(req.params.itemId, { status: body.data.status, stockAmount: body.data.stockAmount ?? null, at: at > now ? now : at }, by(member));
    if (!done) { res.status(410).json({ error: GONE }); return; }
    if (current.productId && body.data.status !== "removed") syncStockSheet(req.log);
    res.status(204).end();
  } catch (error) {
    req.log.error({ err: error }, "Could not tick off the shopping list");
    res.status(502).json({ error: "Could not save that on the shopping list." });
  }
});

export default router;
