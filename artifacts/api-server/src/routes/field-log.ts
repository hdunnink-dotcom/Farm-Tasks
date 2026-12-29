import { Router, type IRouter, type Request, type Response } from "express";
import { AddPlantMarkBody, AddTrapCheckBody, ListFieldNewsResponse, GetPlantingPlanResponse, ListPlantingsResponse, ListTrapsResponse, SaveTrapBody, SetReleaseRoundBody } from "@workspace/api-zod";
import { aucklandDate } from "@workspace/planner-rules";
import { isHarnold, isMaster, requireMember } from "../lib/farm-access";
import * as store from "../lib/field-log-store";
import { readPlantingPlan } from "../lib/planting-sheet";

const router: IRouter = Router();
type Member = NonNullable<Awaited<ReturnType<typeof requireMember>>>;

const by = (member: Member) => ({ id: member.clerkId, name: member.displayName });
/** A real day that isn't still to come, by the farm's clock. */
const isPast = (day: string) => !Number.isNaN(Date.parse(day)) && new Date(day).toISOString().startsWith(day) && day <= aucklandDate(new Date());
const bad = (res: Response, error: string) => { res.status(400).json({ error }); };

/** The crew may change only what they put on the map themselves. */
const mayChange = (member: Member, item: { byId: string }) => isMaster(member) || item.byId === member.clerkId;
const refuse = (res: Response, error: string) => { res.status(403).json({ error }); };

/** Runs a route for a member, or only for some, and says plainly when it went wrong. */
function forMember(work: (req: Request<Record<string, string>>, res: Response, member: Member) => Promise<unknown>, failed: string, only: (member: Member) => boolean = () => true) {
  return async (req: Request<Record<string, string>>, res: Response): Promise<void> => {
    const member = await requireMember(req, res);
    if (!member) return;
    if (!only(member)) return refuse(res, "Only a manager can do this.");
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

router.get("/plantings/plan", forMember(async (_req, res, member) => {
  const plan = await readPlantingPlan();
  res.json(GetPlantingPlanResponse.parse(isMaster(member) ? plan : { ...plan, link: "" }));
}, "Could not load the planting plan."));

router.put("/plantings/round", forMember(async (req, res) => {
  const body = SetReleaseRoundBody.safeParse(req.body);
  if (!body.success || !isPast(body.data.from)) return bad(res, "Pick a day up to today.");
  await store.setReleaseFrom(body.data.from);
}, "Could not save the round.", isMaster));

router.put("/plantings/marks/:markId", forMember(async (req, res, member) => {
  const body = AddPlantMarkBody.safeParse(req.body);
  if (!body.success || !isPast(body.data.day)) return bad(res, "Pick a day up to today.");
  const { placeId, kind, day, note = "", taskId = "" } = body.data;
  const counts = kind === "planted" || kind === "partPlanted" ? body.data.counts ?? [] : [];
  await store.addPlantMark(req.params.markId!, { placeId, kind, day, note: note.trim(), taskId, counts }, by(member));
  if (!isHarnold(member)) await store.tellTick(req.params.markId!, by(member));
}, "Could not save the planting area."));

router.delete("/plantings/marks/:markId", forMember(async (req, res, member) => {
  const id = req.params.markId!;
  const mark = await store.findPlantMark(id);
  if (!mark) return;
  if (!mayChange(member, mark)) return refuse(res, "You can only take off your own ticks.");
  await (isHarnold(member) ? store.markFieldNewsSeen(id) : store.tellTickGone(id, by(member)));
  await store.removePlantMark(id);
}, "Could not take that off."));

router.get("/traps", forMember(async (_req, res) => { res.json(ListTrapsResponse.parse({ traps: await store.readTraps() })); }, "Could not load the traps."));

router.put("/traps/:trapId", forMember(async (req, res, member) => {
  const body = SaveTrapBody.safeParse(req.body);
  const name = body.success ? body.data.name.trim() : "";
  if (!body.success || !name || !isPast(body.data.setDay)) return bad(res, "Give the trap a name or number, and how often to check it in whole days.");
  const { kind, latitude, longitude, everyDays, note = "", setDay } = body.data;
  const id = req.params.trapId!;
  const known = await store.findTrap(id);
  if (known && !mayChange(member, known)) return refuse(res, "You can only change traps you set yourself.");
  await store.saveTrap(id, { name, kind: kind.trim(), latitude, longitude, everyDays, note: note.trim(), setDay }, by(member));
  if (!isHarnold(member)) await store.tellTrap(id, by(member));
}, "Could not save the trap."));

router.delete("/traps/:trapId", forMember(async (req, res, member) => {
  const id = req.params.trapId!;
  const trap = await store.findTrap(id);
  if (!trap) return;
  if (!mayChange(member, trap)) return refuse(res, "You can only take away traps you set yourself.");
  await (isHarnold(member) ? store.markFieldNewsSeen(id) : store.tellTrapGone(id, by(member)));
  await store.removeTrap(id);
}, "Could not take the trap away."));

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
  if (!mayChange(member, check)) return refuse(res, "You can only take off your own checks.");
  await store.removeTrapCheck(req.params.checkId!);
}, "Could not take the check off."));

router.get("/field-news", forMember(async (_req, res) => { res.json(ListFieldNewsResponse.parse({ news: await store.readFieldNews() })); }, "Could not load the news from the map.", isHarnold));

router.post("/field-news/:newsId/seen", forMember(async (req) => { await store.markFieldNewsSeen(req.params.newsId!); }, "Could not mark it seen.", isHarnold));

export default router;
