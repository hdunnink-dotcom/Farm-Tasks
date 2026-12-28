import { Router, type IRouter, type Request, type Response } from "express";
import { AddPlantMarkBody, AddTrapCheckBody, ListPlantingsResponse, ListTrapsResponse, SaveTrapBody, SetReleaseRoundBody } from "@workspace/api-zod";
import { aucklandDate } from "@workspace/planner-rules";
import { isMaster, requireMember } from "../lib/farm-access";
import * as store from "../lib/field-log-store";

const router: IRouter = Router();
type Member = NonNullable<Awaited<ReturnType<typeof requireMember>>>;

const by = (member: Member) => ({ id: member.clerkId, name: member.displayName });
/** A real day that isn't still to come, by the farm's clock. */
const isPast = (day: string) => !Number.isNaN(Date.parse(day)) && new Date(day).toISOString().startsWith(day) && day <= aucklandDate(new Date());
const bad = (res: Response, error: string) => { res.status(400).json({ error }); };

/** Runs a route for a member, or only for managers, and says plainly when it went wrong. */
function forMember(work: (req: Request<Record<string, string>>, res: Response, member: Member) => Promise<unknown>, failed: string, managersOnly = false) {
  return async (req: Request<Record<string, string>>, res: Response): Promise<void> => {
    const member = await requireMember(req, res);
    if (!member) return;
    if (managersOnly && !isMaster(member)) { res.status(403).json({ error: "Only a manager can do this." }); return; }
    try {
      res.set("Cache-Control", "no-store");
      await work(req, res, member);
      if (!res.headersSent) res.status(204).end();
    } catch (error) {
      req.log.error({ err: error }, failed);
      res.status(502).json({ error: failed });
    }
  };
}

router.get("/plantings", forMember(async (_req, res) => { res.json(ListPlantingsResponse.parse(await store.readPlantings())); }, "Could not load the plantings."));

router.put("/plantings/round", forMember(async (req, res) => {
  const body = SetReleaseRoundBody.safeParse(req.body);
  if (!body.success || !isPast(body.data.from)) return bad(res, "Pick a day up to today.");
  await store.setReleaseFrom(body.data.from);
}, "Could not save the round.", true));

router.put("/plantings/marks/:markId", forMember(async (req, res, member) => {
  const body = AddPlantMarkBody.safeParse(req.body);
  if (!body.success || !isPast(body.data.day)) return bad(res, "Pick a day up to today.");
  const { placeId, kind, day, note = "", taskId = "" } = body.data;
  await store.addPlantMark(req.params.markId!, { placeId, kind, day, note: note.trim(), taskId }, by(member));
}, "Could not save the planting area.", true));

router.delete("/plantings/marks/:markId", forMember(async (req) => { await store.removePlantMark(req.params.markId!); }, "Could not take that off.", true));

router.get("/traps", forMember(async (_req, res) => { res.json(ListTrapsResponse.parse({ traps: await store.readTraps() })); }, "Could not load the traps."));

router.put("/traps/:trapId", forMember(async (req, res) => {
  const body = SaveTrapBody.safeParse(req.body);
  const name = body.success ? body.data.name.trim() : "";
  if (!body.success || !name || !isPast(body.data.setDay)) return bad(res, "Give the trap a name or number, and how often to check it in whole days.");
  const { kind, latitude, longitude, everyDays, note = "", setDay } = body.data;
  await store.saveTrap(req.params.trapId!, { name, kind: kind.trim(), latitude, longitude, everyDays, note: note.trim(), setDay });
}, "Could not save the trap.", true));

router.delete("/traps/:trapId", forMember(async (req) => { await store.removeTrap(req.params.trapId!); }, "Could not take the trap away.", true));

router.put("/trap-checks/:checkId", forMember(async (req, res, member) => {
  const body = AddTrapCheckBody.safeParse(req.body);
  if (!body.success || !isPast(body.data.day)) return bad(res, "Pick a day up to today, and a number up to 999.");
  const { trapId, day, newBait = false, note = "" } = body.data;
  const caught = body.data.caught?.trim() ?? "";
  const saved = await store.addTrapCheck(req.params.checkId!, trapId, { day, caught, count: caught ? body.data.count || 1 : 0, newBait, note: note.trim() }, by(member));
  if (!saved) res.status(404).json({ error: "That trap is not on the map." });
}, "Could not save the trap check."));

router.delete("/trap-checks/:checkId", forMember(async (req, res, member) => {
  const check = await store.findTrapCheck(req.params.checkId!);
  if (!check) return;
  if (!isMaster(member) && check.byId !== member.clerkId) { res.status(403).json({ error: "You can only take off your own checks." }); return; }
  await store.removeTrapCheck(req.params.checkId!);
}, "Could not take the check off."));

export default router;
