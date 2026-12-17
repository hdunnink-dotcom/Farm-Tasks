import { Router, type IRouter } from "express";
import { ListTaskPinsResponse, PinMyTaskBody, PinMyTaskResponse } from "@workspace/api-zod";
import { isMaster, requireMember } from "../lib/farm-access";
import { findSheetTask, listSheetTasks, type SheetTask } from "../lib/farm-sheet";
import { clearPin, listPins, setPin, type TaskPinRecord } from "../lib/task-pins";

const router: IRouter = Router();

function assignedTo(task: Pick<SheetTask, "assigneeId" | "assigneeIds">, memberId: string): boolean {
  return task.assigneeIds?.includes(memberId) === true || task.assigneeId === memberId;
}

function withSteps(pin: TaskPinRecord, task: Pick<SheetTask, "task" | "subtasks"> | undefined) {
  const steps = task?.subtasks ?? [];
  return { ...pin, taskTitle: task?.task ?? "", stepsDone: steps.filter((step) => step.done).length, stepsTotal: steps.length };
}

router.get("/pins", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  try {
    const [pins, tasks] = await Promise.all([listPins(), listSheetTasks()]);
    const byId = new Map(tasks.map((task) => [task.id, task]));
    res.set("Cache-Control", "no-store");
    res.json(ListTaskPinsResponse.parse(pins.filter((pin) => byId.has(pin.taskId)).map((pin) => withSteps(pin, byId.get(pin.taskId)))));
  } catch (error) {
    req.log.error({ err: error }, "Could not list pins");
    res.status(502).json({ error: "Could not load who is on what." });
  }
});

router.put("/pins/me", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  const body = PinMyTaskBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Pick a job to pin." });
    return;
  }
  try {
    const task = await findSheetTask(body.data.taskId);
    if (!task) {
      res.status(404).json({ error: "Job not found." });
      return;
    }
    if (!isMaster(member) && !assignedTo(task, member.clerkId)) {
      res.status(403).json({ error: "You can only pin your own jobs." });
      return;
    }
    // A job I started with Doing it now waits for Harnold but I am already on it.
    const myWaitingJob = task.reviewStatus === "pending" && task.submittedById === member.clerkId;
    if (task.done || (task.reviewStatus === "pending" && !myWaitingJob) || task.reviewStatus === "rejected") {
      res.status(400).json({ error: "This job can't be pinned." });
      return;
    }
    const pin = await setPin(member.clerkId, member.displayName ?? "", task.id);
    res.json(PinMyTaskResponse.parse(withSteps(pin, task)));
  } catch (error) {
    req.log.error({ err: error }, "Could not pin the job");
    res.status(502).json({ error: "Could not pin the job." });
  }
});

router.delete("/pins/me", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  try {
    await clearPin(member.clerkId);
    res.status(204).end();
  } catch (error) {
    req.log.error({ err: error }, "Could not unpin");
    res.status(502).json({ error: "Could not take the pin off." });
  }
});

export default router;
