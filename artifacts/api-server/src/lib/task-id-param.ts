import type { NextFunction, Request, Response } from "express";
import { findSheetTask, listSheetTasks } from "./farm-sheet";

/**
 * Some imported calendar task IDs contain percent codes themselves (for
 * example "ics-https%3A%2F%2F..."). The web client puts IDs into the URL
 * without escaping, so Express decodes them into a different string. When the
 * decoded ID does not exist but the raw path segment does, use the raw one.
 */
function rawTaskIdSegment(originalUrl: string): string | undefined {
  return /\/tasks\/([^/?#]+)/.exec(originalUrl)?.[1];
}

function safeDecode(value: string): string {
  try { return decodeURIComponent(value); } catch { return value; }
}

/** Finds the job an id in a path means, however its escape codes arrived. */
export async function resolveTaskId(req: Request, _res: Response, next: NextFunction, value: string): Promise<void> {
  try {
    const raw = rawTaskIdSegment(req.originalUrl);
    // Only IDs that arrived with escape codes need resolving.
    if (raw && raw !== value && !(await findSheetTask(value))) {
      if (await findSheetTask(raw)) {
        req.params.taskId = raw;
      } else {
        // Proxies may normalise parts of the escaping (Google's front end turns
        // %40 into @), so compare fully decoded forms as a last resort.
        const match = (await listSheetTasks()).find((task) => task.id !== value && safeDecode(task.id) === value);
        if (match) req.params.taskId = match.id;
      }
    }
    next();
  } catch (error) {
    next(error);
  }
}
