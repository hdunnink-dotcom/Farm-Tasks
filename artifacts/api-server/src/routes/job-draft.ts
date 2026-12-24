import { Router, type IRouter } from "express";
import { DraftFarmJobBody, DraftFarmJobResponse } from "@workspace/api-zod";
import { isHarnold, isMaster, requireMember } from "../lib/farm-access";
import { draftFarm, draftJob } from "../lib/job-draft";

const router: IRouter = Router();

/** Any member can have a job filled in; saving it follows the usual rules, so crew jobs still wait for Harnold. */
router.post("/tasks/draft", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  const body = DraftFarmJobBody.safeParse(req.body);
  const text = body.success ? body.data.text.trim() : "";
  if (!body.success || !text) { res.status(400).json({ error: "Say what needs doing first, up to 1000 letters." }); return; }
  try {
    const farm = await draftFarm(isMaster(member) ? undefined : member.clerkId, isMaster(member) && !isHarnold(member));
    const earlier = body.data.question ? { question: body.data.question, answer: body.data.answer?.trim() ?? "" } : undefined;
    const { draft: { steps, ...job }, ...rest } = await draftJob(text, farm, earlier);
    res.json(DraftFarmJobResponse.parse({
      ...rest,
      draft: { ...job, subtasks: steps.map((title, index) => ({ id: `step-${index}`, title, done: false })) },
    }));
  } catch (error) {
    req.log.error({ err: error }, "Could not fill in a job");
    res.status(502).json({ error: "Could not fill in the job. Try again, or fill it in yourself." });
  }
});

export default router;
