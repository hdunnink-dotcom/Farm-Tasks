import express, { Router, type IRouter } from "express";
import { CreatePlaceBody, ImportPlacesBody, UpdatePlaceBody } from "@workspace/api-zod";
import { diffPlaceImport, normalisePlaceGroup } from "@workspace/planner-rules";
import { isMaster, requireMember } from "../lib/farm-access";
import { applyPlaceImport, createPlace, listPlaces, updatePlace } from "../lib/places";

const router: IRouter = Router();
const HARNOLD_ONLY = "Only Harnold can change places.";
// Atlas shape imports are larger than any other request. Read only after the sign-in check.
const importBody = express.json({ limit: "10mb" });

router.get("/places", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  try {
    const all = req.query.all === "true" && isMaster(member);
    // Shapes are heavy and the pickers only need the point, so they come only on request.
    const shapes = req.query.shapes === "true";
    const places = (await listPlaces()).map((place) => (shapes ? place : { ...place, geometry: null }));
    res.set("Cache-Control", "private, no-store");
    res.json(all ? places : places.filter((place) => !place.hidden));
  } catch (error) {
    req.log.error({ err: error }, "Could not list places");
    res.status(502).json({ error: "Could not load the places list." });
  }
});

router.post("/places", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  if (!isMaster(member)) { res.status(403).json({ error: HARNOLD_ONLY }); return; }
  const body = CreatePlaceBody.safeParse(req.body);
  if (!body.success || !body.data.name.trim()) { res.status(400).json({ error: "A place needs a name." }); return; }
  try {
    const place = await createPlace({ ...body.data, name: body.data.name.trim(), group: normalisePlaceGroup(body.data.group), source: "manual" });
    res.status(201).json(place);
  } catch (error) {
    req.log.error({ err: error }, "Could not add place");
    res.status(502).json({ error: "Could not add the place." });
  }
});

router.patch("/places/:placeId", async (req, res): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  if (!isMaster(member)) { res.status(403).json({ error: HARNOLD_ONLY }); return; }
  const body = UpdatePlaceBody.safeParse(req.body);
  if (!body.success || (body.data.name !== undefined && !body.data.name.trim())) {
    res.status(400).json({ error: "A place needs a name." });
    return;
  }
  const changes = {
    ...body.data,
    ...(body.data.hidden !== undefined ? { hiddenReason: body.data.hidden ? "harnold" : "" } : {}),
  };
  try {
    const place = await updatePlace(req.params.placeId, changes);
    if (!place) { res.status(404).json({ error: "Place not found." }); return; }
    res.json(place);
  } catch (error) {
    req.log.error({ err: error }, "Could not update place");
    res.status(502).json({ error: "Could not change the place." });
  }
});

/** Loads places from Atlas. Shows the changes and saves nothing unless dryRun is "false". */
router.post("/places/import", async (req, res, next): Promise<void> => {
  const member = await requireMember(req, res);
  if (!member) return;
  if (!isMaster(member)) { res.status(403).json({ error: HARNOLD_ONLY }); return; }
  next();
}, importBody, async (req, res): Promise<void> => {
  const body = ImportPlacesBody.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Send a list of places." }); return; }
  if (body.data.places.some((place) => !place.atlasRef?.trim() || !place.name.trim())) {
    res.status(400).json({ error: "Each place from Atlas needs an atlasRef." });
    return;
  }
  const save = req.query.dryRun === "false";
  try {
    const diff = diffPlaceImport(await listPlaces(), body.data.places);
    const { linkedJobs } = save ? await applyPlaceImport(diff) : { linkedJobs: 0 };
    res.json({
      saved: save,
      added: diff.added.map((input) => input.name),
      renamed: diff.renamed.map(({ place, input }) => `${place.name} > ${input.name}`),
      restored: diff.restored.map(({ input }) => input.name),
      updated: diff.updated.map(({ input }) => input.name),
      hidden: diff.hidden.map((place) => place.name),
      unchanged: diff.unchanged.map((place) => place.name),
      linkedJobs,
    });
  } catch (error) {
    req.log.error({ err: error }, "Could not import places");
    res.status(502).json({ error: "Could not load the places from Atlas." });
  }
});

export default router;
