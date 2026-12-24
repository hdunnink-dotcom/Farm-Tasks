import express, { Router, type IRouter } from "express";
import { LoadMapLayersBody } from "@workspace/api-zod";
import { compareLayers, getFarmMap, saveFarmMap } from "../lib/farm-map";
import { isHarnold, requireMember } from "../lib/farm-access";

const router: IRouter = Router();
// Shapes are larger than any other request. Read only after the sign-in check.
const shapesBody = express.json({ limit: "10mb" });

router.get("/map/layers", async (req, res): Promise<void> => {
  if (!await requireMember(req, res)) return;
  try {
    // The browser keeps its copy and only asks whether it changed.
    res.set("Cache-Control", "private, no-cache");
    res.json(await getFarmMap());
  } catch (error) {
    req.log.error({ err: error }, "Could not load the map shapes");
    res.status(502).json({ error: "Could not load the map shapes." });
  }
});

router.post("/map/layers", async (req, res, next): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  if (!isHarnold(member)) { res.status(403).json({ error: "Only Harnold can change the map." }); return; }
  next();
}, shapesBody, async (req, res): Promise<void> => {
  const body = LoadMapLayersBody.safeParse(req.body);
  const atlasLink = body.success ? body.data.atlasLink?.trim() : undefined;
  if (!body.success || (atlasLink && !/^https:\/\/[^\s]+$/.test(atlasLink))) { res.status(400).json({ error: "That isn't a map file from Atlas." }); return; }
  const save = req.query.dryRun === "false";
  try {
    const current = await getFarmMap();
    const { layers, changes } = compareLayers(current.layers, body.data.layers ?? {});
    if (save) await saveFarmMap(layers, atlasLink ?? current.atlasLink);
    res.json({ saved: save, layers: changes });
  } catch (error) {
    req.log.error({ err: error }, "Could not load the map file");
    res.status(502).json({ error: "Could not load the map file." });
  }
});

export default router;
