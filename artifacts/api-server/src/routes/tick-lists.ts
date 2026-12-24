import { Router, type IRouter, type Request, type Response } from "express";
import { ListTickListsResponse, SaveTickListBody, SetTickBody } from "@workspace/api-zod";
import type { FarmMember } from "@workspace/db";
import { noteTime } from "../lib/crew-notes";
import { isHarnold, requireMember } from "../lib/farm-access";
import { deleteTickList, listTickLists, saveTickList, setTick } from "../lib/tick-lists";

const router: IRouter = Router();
const LIST_ID = /^[\w-]{8,80}$/;

async function requireHarnold(req: Request, res: Response): Promise<FarmMember | null> {
  const member = await requireMember(req, res);
  if (!member || isHarnold(member)) return member;
  res.status(403).json({ error: "Only Harnold can change the lists." });
  return null;
}

router.get("/lists", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  try {
    res.set("Cache-Control", "no-store");
    res.json(ListTickListsResponse.parse({ lists: await listTickLists(member.clerkId, isHarnold(member)) }));
  } catch (error) {
    req.log.error({ err: error }, "Could not load the lists");
    res.status(502).json({ error: "Could not load the lists." });
  }
});

router.put("/lists/:listId", async (req, res): Promise<void> => {
  if (!(await requireHarnold(req, res))) return;
  const body = SaveTickListBody.safeParse(req.body);
  const lines = body.success ? body.data.lines.map((line) => line.trim()).filter(Boolean) : [];
  if (!LIST_ID.test(req.params.listId) || !body.success || !body.data.name.trim() || !lines.length) {
    res.status(400).json({ error: "Give the list a name and at least one line, up to 60 lines of 200 letters." });
    return;
  }
  try {
    await saveTickList(req.params.listId, { ...body.data, name: body.data.name.trim(), lines });
    res.status(204).end();
  } catch (error) {
    req.log.error({ err: error }, "Could not save a list");
    res.status(502).json({ error: "Could not save the list." });
  }
});

router.delete("/lists/:listId", async (req, res): Promise<void> => {
  if (!(await requireHarnold(req, res))) return;
  try {
    await deleteTickList(req.params.listId);
    res.status(204).end();
  } catch (error) {
    req.log.error({ err: error }, "Could not remove a list");
    res.status(502).json({ error: "Could not remove the list." });
  }
});

router.put("/lists/:listId/lines/:lineId/tick", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  const body = SetTickBody.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Could not read the tick." }); return; }
  try {
    const { period, done, at } = body.data;
    const result = await setTick({
      listId: req.params.listId, lineId: req.params.lineId, period, done, memberId: member.clerkId, memberName: member.displayName ?? "", at: noteTime(at, new Date()),
    }, isHarnold(member));
    if (result === "saved") { res.status(204).end(); return; }
    if (result === "gone") { res.status(410).json({ error: "That line is no longer on the list." }); return; }
    if (result === "notYours") { res.status(403).json({ error: "This list is not yours." }); return; }
    res.status(409).json({ error: "That list has already started again." });
  } catch (error) {
    req.log.error({ err: error }, "Could not save a tick");
    res.status(502).json({ error: "Could not save the tick." });
  }
});

export default router;
