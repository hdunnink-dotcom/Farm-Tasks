import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, farmMembers } from "@workspace/db";
import { GetRemindersResponse, RemoveReminderDeviceBody, SaveReminderDeviceBody, SaveReminderDeviceResponse } from "@workspace/api-zod";
import { firstName } from "@workspace/planner-rules";
import { isMaster, requireMember } from "../lib/farm-access";
import { isPracticeCopy, refusedInPractice } from "../lib/practice";
import { deviceCounts, knownPushService, pushPublicKey, pushTo, removeDevice, saveDevice } from "../lib/push";

const router: IRouter = Router();

/** The key a phone needs, and for a manager who has reminders on. */
router.get("/reminders", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  try {
    res.set("Cache-Control", "no-store");
    if (isPracticeCopy()) { res.json(GetRemindersResponse.parse({ publicKey: "", people: [] })); return; }
    const publicKey = await pushPublicKey();
    if (!isMaster(member)) { res.json(GetRemindersResponse.parse({ publicKey, people: [] })); return; }
    const [members, counts] = await Promise.all([db.select().from(farmMembers).where(eq(farmMembers.status, "active")), deviceCounts()]);
    const people = members.map((one) => ({ memberId: one.clerkId, name: one.displayName, devices: counts.get(one.clerkId) ?? 0 })).sort((a, b) => a.name.localeCompare(b.name));
    res.json(GetRemindersResponse.parse({ publicKey, people }));
  } catch (error) {
    req.log.error({ err: error }, "Could not load the reminders");
    res.status(502).json({ error: "Could not load the reminders." });
  }
});

/** Sends my reminders to this phone from now on. The first time it gets one straight away, so I can see it works. */
router.put("/reminders/device", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member || refusedInPractice(req, res)) return;
  const body = SaveReminderDeviceBody.safeParse(req.body);
  if (!body.success || !knownPushService(body.data.endpoint)) { res.status(400).json({ error: "This phone or browser can't get reminders." }); return; }
  try {
    await saveDevice(member.clerkId, body.data);
    const name = firstName(member.displayName);
    const reached = body.data.first ? await pushTo(member.clerkId, {
      title: `Reminders are on${name && `, ${name}`}`, body: "You get your jobs in the morning, and a nudge at 6 pm if your day is not finished.", url: "/?day=today", tag: "welcome",
    }) : 0;
    res.json(SaveReminderDeviceResponse.parse({ sent: reached > 0 }));
  } catch (error) {
    req.log.error({ err: error }, "Could not turn reminders on");
    res.status(502).json({ error: "Could not turn reminders on." });
  }
});

router.post("/reminders/device/remove", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  const body = RemoveReminderDeviceBody.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Say which phone." }); return; }
  try {
    await removeDevice(body.data.endpoint);
    res.status(204).end();
  } catch (error) {
    req.log.error({ err: error }, "Could not turn reminders off");
    res.status(502).json({ error: "Could not turn reminders off." });
  }
});

export default router;
