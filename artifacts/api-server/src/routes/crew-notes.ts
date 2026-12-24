import { Router, type IRouter } from "express";
import { AddCrewNoteBody, AddCrewNoteResponse, ListNewCrewNotesResponse } from "@workspace/api-zod";
import { markCrewNoteSeen, newCrewNotes, noteTime, saveCrewNote } from "../lib/crew-notes";
import { isMaster, requireMember } from "../lib/farm-access";
import { findSheetTask } from "../lib/farm-sheet";
import { resolveTaskId } from "../lib/task-id-param";
import { workerSees } from "../lib/task-access";

const router: IRouter = Router();
router.param("taskId", resolveTaskId);

/** Anyone can leave a note on a job they can see; spray jobs are on everyone's Sprays page. */
router.post("/tasks/:taskId/notes", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  const body = AddCrewNoteBody.safeParse(req.body);
  const text = body.success ? body.data.text.trim() : "";
  if (!body.success || !text) { res.status(400).json({ error: "Write a note first, up to 2000 letters." }); return; }
  try {
    const task = await findSheetTask(req.params.taskId);
    const sprayJob = task?.reviewStatus === "approved" && (task.mix?.length ?? 0) > 0;
    if (!task || !(isMaster(member) || sprayJob || workerSees(task, member.clerkId))) { res.status(404).json({ error: "Job not found." }); return; }
    const note = await saveCrewNote({
      id: body.data.id, taskId: task.id, taskTitle: task.task, memberId: member.clerkId, memberName: member.displayName ?? "",
      text, writtenAt: noteTime(body.data.writtenAt, new Date()), seen: isMaster(member),
    });
    if (!note) { res.status(409).json({ error: "That note could not be saved. Write it again." }); return; }
    res.json(AddCrewNoteResponse.parse(note));
  } catch (error) {
    req.log.error({ err: error }, "Could not save a crew note");
    res.status(502).json({ error: "Could not save the note." });
  }
});

router.get("/tasks/notes/new", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  if (!isMaster(member)) { res.status(403).json({ error: "Only Harnold checks new notes." }); return; }
  try {
    res.set("Cache-Control", "no-store");
    res.json(ListNewCrewNotesResponse.parse({ notes: await newCrewNotes() }));
  } catch (error) {
    req.log.error({ err: error }, "Could not list new crew notes");
    res.status(502).json({ error: "Could not load the new notes." });
  }
});

router.post("/tasks/notes/:noteId/seen", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  if (!isMaster(member)) { res.status(403).json({ error: "Only Harnold checks new notes." }); return; }
  try {
    if (!(await markCrewNoteSeen(req.params.noteId))) { res.status(404).json({ error: "Note not found." }); return; }
    res.status(204).end();
  } catch (error) {
    req.log.error({ err: error }, "Could not mark a crew note as seen");
    res.status(502).json({ error: "Could not save that." });
  }
});

export default router;
