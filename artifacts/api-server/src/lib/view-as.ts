import type { NextFunction, Request, Response } from "express";
import { isPracticeCopy } from "./practice";

/** A manager's screen sends this while it shows the app the way one of the crew sees it. */
const VIEW_AS_HEADER = "x-farm-view-as";

/** Whose view is asked for, or null. Who may ask is checked in currentMember. */
export function viewAsId(req: Request): string | null {
  const raw = req.headers?.[VIEW_AS_HEADER];
  return (Array.isArray(raw) ? raw[0] : raw)?.trim() || null;
}

/** Looking changes nothing: in the real plan a change would carry the other person's name. */
export function lookOnly(req: Request, res: Response, next: NextFunction): void {
  if (!viewAsId(req) || isPracticeCopy() || req.method === "GET" || req.method === "HEAD") { next(); return; }
  res.status(403).json({ error: "You are only looking at someone else's view, so this was not saved. Go back to your own view first." });
}
