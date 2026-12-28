import app from "./app";
import { logger } from "./lib/logger";
import { CALENDAR_LINK_ON } from "@workspace/planner-rules";
import { startOrchardCalendarSchedule } from "./lib/orchard-calendar";
import { startClaudeTaskPlannerSchedule } from "./lib/claude-task-planner";
import { startDailyPlanSchedule } from "./lib/daily-plan";
import { isPracticeCopy, requirePracticeDatabase } from "./lib/practice";
import { sortOldWork } from "./lib/work-setup";
import { startTaskOutboxProcessor } from "./lib/task-outbox";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

if (isPracticeCopy()) {
  const { db } = await import("@workspace/db");
  await requirePracticeDatabase(db);
}

async function runMigrations(): Promise<void> {
  const migrationsFolder = process.env.MIGRATIONS_DIR?.trim();
  if (!migrationsFolder) return;
  const { migrate } = await import("drizzle-orm/node-postgres/migrator");
  const { db } = await import("@workspace/db");
  await migrate(db, { migrationsFolder });
  logger.info({ migrationsFolder }, "Database migrations applied");
}

await runMigrations();

/** The planner still works on the old names, so a failure here only waits for the next start. */
await sortOldWork().then(
  (result) => { if (result) logger.info(result, "Jobs and hours sorted into the new categories"); },
  (err) => logger.error({ err }, "Could not sort jobs into the new categories"),
);

app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");
  // Its copied queue of sheet changes belongs to the real app.
  if (isPracticeCopy()) return;
  // On hosts that scale to zero (Cloud Run) these timers are replaced by
  // Cloud Scheduler calling POST /api/internal/tick, so they can be switched off
  // to avoid a calendar sync and Claude scan on every cold start.
  if (process.env.FARM_IN_PROCESS_SCHEDULERS !== "false") {
    if (CALENDAR_LINK_ON) startOrchardCalendarSchedule();
    startClaudeTaskPlannerSchedule();
    startDailyPlanSchedule();
  }
  startTaskOutboxProcessor();
});
