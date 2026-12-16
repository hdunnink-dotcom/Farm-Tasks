# Flexible planner, server side (Phase 1a) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tasks carry a do-by date, estimated hours, a fixed-date lock and a weather need. Workers can move their own jobs within rules. Every worker move is recorded for Harnold, who can mark it seen or undo it.

**Architecture:** New nullable/defaulted columns on `farm_tasks` plus one new table `farm_task_moves`, through a drizzle migration. The PATCH `/tasks/:taskId` route lets workers change `scheduledDates` only after a pure rules check (`lib/task-move-rules.ts`), then records the move. Three manager endpoints list moves, mark them seen and undo them. The task response carries the latest unseen move for the "Moved by Otto" badge. No UI in this plan. Screens are Phase 1b.

**Tech Stack:** Express, drizzle-orm (node-postgres), Orval (OpenAPI to zod and react-query), vitest.

**Spec:** `docs/plans/2026-12-planner-and-hours-plan.md` (Phase 1), test page `.claude-prototype/farm-plan-test.html`.

## Global Constraints

- Branch `claude/admiring-pasteur-n2vo2t`. Never merge or push to main. A push to main deploys and runs migrations.
- Public repo: no pay rates, keys or personal details in code, tests or commits.
- All dates are Pacific/Auckland `YYYY-MM-DD` keys.
- New fields are optional on input and backward compatible. Older phones that never send them must keep working.
- Manager means `isMaster(member)`. Worker means any other active member.
- Error text is plain NZ English, no dashes.
- Notifications by email or phone are out of scope. Harnold hasn't chosen a channel. The "Needs you" list (moves endpoint) is the notification for now.

## Review Focus

1. A worker's phone sends `scheduledDates` unchanged along with a tick or a note (older builds do this). Expect no move recorded and no error.
2. A worker moves one day of a multi-day job (for example day 3 of 8). Expect it allowed when every new day passes the rules, with one move recorded showing the old and new date lists.
3. A worker tries to add or drop days instead of moving them. Expect 403: "Ask Harnold to add or remove days."
4. Harnold undoes a move after the task has changed again. Expect 409, with nothing overwritten.
5. A task with no do-by date. Expect any day from today onwards allowed, never a past day.

---

### Task 1: Schema, migration and API fields

**Files:**
- Modify: `lib/db/src/schema/farm-tasks.ts`
- Create: `lib/db/drizzle/0001_*.sql` and update `lib/db/drizzle/meta/*`, generated
- Modify: `lib/api-spec/openapi.yaml` (FarmTask, TaskInput, new TaskMove, TaskMoveList)
- Regenerate: `lib/api-zod`, `lib/api-client-react` (`pnpm --filter ./lib/api-spec run codegen`)
- Modify: `artifacts/api-server/src/lib/farm-sheet.ts` (`SheetTask`), `artifacts/api-server/src/lib/task-repository.ts` (`rowToTask`, `values`)
- Test: `artifacts/api-server/src/lib/task-repository.test.ts` (create)

**Interfaces:**
- Produces, on `farm_tasks`:
  - `do_by text not null default ''`
  - `estimated_hours text` (nullable decimal string, like latitude)
  - `fixed_date boolean not null default false`
  - `weather_need text not null default ''`
- Produces the table `farm_task_moves` with these columns:
  - `id text pk`, `task_id text not null`, `task_title text not null`
  - `moved_by_id text not null`, `moved_by_name text not null`
  - `from_dates jsonb string[] not null`, `to_dates jsonb string[] not null`
  - `created_at timestamptz default now`, `seen_at timestamptz null`, `undone_at timestamptz null`
  - It has an index on `(task_id)`.
- Produces on `SheetTask`:
  - `doBy?: string`
  - `estimatedHours?: number | null`
  - `fixedDate?: boolean`
  - `weatherNeed?: "" | "dry" | "calm" | "evening"`
- OpenAPI `FarmTask` and `TaskInput` gain the same four. `doBy` uses the date pattern or `""`. `estimatedHours` is a number from 0.25 to 24, or null. `weatherNeed` is the enum `["", dry, calm, evening]`.
- `FarmTask` also gains `pendingMove`, which is `TaskMove` or null.
- `TaskMove` has these fields: `{ id, taskId, taskTitle, movedById, movedByName, fromDates: string[], toDates: string[], createdAt, seenAt: string|null, undoneAt: string|null }`.

- [ ] **Step 1: Write the failing test** `task-repository.test.ts`. Export `rowToTask` and `values` for test (named exports `taskFromRow`, `taskRowValues`). Test cases:
  - `taskFromRow` maps `estimated_hours "2.5"` to `2.5` and null to null.
  - `taskRowValues({task:"x", doBy:"2027-01-14", estimatedHours: 3, fixedDate: true, weatherNeed: "dry"}, "id1")` gives `{doBy:"2027-01-14", estimatedHours:"3", fixedDate:true, weatherNeed:"dry"}`.
  - The defaults are `""`, `null`, `false` and `""`.
  - Mock `@workspace/db` as in `routes/tasks-review.test.ts`.
- [ ] **Step 2: Run** `cd artifacts/api-server && npx vitest run src/lib/task-repository.test.ts`. Expect FAIL: the exports are missing.
- [ ] **Step 3: Implement** the schema columns and table, the `SheetTask` fields, and the mapping in `rowToTask` and `values`. Keep the old names as internal aliases.
- [ ] **Step 4: Generate the migration.** Run `cd lib/db && DATABASE_URL=postgres://x@localhost/x npx drizzle-kit generate --name flexible_planner`. Read the SQL. It must hold only the 4 `ALTER TABLE ... ADD COLUMN` statements with the defaults above, plus `CREATE TABLE farm_task_moves` and its index. No drops.
- [ ] **Step 5: Update openapi.yaml, run codegen,** and confirm `pnpm run typecheck:libs` shows no new errors (one known @types/node error in integrations-anthropic-ai).
- [ ] **Step 6: Run** the new test and `src/routes/tasks-*.test.ts`. Expect PASS.
- [ ] **Step 7: Commit** "Tasks: do-by date, estimated hours, fixed date, weather need; task moves table".

### Task 2: Move rules

**Files:**
- Create: `artifacts/api-server/src/lib/task-move-rules.ts`
- Test: `artifacts/api-server/src/lib/task-move-rules.test.ts`

**Interfaces:**
- Produces: `checkWorkerMove(task: Pick<SheetTask,"fixedDate"|"source"|"doBy"|"recurrence"|"reviewStatus">, fromDates: string[], toDates: string[], today: string): { ok: true; changed: boolean } | { ok: false; status: 403 | 400; error: string }`
- Produces: `sameDates(a: string[], b: string[]): boolean`. It sorts and de-duplicates before comparing.

- [ ] **Step 1: Write failing tests.** Each case lists its input, the result and any error text. The task in each case is approved, Manual, not fixed and has no do-by, unless the case says otherwise.

  | Input | Result | Error text |
  |---|---|---|
  | Same dates, in a different order | `{ok:true, changed:false}` | |
  | `fixedDate:true` | 403 | "This job has a fixed date. Ask Harnold to move it." |
  | `source:"Google Calendar"` | 403 | Same text as `fixedDate:true` |
  | `reviewStatus:"pending"` | 403 | "Harnold has to check this job before it can move." |
  | 2 dates in, 3 dates out | 403 | "Ask Harnold to add or remove days." |
  | A new date before `today` | 400 | "Pick today or a later day." |
  | `doBy:"2026-12-23"`, moved to `2026-12-24` | 400 | "This job must be done by 2026-12-23." |
  | Moved to exactly the do-by date | `{ok:true, changed:true}` | |
  | `recurrence:"weekly"`, one date to another date | Allowed | |
  | No do-by, moved to `2027-03-01` | Allowed | |

- [ ] **Step 2: Run.** Expect FAIL.
- [ ] **Step 3: Implement.** Check in the order the table lists. When the dates are unchanged, return `{ok:true, changed:false}` before any other check.
- [ ] **Step 4: Run.** Expect PASS.
- [ ] **Step 5: Commit** "Move rules for workers".

### Task 3: Worker moves through PATCH, recorded for Harnold

**Files:**
- Modify: `artifacts/api-server/src/routes/tasks.ts` (worker `input` branch near line 567, `withAttachments`)
- Modify: `artifacts/api-server/src/lib/task-repository.ts` (move functions)
- Modify: `artifacts/api-server/src/lib/farm-sheet.ts`. Re-export the move functions so routes keep importing from one place. Tests mock it.
- Test: `artifacts/api-server/src/routes/tasks-worker-move.test.ts` (create; harness copied from `tasks-review.test.ts`)

**Interfaces:**
- Consumes: `checkWorkerMove`, `sameDates` (Task 2).
- Produces in task-repository and farm-sheet:
  - `recordTaskMove(input: { taskId: string; taskTitle: string; movedById: string; movedByName: string; fromDates: string[]; toDates: string[] }): Promise<TaskMoveRecord>`
  - `listTaskMoves(filter: { unseenOnly: boolean; taskIds?: string[] }): Promise<TaskMoveRecord[]>`
  - `markTaskMoveSeen(id: string): Promise<TaskMoveRecord | null>`
  - `markTaskMoveUndone(id: string): Promise<TaskMoveRecord | null>`
  - `TaskMoveRecord` has the same shape as the OpenAPI `TaskMove`, with ISO strings.
- Worker PATCH behaviour:
  - When the body has `scheduledDates` and `sameDates(existing, incoming)` is false, run `checkWorkerMove` with today's Auckland date. On failure, return the status and error.
  - On success, include `scheduledDates`, and `calendarStart` set to the first date, in the worker `input`. After a successful update, call `recordTaskMove`.
  - When `changed` is false, ignore the dates as today.
- `withAttachments` adds `pendingMove`: the newest move for the task with `seenAt === null && undoneAt === null`, or null. Fetch it once per call with `listTaskMoves({unseenOnly:true, taskIds})`.

- [ ] **Step 1: Write failing route tests:**
  - A worker assigned to the task moves it from `2026-12-17` to `2026-12-22` (today faked as `2026-12-16`). Expect 200, `updateSheetTask` called with `scheduledDates:["2026-12-22"]` and `recordTaskMove` called once with from and to.
  - A worker sends the same dates plus `done:true`. Expect 200 and `recordTaskMove` not called.
  - A worker moves a `fixedDate` task. Expect 403 with the Task 2 text and no update.
  - A worker moves day 3 of `["2027-01-05","2027-01-06","2027-01-07"]` to `2027-01-12`. Expect 200 with to-dates `["2027-01-05","2027-01-06","2027-01-12"]`.
  - A worker who isn't assigned to the task. Expect the existing 403.
  - A manager PATCHes dates. Expect `recordTaskMove` not called.
  - The GET list includes `pendingMove` for a task that has an unseen move.
- [ ] **Step 2: Run.** Expect FAIL.
- [ ] **Step 3: Implement** the repository functions (insert and select on `farm_task_moves`, id `move-${Date.now().toString(36)}-${random}`), the farm-sheet re-exports and the route changes.
- [ ] **Step 4: Run** the new tests and all `src/routes/tasks-*.test.ts`. Expect PASS.
- [ ] **Step 5: Commit** "Workers can move their own jobs within the rules; each move is recorded".

### Task 4: Harnold's moves list, seen and undo

**Files:**
- Modify: `artifacts/api-server/src/routes/tasks.ts` (three routes, registered before `/tasks/:taskId` routes)
- Modify: `lib/api-spec/openapi.yaml` (paths; regenerate)
- Test: `artifacts/api-server/src/routes/tasks-moves.test.ts`

**Interfaces:**
- `GET /tasks/moves?unseen=true` returns `TaskMoveList { moves: TaskMove[], unseenCount: number }`. Master only, otherwise 403 "Only Harnold can see moves."
- `POST /tasks/moves/:moveId/seen` returns `TaskMove`. Master only, 404 if unknown.
- `POST /tasks/moves/:moveId/undo` returns `FarmTask`. Master only.
  - If the task's current dates `sameDates(toDates)`, update the task with `scheduledDates: fromDates`, `calendarStart: fromDates[0] ?? ""`, then `markTaskMoveUndone`.
  - Otherwise return 409: "This job changed after the move. Check it and move it by hand."

- [ ] **Step 1: Write failing tests:**
  - A worker gets 403 on all three routes.
  - The list returns unseen moves, newest first, with the count.
  - Seen sets `seenAt`.
  - Undo restores `fromDates` and calls `updateSheetTask` with them.
  - Undo after the dates changed gives 409 and no update.
  - Undo of an already undone move gives 409 "Already moved back."
- [ ] **Step 2: Run.** Expect FAIL.
- [ ] **Step 3: Implement** the routes and the OpenAPI paths (`listTaskMoves`, `markTaskMoveSeen`, `undoTaskMove` operationIds), then regenerate.
- [ ] **Step 4: Run** all api-server task tests and `pnpm run typecheck:libs`. Expect PASS, with no new type errors in the changed files.
- [ ] **Step 5: Commit** "Needs you: list worker moves, mark seen, move back".

### Task 5: Manager sets the new fields; bot and MCP pass them through

**Files:**
- Modify: `artifacts/api-server/src/lib/task-input-normalization.ts` (accept and normalise the 4 fields)
- Modify: `artifacts/api-server/src/lib/planner-tools.ts`, if it builds task input for the MCP connector (add optional `doBy`, `estimatedHours`, `fixedDate`, `weatherNeed`)
- Test: `artifacts/api-server/src/lib/task-input-normalization.test.ts` (extend)

- [ ] **Step 1: Write failing tests** for normalisation:
  - `estimatedHours` is rounded to 0.25. Values of 0 or below, or over 24, give the error "Hours must be between 0.25 and 24."
  - `doBy` is trimmed. An invalid date gives the error "Do-by must be a date."
  - `weatherNeed` outside the enum is rejected.
  - Workers' PATCH ignores these fields: a test in `tasks-worker-move.test.ts` checks that `updateSheetTask` input has no `fixedDate`.
- [ ] **Step 2: Run.** Expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** all api-server tests that ran green at the start. Expect PASS.
- [ ] **Step 5: Commit** "Manager and planner tools can set do-by, hours, fixed date and weather need".

## Not in this plan (Phase 1b, next plan)

The week, month and phone screens, drag and drop, load bars, the move sheet with warnings, pin "I'm on it" with steps, and the Needs you screen. These are built on the endpoints above, after Harnold decides on PR #9 (map) and PR #8.
