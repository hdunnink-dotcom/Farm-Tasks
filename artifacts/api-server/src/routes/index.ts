import { Router, type IRouter } from "express";
import healthRouter from "./health";
import tasksRouter from "./tasks";
import attachmentsRouter from "./attachments";
import calendarRouter from "./calendar";
import teamRouter from "./team";
import assistantRouter from "./assistant";
import dailyPlanRouter from "./daily-plan";
import farmSettingsRouter from "./farm-settings";
import weatherRouter from "./weather";
import farmMapRouter from "./farm-map";
import crewNotesRouter from "./crew-notes";
import jobDraftRouter from "./job-draft";
import pinsRouter from "./pins";
import hoursRouter from "./hours";
import monthsRouter from "./months";
import tickListsRouter from "./tick-lists";
import sprayRouter from "./spray";
import stockRouter from "./stock";
import placesRouter from "./places";
import googleConnectionRouter from "./google-connection";
import internalRouter from "./internal";

const router: IRouter = Router();

router.use(healthRouter);
router.use(tasksRouter);
router.use(attachmentsRouter);
router.use(calendarRouter);
router.use(teamRouter);
router.use(assistantRouter);
router.use(dailyPlanRouter);
router.use(farmSettingsRouter);
router.use(weatherRouter);
router.use(farmMapRouter);
router.use(crewNotesRouter);
router.use(jobDraftRouter);
router.use(pinsRouter);
// Before the hours routes, whose /hours/:memberId/:taskId would take these paths.
router.use(monthsRouter);
router.use(tickListsRouter);
router.use(hoursRouter);
router.use(sprayRouter);
router.use(stockRouter);
router.use(placesRouter);
router.use(googleConnectionRouter);
router.use(internalRouter);

export default router;
