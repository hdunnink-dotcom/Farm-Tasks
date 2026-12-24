import type { SheetTask } from "./farm-sheet";

export function taskAssignedTo(task: { assigneeIds?: string[]; assigneeId?: string }, memberId: string): boolean {
  return task.assigneeIds?.includes(memberId) === true || task.assigneeId === memberId;
}

/** Which jobs a worker sees: their own approved ones, and what they sent in themselves. */
export function workerSees(task: SheetTask, clerkId: string): boolean {
  return (task.reviewStatus === "approved" && taskAssignedTo(task, clerkId))
    || (task.reviewStatus !== "approved" && task.submittedById === clerkId);
}
