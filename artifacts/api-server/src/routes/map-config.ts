import { Router, type IRouter } from "express";
import { requireMember } from "../lib/farm-access";

const router: IRouter = Router();

/**
 * Settings the farm map needs in the browser. The LINZ Basemaps key is read
 * from the server environment so it never sits in the code. Only signed-in
 * farm members can ask for it.
 */
router.get("/map/config", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  const key = process.env.LINZ_BASEMAPS_API_KEY?.trim();
  res.setHeader("Cache-Control", "private, no-store");
  res.json({ linzApiKey: key ? key : null });
});

export default router;
