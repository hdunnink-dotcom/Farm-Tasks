import { Router, type IRouter } from "express";
import {
  ApplySavedMixResponse, ListSavedMixesResponse, SaveSavedMixBody, SaveSavedMixResponse,
  GetSprayRecordPrefillResponse, GetSpraySetupResponse, GetSprayWeatherResponse, ImportSprayProductsResponse, ListSprayRecordsQueryParams, ListSprayRecordsResponse, MarkSprayRecordNotAppliedResponse,
  SaveSprayRecordBody, SaveSprayRecordResponse, SendSprayRecordBody, SendSprayRecordResponse, SetSprayProductsBody, SetSprayProductsResponse,
  SetSprayRulesBody, SetSprayRulesResponse,
} from "@workspace/api-zod";
import { aucklandDate, usedFromRecord, type SprayRule } from "@workspace/planner-rules";
import { isMaster, requireMember } from "../lib/farm-access";
import { findSheetTask, listSheetTasks, updateSheetTask } from "../lib/farm-sheet";
import { copperRowsFor, diaryRowsFor, normalizeMix, productsFromRegister, ratesFromInputs, recentFromRecords, sameMix, type MixLine } from "../lib/spray-records";
import { dayWeather } from "../lib/day-weather";
import { prefillRecord } from "../lib/spray-prefill";
import * as sheet from "../lib/spray-sheet";
import * as store from "../lib/spray-store";
import { syncStockSheet } from "../lib/stock-sync";
import * as stock from "../lib/stock-store";

const router: IRouter = Router();
const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** A real day up to today. */
const isPastDay = (date: string) => DATE.test(date) && !Number.isNaN(Date.parse(date)) && date <= aucklandDate(new Date());
/** Gap rules look back this far. */
const RECENT_DAYS = 30;

function daysBefore(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day - days)).toISOString().slice(0, 10);
}

type Member = NonNullable<Awaited<ReturnType<typeof requireMember>>>;
function harnoldOnly(member: Member, res: { status: (code: number) => { json: (body: unknown) => void } }, what: string): boolean {
  if (isMaster(member)) return true;
  res.status(403).json({ error: `Only Harnold can ${what}.` });
  return false;
}

router.get("/spray/setup", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  try {
    const [products, rules, recent, blocks] = await Promise.all([
      store.getProducts(), store.getRules(), store.recentRecords(daysBefore(aucklandDate(new Date()), RECENT_DAYS)), store.getBlocks(),
    ]);
    res.set("Cache-Control", "no-store");
    res.json(GetSpraySetupResponse.parse({ products, rules, recent: recentFromRecords(recent), blocks }));
  } catch (error) {
    req.log.error({ err: error }, "Could not load the spray setup");
    res.status(502).json({ error: "Could not load the stock list and rules." });
  }
});

router.put("/spray/products", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member || !harnoldOnly(member, res, "change the stock list")) return;
  const body = SetSprayProductsBody.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "The stock list is not complete." }); return; }
  try {
    const products = await store.saveProducts(body.data.products.map((product) => ({ ...product, source: "manual" })));
    res.json(SetSprayProductsResponse.parse({ products }));
  } catch (error) {
    req.log.error({ err: error }, "Could not save the stock list");
    res.status(502).json({ error: "Could not save the stock list." });
  }
});

router.post("/spray/products/import", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member || !harnoldOnly(member, res, "load the stock list")) return;
  try {
    const [register, inputs, current] = await Promise.all([sheet.readRegister(), sheet.readInputs(), store.getProducts()]);
    const merged = productsFromRegister(register, current);
    const products = await store.saveProducts(ratesFromInputs(inputs, merged.products));
    res.json(ImportSprayProductsResponse.parse({ added: merged.added, updated: merged.updated, products }));
  } catch (error) {
    req.log.error({ err: error }, "Could not load the input register");
    res.status(502).json({ error: "Could not read the input register in the Master sheet." });
  }
});

router.put("/spray/rules", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member || !harnoldOnly(member, res, "change the mixing rules")) return;
  const body = SetSprayRulesBody.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Each rule needs a message." }); return; }
  try {
    const rules = await store.saveRules(body.data.rules as SprayRule[]);
    res.json(SetSprayRulesResponse.parse({ rules }));
  } catch (error) {
    req.log.error({ err: error }, "Could not save the rules");
    res.status(502).json({ error: "Could not save the rules." });
  }
});

router.put("/spray/records/:recordId", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  const body = SaveSprayRecordBody.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "The record needs at least one block and one product." }); return; }
  const input = body.data;
  if (!isPastDay(input.date)) { res.status(400).json({ error: "Give the day sprayed, not a day still to come." }); return; }
  try {
    const task = await findSheetTask(input.taskId);
    if (!task) { res.status(404).json({ error: "Job not found." }); return; }
    const stock = new Map((await store.getProducts()).map((product) => [product.id, product]));
    const products = input.products.map((product) => {
      const known = stock.get(product.productId);
      return { ...product, batch: product.batch.trim(), tags: known?.tags ?? [], copperFraction: known?.copperFraction ?? null };
    });
    const saved = await store.storeRecord(req.params.recordId, {
      taskId: task.id, taskTitle: task.task, date: input.date, operatorId: member.clerkId, operatorName: member.displayName,
      blocks: input.blocks, products, tankLitres: input.tankLitres, tanks: input.tanks, weather: input.weather.trim(),
      equipment: input.equipment.trim(), warnings: input.warnings, checkedWithHarnold: input.checkedWithHarnold,
    });
    if (saved.operatorId !== member.clerkId) { res.status(409).json({ error: "That record belongs to someone else." }); return; }
    res.json(SaveSprayRecordResponse.parse(saved));
  } catch (error) {
    req.log.error({ err: error }, "Could not save the BioGro record");
    res.status(502).json({ error: "Could not save the BioGro record." });
  }
});

router.get("/spray/records", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member || !harnoldOnly(member, res, "see the BioGro check")) return;
  const query = ListSprayRecordsQueryParams.safeParse(req.query);
  if (!query.success) { res.status(400).json({ error: "Unknown status." }); return; }
  try {
    res.set("Cache-Control", "no-store");
    res.json(ListSprayRecordsResponse.parse({ records: await store.listRecords(query.data.status) }));
  } catch (error) {
    req.log.error({ err: error }, "Could not list BioGro records");
    res.status(502).json({ error: "Could not load the BioGro check." });
  }
});

/** A record another send has claimed and not finished. */
const BEING_SENT = "This record is being sent. Wait a minute and try again.";

router.get("/spray/records/:recordId/prefill", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member || !harnoldOnly(member, res, "see the BioGro check")) return;
  try {
    const record = await store.findRecord(req.params.recordId);
    if (!record) { res.status(404).json({ error: "Record not found." }); return; }
    const [facts, sent, task] = await Promise.all([store.getBlockFacts(), store.listRecords("sent"), findSheetTask(record.taskId)]);
    const plannedDates = task?.scheduledDates?.length ? task.scheduledDates : task?.calendarStart ? [task.calendarStart.slice(0, 10)] : [];
    res.set("Cache-Control", "no-store");
    res.json(GetSprayRecordPrefillResponse.parse({ ...prefillRecord(record, facts, sent), plannedDates }));
  } catch (error) {
    req.log.error({ err: error }, "Could not fill in the BioGro record");
    res.status(502).json({ error: "Could not fill in the record." });
  }
});

router.get("/spray/weather", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member || !harnoldOnly(member, res, "see the BioGro check")) return;
  const date = String(req.query.date ?? "");
  if (!isPastDay(date)) { res.status(400).json({ error: "Give the day sprayed, not a day still to come." }); return; }
  let weather = "";
  try {
    weather = await dayWeather(date);
  } catch (error) {
    req.log.error({ err: error }, "Could not get the weather for a BioGro record");
  }
  res.json(GetSprayWeatherResponse.parse({ weather }));
});

router.post("/spray/records/:recordId/send", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member || !harnoldOnly(member, res, "send records to the BioGro diary")) return;
  const body = SendSprayRecordBody.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Each block needs its litres." }); return; }
  const { date } = body.data;
  if (date !== undefined && !isPastDay(date)) { res.status(400).json({ error: "Give the day sprayed, not a day still to come." }); return; }
  const { recordId } = req.params;
  try {
    const claimed = await store.claimForSending(recordId);
    if (!claimed) {
      const current = await store.findRecord(recordId);
      if (!current) { res.status(404).json({ error: "Record not found." }); return; }
      if (current.status === "sent") { res.json(SendSprayRecordResponse.parse(current)); return; }
      res.status(409).json({ error: current.status === "waiting" ? BEING_SENT : "This record is marked not applied." });
      return;
    }
    const ready = { ...claimed, ...body.data, date: date ?? claimed.date, weather: body.data.weather.trim(), target: body.data.target.trim(), justification: body.data.justification.trim() };
    try {
      await sheet.appendDiaryRows(diaryRowsFor(ready));
    } catch (error) {
      await store.finishSending(recordId, { status: "waiting" });
      throw error;
    }
    const sent = await store.finishSending(recordId, {
      status: "sent", date: ready.date, sentByName: member.displayName, target: ready.target, justification: ready.justification, weather: ready.weather, blocks: ready.blocks,
    });
    // What was sprayed comes off stock. The record is sent whether or not this works.
    try {
      await stock.takeOff(usedFromRecord(ready), "sprayed", { taskId: ready.taskId, recordId }, { id: member.clerkId, name: member.displayName });
      syncStockSheet(req.log);
    } catch (error) {
      req.log.error({ err: error }, "Could not take the sprayed amounts off stock");
    }
    try {
      await sheet.writeCopperRows(copperRowsFor(ready));
    } catch (error) {
      req.log.error({ err: error }, "Could not write the copper load");
      res.status(502).json({ error: "The diary line is in, but the copper load line could not be written. Add it on the copper load tab by hand." });
      return;
    } finally {
      // Crop and area for next time; the record is sent whether or not this works.
      await Promise.resolve()
        .then(() => store.saveBlocks(ready.blocks.filter((block) => block.placeId).map((block) => ({ placeId: block.placeId, crop: block.crop, areaHa: block.areaHa, trees: block.trees }))))
        .catch((error: unknown) => req.log.error({ err: error }, "Could not remember the block details"));
    }
    res.json(SendSprayRecordResponse.parse(sent));
  } catch (error) {
    req.log.error({ err: error }, "Could not send the BioGro record");
    res.status(502).json({ error: "Could not write to the BioGro diary. Try again in a minute." });
  }
});

router.post("/spray/records/:recordId/not-applied", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member || !harnoldOnly(member, res, "change BioGro records")) return;
  try {
    const record = await store.markNotApplied(req.params.recordId);
    if (!record) {
      const current = await store.findRecord(req.params.recordId);
      if (!current) { res.status(404).json({ error: "Record not found." }); return; }
      res.status(409).json({ error: current.status === "waiting" ? BEING_SENT : "This record has already gone to the diary." });
      return;
    }
    res.json(MarkSprayRecordNotAppliedResponse.parse(record));
  } catch (error) {
    req.log.error({ err: error }, "Could not change the BioGro record");
    res.status(502).json({ error: "Could not change the record." });
  }
});

/** Open jobs made from this mix whose own mix is different. */
async function jobsToUpdate(mixId: string, items: MixLine[]) {
  return (await listSheetTasks()).filter((task) => !task.done && task.mixId === mixId && !sameMix(task.mix ?? [], items));
}

router.get("/spray/mixes", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  try {
    res.set("Cache-Control", "no-store");
    res.json(ListSavedMixesResponse.parse({ mixes: await store.listMixes() }));
  } catch (error) {
    req.log.error({ err: error }, "Could not list the saved mixes");
    res.status(502).json({ error: "Could not load the saved mixes." });
  }
});

router.put("/spray/mixes/:mixId", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member || !harnoldOnly(member, res, "save mixes")) return;
  const body = SaveSavedMixBody.safeParse(req.body);
  const name = body.success ? body.data.name.trim() : "";
  const items = body.success ? normalizeMix(body.data.items as MixLine[]) ?? [] : [];
  if (!body.success || !name || !items.length) { res.status(400).json({ error: "A mix needs a name and at least one product." }); return; }
  try {
    const mix = await store.saveMix(req.params.mixId, { name, notes: body.data.notes.trim(), items });
    const openJobs = (await jobsToUpdate(mix.id, mix.items)).length;
    res.json(SaveSavedMixResponse.parse({ mix, openJobs }));
  } catch (error) {
    req.log.error({ err: error }, "Could not save the mix");
    res.status(502).json({ error: "Could not save the mix." });
  }
});

router.post("/spray/mixes/:mixId/apply", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member || !harnoldOnly(member, res, "update jobs from a mix")) return;
  try {
    const mix = await store.findMix(req.params.mixId);
    if (!mix) { res.status(404).json({ error: "That mix is gone." }); return; }
    const jobs = await jobsToUpdate(mix.id, mix.items);
    for (const job of jobs) await updateSheetTask(job.id, { mix: mix.items });
    res.json(ApplySavedMixResponse.parse({ updated: jobs.length }));
  } catch (error) {
    req.log.error({ err: error }, "Could not update the jobs from the mix");
    res.status(502).json({ error: "Could not update the jobs. Some may have changed: check them and try again." });
  }
});

router.delete("/spray/mixes/:mixId", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member || !harnoldOnly(member, res, "delete mixes")) return;
  try {
    await store.deleteMix(req.params.mixId);
    res.status(204).end();
  } catch (error) {
    req.log.error({ err: error }, "Could not delete the mix");
    res.status(502).json({ error: "Could not delete the mix." });
  }
});

export default router;
