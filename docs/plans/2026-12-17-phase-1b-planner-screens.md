# Phase 1b: planner screens Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Put the flexible planner (week, day and month views, drag with order, move sheet, pin, Needs you, full job card, places list and Where section) into the live Farm Tasks web app, which the crew also use on their phones.

**Architecture:** Three small server additions (day order, pins, places) on top of Phase 1a. One new shared package holds the planning rules so the server and the screens agree. The screens go into `artifacts/farm-planner-web` as a new `/plan` page plus a richer job card and form. Old Week and Crew plan pages stay until the new page does everything in "Keep from the current app".

**Tech Stack:** Express, Drizzle on Neon Postgres, OpenAPI with orval codegen, React with Vite, TanStack Query, wouter, MapLibre (from the map branch), vitest with Testing Library.

**Spec:** `docs/plans/2026-12-planner-and-hours-plan.md` (Phase 1, The job card, Keep from the current app, Locations list, Where section). The test page `.claude-prototype/farm-plan-test.html` is the working reference for layout and drag behaviour.

## Global Constraints

- Work on `claude/admiring-pasteur-n2vo2t`. Never push to main or merge. A push to main deploys and migrates.
- The repo is public: no place shapes, coordinates, pay rates or personal details in code, tests or fixtures. Test fixtures use made-up names and coordinates.
- Only the web app is deployed (Dockerfile builds `farm-planner-web` and `api-server`). The Expo app is out of scope.
- Dates are Pacific/Auckland calendar dates, `YYYY-MM-DD`. Use the server's `aucklandToday()` and a matching web helper, never the browser's UTC date.
- Load bars are out of 8 h per person per day. A job with no estimate counts as unknown and is shown as "?", not 0.
- Copy is plain NZ English, short. Messages from the spec are used word for word: "Drop here, no. N", "Moved to Thu 18. Undo", "Waiting for Harnold", "Checked by Harnold", "Moved by Otto", "I'm on it", "This job has a fixed date. Ask Harnold to move it.", "Harnold has to check this job before it can move.", "Pick today or a later day.", "This job must be done by YYYY-MM-DD.".
- New route exports used by `routes/tasks.ts` must also be added to every route test mock of `../lib/farm-sheet`, or live in a module those tests don't mock.
- Migrations: `cd lib/db && npx drizzle-kit generate --dialect postgresql --schema ./src/schema/index.ts --out ./drizzle --name <name>`.
- After an OpenAPI change: `pnpm --filter ./lib/api-spec run codegen`.
- Tests: `cd artifacts/api-server && DATABASE_URL=postgres://x:x@localhost:5432/x npx vitest run` (10 orchard-calendar tests need a real DB and fail; that is expected), `cd artifacts/farm-planner-web && npx vitest run`, and `pnpm run typecheck` at the root.

## Review Focus

- A job on two linked days dragged from one of them: only that day changes, the count stays the same, and the server accepts it (Task 1 and Task 6 tests).
- A move made offline that the server later refuses (for example the do-by passed): the queued change is dropped, the job snaps back and the server's message shows (Task 6 test).
- Late evening near midnight: "today" and past-day greying follow Auckland time, not UTC (Task 1 test with a fixed clock at 23:30 Auckland).
- Jobs without an estimate: the load line shows "?" and never reads as an empty day (Task 1 and Task 5 tests).
- Day order after a job is added, deleted or moved away: stale ids are ignored and new jobs go to the bottom (Task 1 and Task 2 tests).

---

### Task 1: Shared planning rules package

Move the move rules out of the server so the screens use the same ones, and add the pure planning maths.

**Files:**
- Create: `lib/planner-rules/package.json` (`@workspace/planner-rules`, exports `./src/index.ts`, no runtime deps), `lib/planner-rules/tsconfig.json` (copy the shape of `lib/api-zod`), `lib/planner-rules/src/index.ts`
- Move: `artifacts/api-server/src/lib/task-move-rules.ts` and its test to `lib/planner-rules/src/move-rules.ts` and `move-rules.test.ts`; leave `task-move-rules.ts` as a one-line re-export so existing imports keep working
- Create: `lib/planner-rules/src/plan-days.ts`, `plan-days.test.ts`
- Modify: root `tsconfig.json` references, `artifacts/api-server/package.json` and `artifacts/farm-planner-web/package.json` dependencies, `pnpm-lock.yaml` via `pnpm install`

**Interfaces:**
- Produces:
  - `checkWorkerMove`, `sameDates`, `MoveRuleTask` (unchanged signatures)
  - `aucklandDate(now: Date): string`
  - `taskDays(task: { scheduledDates: string[]; calendarStart: string }): string[]`
  - `sortDay<T extends { id: string; calendarStart: string; dayOrder?: Record<string, number> }>(date: string, tasks: T[]): T[]` (explicit order first, then time, then title)
  - `dayLoads(date: string, tasks: PlanTask[]): Record<string, { hours: number; unknown: number }>` keyed by member id; `PlanTask` = `MoveRuleTask & { id; assigneeIds: string[]; estimatedHours: number | null; dayOrder?: Record<string, number> }`
  - `moveWarnings(task: PlanTask, toDate: string, ctx: { today: string; tasks: PlanTask[]; rainyDays: string[]; workDays: number[] }): MoveWarning[]` where `MoveWarning = { kind: 'rain' | 'full' | 'extraDay' | 'afterDoBy' | 'fixed' | 'pending' | 'past'; text: string }`. `workDays` default `[2,3,4]` (Tue to Thu); Mon and Fri give `extraDay`, weekend too.

- [ ] Step 1: Move the files, keep the 15 existing tests passing from the new package.
- [ ] Step 2: Write `plan-days.test.ts`:
  - `aucklandDate(new Date('2026-12-17T10:30:00Z'))` is `'2026-12-17'` (23:30 NZDT) and `new Date('2026-12-17T11:30:00Z')` is `'2026-12-18'`.
  - `sortDay` puts `{dayOrder:{'2026-12-17':1}}` before `{dayOrder:{'2026-12-17':2}}`, puts jobs with no order for that date after them sorted by time, and ignores orders for other dates.
  - `dayLoads` for two jobs assigned to `m1`, 3 h and null, gives `{ m1: { hours: 3, unknown: 1 } }`.
  - `moveWarnings` gives `rain` when `toDate` is in `rainyDays` and the job's `weatherNeed` is `dry` or `calm`; `full` when the person would pass 8 h; `extraDay` on a Monday; `afterDoBy`, `fixed`, `pending`, `past` with the exact spec messages.
  - A job on `['2026-12-16','2026-12-17']` moved to `['2026-12-16','2026-12-18']` passes `checkWorkerMove`.
- [ ] Step 3: Implement. Run package tests, api-server tests and `pnpm run typecheck`. Expected: all pass except the 10 known DB tests.
- [ ] Step 4: Commit "Shared planner rules package".

### Task 2: Day order on the server

**Files:**
- Modify: `lib/db/src/schema/farm-tasks.ts` (add `dayOrder: jsonb("day_order").$type<Record<string, number>>().notNull().default({})`), new migration `0002_day_order`
- Modify: `lib/api-spec/openapi.yaml` (`FarmTask.dayOrder`, new `PUT /tasks/day-order` with body `DayOrderInput { date: string; taskIds: string[] }`, response `TaskList`)
- Modify: `artifacts/api-server/src/lib/task-repository.ts` (`taskFromRow`, `setDayOrder(date, taskIds)`), `farm-sheet.ts` re-export
- Modify: `artifacts/api-server/src/routes/tasks.ts`
- Test: `artifacts/api-server/src/routes/tasks-day-order.test.ts`

**Interfaces:**
- Produces: `setDayOrder(date: string, taskIds: string[]): Promise<SheetTask[]>` writes position 1..n for that date on each listed task and removes that date's entry from any other task that had it. Route `PUT /tasks/day-order`.

- [ ] Step 1: Tests:
  - Harnold sends `{date:'2026-12-17', taskIds:['a','b']}` and gets 200 with `a.dayOrder['2026-12-17']===1`, `b...===2`.
  - A worker can reorder jobs assigned to them; an id not on that day or not visible to them gives 400 "Those jobs are not all on that day.".
  - No move record is written (`recordTaskMove` not called).
  - Bad date gives 400 "Pick a valid day.".
- [ ] Step 2: Run, see them fail. Step 3: Implement, generate migration, codegen. Step 4: Run tests and typecheck. Step 5: Commit "Day order".

A new job is created with no order entry, so `sortDay` puts it at the bottom. Moving a job to another day (PATCH) drops its order entry for the old date.

### Task 3: Pins ("I'm on it") on the server

**Files:**
- Modify: `lib/db/src/schema/farm-tasks.ts` (`farmTaskPins` table: `memberId` text primary key, `memberName`, `taskId`, `pinnedAt` timestamptz), migration `0003_task_pins`
- Modify: openapi (`TaskPin { memberId, memberName, taskId, pinnedAt, stepsDone, stepsTotal }`, `GET /pins` gives `TaskPin[]`, `PUT /pins/me` body `{ taskId }`, `DELETE /pins/me`)
- Create: `artifacts/api-server/src/lib/task-pins.ts`, `artifacts/api-server/src/routes/pins.ts`, register in `routes/index.ts`
- Modify: `routes/tasks.ts` completion path clears pins on that task
- Test: `artifacts/api-server/src/routes/pins.test.ts`

**Interfaces:**
- Produces: `setPin(memberId, memberName, taskId)`, `clearPin(memberId)`, `clearPinsForTask(taskId)`, `listPins(): Promise<TaskPinRecord[]>`. Phase 3 hours will hook onto `setPin` and `clearPin`.

- [ ] Step 1: Tests:
  - One pin per person: pinning a second job replaces the first.
  - A worker can only pin a job assigned to them (403 "You can only pin your own jobs."); Harnold can pin any.
  - Pending or done jobs can't be pinned (400 "This job can't be pinned.").
  - `GET /pins` returns step counts from the task's subtasks.
  - Completing the job removes its pins.
- [ ] Steps 2 to 5 as usual. Commit "Pins".

### Task 4: Places list on the server

**Files:**
- Create: `lib/db/src/schema/farm-places.ts` (`farmPlaces`: `id` text pk, `group` text, `subgroup` text default "", `name` text, `geometry` jsonb nullable, `latitude`/`longitude` text nullable, `hidden` boolean default false, `source` text "atlas" or "manual", `atlasRef` text default "", timestamps; unique on `atlasRef` where not ""), export from schema index, migration `0004_places`
- Modify: `farm-tasks.ts` add `placeIds: jsonb("place_ids").$type<string[]>().notNull().default([])`
- Modify: openapi (`Place`, `PlaceInput`, `PlaceImport { places: PlaceInput[] }`, `PlaceImportResult { added; renamed; hidden; unchanged }` each a list of names, `FarmTask.placeIds`, `TaskInput.placeIds`)
- Create: `artifacts/api-server/src/lib/places.ts`, `places.test.ts`, `artifacts/api-server/src/routes/places.ts`, `places.test.ts`
- Modify: `task-input-normalization.ts` (placeIds: unique, max 10)

**Interfaces:**
- Produces:
  - `GET /places` (members; hidden left out unless Harnold asks `?all=true`)
  - `POST /places`, `PATCH /places/:id` (Harnold: name, group, subgroup, hidden, point)
  - `POST /places/import?dryRun=true|false` (Harnold). Matches on `atlasRef`. Places missing from the import are hidden, never deleted. Applying also links old jobs: a job with no `placeIds` whose `location` text, split on commas, matches a place name (case and spaces ignored) gets that place.
  - `PLACE_GROUPS` in `places.ts`: `["Orchards","Gullies","Paddocks","Plantings","Buildings and yards","Water","Garden","Fences and gates","Other"]`; an unknown group becomes "Other".

- [ ] Step 1: Tests (made-up names only): dry run returns the diff and writes nothing; apply writes it; a renamed `atlasRef` shows in `renamed`; a missing one shows in `hidden`; workers get 403 on import and edit; job linking matches "apple block, Gully 9" to two places.
- [ ] Steps 2 to 5. Commit "Places list".

Loading the real Atlas layers is not code: once this is on the branch, Claude exports the layers with the Atlas tools and calls the import with a dry run, then shows Harnold the diff before applying.

### Task 5: Plan page, week view

**Files:**
- Create: `artifacts/farm-planner-web/src/pages/plan.tsx`, `src/components/plan/week-grid.tsx`, `day-column.tsx`, `plan-job-row.tsx`, `load-line.tsx`, `to-plan-list.tsx`, `src/lib/plan-layout.ts`, tests beside each
- Modify: `src/App.tsx` (route `/plan`), nav in `components/farm-planner.tsx`

**Interfaces:**
- Consumes: Task 1 helpers; `useOfflineFieldbook` tasks; `useWorkers`.
- Produces: `planColumns(width: number, showWeekend: boolean): { weeks: 1 | 2; days: { dow: number; size: 'wide' | 'narrow' }[] }`. Tue to Thu wide, Mon and Fri narrow, Sat and Sun only when `showWeekend`. `weeks` is 2 at 2200 px and wider.

- [ ] Step 1: Tests: `planColumns(1400,false)` gives 5 days, Tue to Thu wide; `planColumns(2400,false).weeks===2`; the page renders order numbers 1, 2, 3 per day; the load line shows "Otto 7h", "Eli 3h + ?"; the To plan list shows unscheduled jobs sorted by do-by, earliest first, no do-by last; a person filter limits rows.
- [ ] Steps 2 to 5. Commit "Plan page week view".

### Task 6: Move sheet and saving moves

**Files:**
- Create: `src/components/plan/move-sheet.tsx`, `src/hooks/use-plan-actions.ts`, tests
- Modify: `src/lib/offline-fieldbook.ts` only if a rejected queued update does not already surface its server message

**Interfaces:**
- Produces: `usePlanActions()` returning `moveJob(task, fromDate, toDate)`, `undoMove(task, previousDates)`, `reorderDay(date, taskIds)`, `pin(taskId)`, `unpin()`. Moves go through the offline queue as a task update; order and pins call their endpoints directly and show an error toast when offline.

- [ ] Step 1: Tests:
  - The sheet lists this week's days and up to the do-by; past days and days after the do-by are disabled; each day shows its `moveWarnings` text.
  - Choosing a day calls `moveJob` and shows "Moved to Thu 18. Undo"; Undo restores the dates.
  - A linked two-day job moved from one day keeps the other.
  - A queued move refused by the server shows its message and the job goes back.
- [ ] Steps 2 to 5. Commit "Move sheet".

### Task 7: Drag and order

Port the pointer drag from the test page into React.

**Files:**
- Create: `src/hooks/use-plan-drag.ts`, `src/lib/plan-drag-maths.ts` and test, `src/components/plan/drag-label.tsx`, `drop-gap.tsx`

**Interfaces:**
- Produces, in `plan-drag-maths.ts`:
  - `dropSlot(pointerY: number, rows: { top: number; height: number }[]): number`. Top half of a row gives its index, bottom half gives index + 1.
  - `edgeSpeed(distanceFromEdge: number, band = 90): number`, which is `2 + depth * 5` px a frame, with `depth` 0 to 1.
  - `weekJump(direction: -1 | 1, weekStart: string, today: string, doBy: string): string | null`. Never before this week, never past the do-by week.

- [ ] Step 1: Tests for the three functions, including no week jump back from this week and none forward past the do-by. Component test: a fixed or pending job doesn't lift and shows its reason.
- [ ] Step 2: Implement with the test page's values: touch long press 420 ms with `navigator.vibrate(15)`; mouse starts after 8 px; label sits 78 px above the finger on touch and 40 px on mouse; gap text "Drop here, no. N"; hold at the edge 650 ms to change week, with a 900 ms pause after; the click after a drag is ignored. While hovering a day, its `moveWarnings` text shows in the label and the job's people get a hours line on every day. A drop on the same day calls `reorderDay`, a drop on another day calls `moveJob` and then `reorderDay` for the new spot.
- [ ] Step 3: Check on a phone-size viewport with Playwright (Pixel 7) and a 1600 px desktop. Screenshot both into the scratchpad.
- [ ] Step 4: Commit "Drag and order".

### Task 8: Full job card

**Files:**
- Modify: `src/components/task-details-dialog` (in `farm-planner.tsx` or its own file) and its test
- Create: `src/lib/biogro-line.ts` and test (reuse the route sheet's line from `route-print.ts` if it is already a function)

- [ ] Step 1: Tests: shows do-by, hours, weather need, fixed date, places by name, full notes (a 3,000 character note is shown whole), steps as tick boxes, photos and files, reference link; shows the BioGro line for groups or titles that are spray or input jobs; shows "Moved by Otto" when `pendingMove` is set, "Waiting for Harnold" when pending, "Checked by Harnold" when `reviewStatus` is approved and `submittedById` is set; actions I'm on it, Done, Move, Edit and Delete (Harnold only), Copy to another day.
- [ ] Steps 2 to 5. Commit "Full job card".

### Task 9: Pin panel and Needs you

**Files:**
- Create: `src/components/plan/pin-panel.tsx`, `src/pages/needs-you.tsx`, `src/hooks/use-pins.ts`, `src/hooks/use-moves.ts`, tests
- Modify: nav badge with the unseen moves count plus waiting jobs (Harnold only)

- [ ] Step 1: Tests: a pinned job shows at the top with its steps as tick boxes; Harnold's panel lists "Otto is on: … (step 3 of 5)"; Needs you lists unseen moves with Seen and Undo, and waiting jobs with Approve, Change and Reject (reuse the Home approval actions); the 409 "This job changed after the move…" message shows on a failed undo.
- [ ] Steps 2 to 5. Commit "Pin panel and Needs you".

### Task 10: Where section and new form fields

**Files:**
- Bring in from `origin/claude/location-picker`: `src/components/location-field.tsx`, `src/lib/current-position.ts` and their tests (`git checkout origin/claude/location-picker -- <paths>`)
- Create: `src/components/where-section.tsx`, `src/components/place-picker.tsx` (fold-out folders, search, recently used first), `src/hooks/use-places.ts`, tests
- Modify: `compact-task-create.tsx`, `task-form-dialog.tsx` (do-by, hours, fixed date and weather need for Harnold; Where section for everyone)

- [ ] Step 1: Tests: folders follow `PLACE_GROUPS` order with Plantings split by year; search filters across folders; picking two places sets `placeIds`, fills `location` with their names and sets the pin from the first place's point; Use my location fills coordinates (mock geolocation); Pick on map sets coordinates; workers don't see the do-by, hours, fixed and weather fields.
- [ ] Steps 2 to 5. Commit "Where section".

### Task 11: Phone start screen, day and month views, hand over

**Files:**
- Modify: `src/pages/plan.tsx` (Day and Month tabs; Month reuses `monthly-overview.tsx` counts in a calendar grid), `src/App.tsx` (on screens under 768 px a worker lands on `/plan?view=my-week`), plan doc

- [ ] Step 1: Tests: Day view lists one day in order with the pin on top; Month view shows job counts per day and opens a day on tap; a worker on a small screen lands on My week.
- [ ] Step 2: Implement. Step 3: Full test run and typecheck. Step 4: Go through "Keep from the current app" in the spec and tick each item that the new page covers; list the rest in the plan doc as still on the old pages.
- [ ] Step 5: Commit "Day and month views, phone start" and push.
