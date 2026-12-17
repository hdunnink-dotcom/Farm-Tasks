# Partly done and work days Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Partly done button on the Done pop-up that saves the hours, keeps the job open and carries it on to another day (checked by Harnold), plus per-person work days and an "Odd jobs only" switch set by Harnold.

**Architecture:** Shared rules in `lib/planner-rules` work out the carry-on day and the job's new days; the server applies them inside the existing task save (`PUT /tasks/:taskId`) when the save carries a `partlyDone` part, so offline saves queue as now. The crew move log gains a kind, note and worked day for Harnold's Needs you line. Team members gain `workDays` and `oddJobs`, edited through the existing `PATCH /team/:memberId`.

**Tech Stack:** Express, Drizzle on Postgres, React with react-query, vitest, OpenAPI codegen (`pnpm --filter ./lib/api-spec run codegen`).

**Spec:** `docs/superpowers/specs/2026-12-17-partly-done-and-work-days-design.md`

## Global Constraints

- Public repo: fixtures use made-up names (Kit, Lou, Sam); no pay rates, emails or personal details.
- The server works out the new days itself; the phone's rule use is only for showing buttons.
- Partly done never marks a job done and never makes a completion record.
- Crew may only add a day through Partly done; ordinary crew moves keep "Ask Harnold to add or remove days."
- Default work days: Tue, Wed, Thu (`[2, 3, 4]`, Sunday is 0). At least one day must stay ticked.
- Visible text in NZ English, no underscores or dashes.
- Migration `0011` made with the temporary relative drizzle config, deleted after.

## Review Focus

1. A job with past days and later days, partly done today: past days and today go, later days stay, no extra day added (T1 test).
2. Two people partly done on one job the same day: the second sees "already planned" and adds nothing (T1 test, via the later-day rule).
3. Next working day past the do by date: no button, the person is told to pick a day or leave it (T1 and T4 tests).
4. A crew save that sends `partlyDone` together with other `scheduledDates`: the server ignores the sent days and uses its own (T2 test).
5. An odd jobs person still on a job this week still shows in the crew plan, and their hours still count (T5 test).

---

### Task 1: Rules for carrying on and work days

**Files:**
- Modify: `lib/planner-rules/src/move-rules.ts`, `lib/planner-rules/src/plan-days.ts`, `lib/planner-rules/src/index.ts`
- Test: `lib/planner-rules/src/move-rules.test.ts`, `lib/planner-rules/src/plan-days.test.ts`

**Interfaces:**
- Produces:
  - `DEFAULT_WORK_DAYS: number[]` = `[2, 3, 4]`
  - `nextWorkDay(today: string, workDays: number[], doBy?: string): string | null`: first day after today on a work day, on or before doBy; null if none within 28 days or past doBy.
  - `type PartlyDoneTask = MoveRuleTask & { recurrence?: string; repeatWeekly?: boolean; mix?: unknown[] }`
  - `partlyDoneBlock(task: PartlyDoneTask): string | null`: the reason only Leave it for Harnold is offered, else null. Order and copy: fixed date or calendar-linked "This job has a fixed date."; pending "Harnold has to check this job first."; recurring "This job repeats."; mix "Sprays stay with Harnold so the spray days stay right."
  - `partlyDoneChoice(task: PartlyDoneTask, today: string, workDays: number[]): { blocked: string } | { planned: string } | { next: string } | { none: true }`: `planned` when the job already has a day after today (the first such), else `next` from nextWorkDay, else `none`.
  - `partlyDoneDays(fromDates: string[], today: string, carryOn: string): string[]`: days after today kept, plus carryOn, sorted, unique.
  - `checkPartlyDone(task: PartlyDoneTask, today: string, carryOn: string): { ok: true; toDates: string[] } | { ok: false; status: 400 | 403; error: string }`: 403 with the block reason; 400 "Pick today or a later day." when carryOn < today; 400 `This job must be done by ${doBy}.` when after doBy; else toDates from partlyDoneDays(taskDays(task)).
  - `moveWarnings` ctx gains `workDaysFor?: (memberId: string) => number[]`; Extra day shows when the day is in no assignee's days; no assignees, or no `workDaysFor`, uses `ctx.workDays ?? DEFAULT_WORK_DAYS`.

- [ ] **Step 1: Write the failing tests** in move-rules.test.ts (`describe("partly done")`): with today `2026-12-17` (Thu):
  - `nextWorkDay("2026-12-17", [2,3,4])` → `"2026-12-22"`; with doBy `"2026-12-21"` → `null`; `[1]` → `"2026-12-21"`.
  - `partlyDoneDays(["2026-12-15","2026-12-17","2026-12-23"], "2026-12-17", "2026-12-22")` → `["2026-12-22","2026-12-23"]`.
  - `partlyDoneChoice` on a job with days `["2026-12-17","2026-12-23"]` → `{ planned: "2026-12-23" }`; on `["2026-12-17"]` → `{ next: "2026-12-22" }`; with doBy `"2026-12-18"` → `{ none: true }`; with `mix: [{}]` → `{ blocked: "Sprays stay with Harnold so the spray days stay right." }`.
  - `checkPartlyDone` refuses `"2026-12-16"` (400), a date after doBy (400), a fixed-date job (403), and returns toDates for a plain job.
  - In plan-days.test.ts: Extra day warning on a Monday is gone when `workDaysFor` gives an assignee `[1]`, and shows when it gives `[2,3,4]`.
- [ ] **Step 2: Run** `cd lib/planner-rules && npx vitest run` — Expected: FAIL (functions not exported).
- [ ] **Step 3: Implement** the Produces list; export from index.ts.
- [ ] **Step 4: Run** `cd lib/planner-rules && npx vitest run` — Expected: PASS. Then `pnpm --filter @workspace/planner-rules run build` if the package has a build (dist is used by apps).
- [ ] **Step 5: Commit** "Rules for partly done and work days".

### Task 2: Server: schema, team update, partly done save, move log

**Files:**
- Modify: `lib/db/src/schema/farm-members.ts` (`workDays jsonb<number[]> not null default [2,3,4]`, `oddJobs boolean not null default false`), `lib/db/src/schema/farm-tasks.ts` (`farmTaskMoves`: `kind text not null default 'move'`, `note text not null default ''`, `workedDay text not null default ''`)
- Create: migration `lib/db/drizzle/0011_partly_done.sql` (+ snapshot, journal)
- Modify: `lib/api-spec/openapi.yaml`: `TaskInput.partlyDone { day: string, carryOn: string (may be empty), note: string maxLength 500 }`; `TaskMove` adds required `kind` (enum move, partly), `note`, `workedDay`. Run codegen.
- Modify: `artifacts/api-server/src/routes/tasks.ts`, `artifacts/api-server/src/lib/task-repository.ts` (move record fields), `artifacts/api-server/src/routes/team.ts`
- Test: `artifacts/api-server/src/routes/tasks-partly-done.test.ts` (new, modelled on `tasks-hours-skip.test.ts` mocks), team test file if one exists, else in the new file.

**Interfaces:**
- Consumes: `checkPartlyDone`, `partlyDoneBlock` from Task 1.
- Produces: `PUT /tasks/:taskId` with body `{ task, partlyDone: { day, carryOn, note } }`:
  - `done` in the same body is refused with 400 "Partly done keeps the job open."
  - carryOn empty: days unchanged. Else `checkPartlyDone(existing, aucklandToday(), carryOn)`; refusal returns its status and error; sent `scheduledDates` are ignored.
  - Note (trimmed, if any) appended to notes as `Partly done ${dayLabel(day)} (${displayName}): ${note}` on a new line; `dayLabel` like "Thu 17 Dec".
  - Crew only: `recordTaskMove({ kind: "partly", note, workedDay: day, fromDates, toDates })` always (also when days unchanged). Harnold: no record.
  - `PATCH /team/:memberId` body `{ workDays?: number[], oddJobs?: boolean }` (master only): workDays unique integers 0 to 6, at least one, else 400 "Pick at least one work day."; works for any active member including managers. GET /team and GET /me rows now carry `workDays` and `oddJobs`.
- [ ] **Step 1: Failing tests**: partly done for crew moves days to `["2026-12-22"]` and records a partly move with note and workedDay; empty carryOn keeps days and still records; sent scheduledDates ignored; refused carryOn before today (400) and on a fixed-date job (403); `done: true` with partlyDone refused; note appended to notes; Harnold's partly done records no move; PATCH team workDays `[]` → 400, `[1,1,5]` saves `[1,5]`, oddJobs saves.
- [ ] **Step 2: Run** API tests for the new file — Expected: FAIL.
- [ ] **Step 3: Implement** schema, migration, spec + codegen, route changes.
- [ ] **Step 4: Run** `cd artifacts/api-server && DATABASE_URL=postgres://x:x@localhost:5432/x npx vitest run` — Expected: only the 10 orchard-calendar DB tests fail. Root `pnpm run typecheck` exit 0.
- [ ] **Step 5: Commit** "Partly done save, move log and work days on the server".

### Task 3: Settings: work days and odd jobs per person

**Files:**
- Modify: `artifacts/farm-planner-web/src/pages/settings.tsx` (team list), `artifacts/farm-planner-web/src/hooks/use-workers.ts` (`Worker` gains `workDays: number[]`, `oddJobs: boolean`, `role: string`)
- Create: `artifacts/farm-planner-web/src/components/settings/work-days-row.tsx`
- Test: `artifacts/farm-planner-web/src/components/settings/work-days-row.test.tsx`

**Interfaces:**
- Produces: `WorkDaysRow({ name, workDays, oddJobs, onChange: (next: { workDays: number[]; oddJobs: boolean }) => Promise<void> })`: seven checkboxes labelled `Mon`..`Sun` (aria-label `${name} ${day}`), a checkbox "Odd jobs only"; unticking the last day shows "Pick at least one work day." and sends nothing; a server error shows in the same alert.
- [ ] **Step 1: Failing tests** for ticking Mon sends `[1,2,3,4]`, unticking the last day is refused, Odd jobs only sends `oddJobs: true`.
- [ ] **Step 2: Run** — FAIL. **Step 3:** implement; wire into Settings for each active member (PATCH via fetch like the page's other team calls, then refresh `workers` query and the page's team state). **Step 4:** web tests PASS, `npx tsc --noEmit -p .` clean. **Step 5: Commit** "Work days and odd jobs in Settings".

### Task 4: Partly done in the Done pop-up

**Files:**
- Modify: `artifacts/farm-planner-web/src/components/plan/finish-sheets.tsx` (HoursSheet gains a Partly done button in done mode; new `PartlyDoneSheet`), `artifacts/farm-planner-web/src/hooks/use-finish-job.tsx`
- Test: `artifacts/farm-planner-web/src/components/plan/finish-sheets.test.tsx`, a hook-level test if `use-finish-job` has one, else in finish-sheets tests via the sheet props

**Interfaces:**
- Consumes: `partlyDoneChoice` (Task 1); my work days from `/api/me` (`useMe` or the existing me hook; fall back to `DEFAULT_WORK_DAYS`).
- Produces:
  - `HoursSheet` prop `onPartly?: (hours: number, date: string, stockUsed: StockUsed[]) => void`; button "Partly done" next to Done, same hours checks.
  - `PartlyDoneSheet({ task, today, choice, onSave: (input: { carryOn: string; note: string }) => void, onClose })`: textarea "What's left?" (max 500); buttons per choice: `next` → "Next working day: Tue 22 Dec"; `planned` → "Carry on Wed 23 Dec (already planned)"; always "Pick a day" (date input, min today, max doBy if set) unless blocked; always "Leave it for Harnold" (carryOn ''). Blocked shows the reason. `none` shows "No working day before the do by date. Pick a day or leave it for Harnold."
  - In use-finish-job: hours recorded and stock posted as for Done; no `done: true`; no completion; no BioGro record step (the job is a spray only when blocked, so it stays with Harnold); save via `saveTask(task, { task: task.task, partlyDone: { day: date, carryOn, note } })`; toast "Saved. Harnold will check it." for crew, "Saved." for Harnold. Planned carryOn sends that date (no change of days beyond dropping today).
- [ ] **Step 1: Failing tests**: Partly done button calls onPartly with hours; PartlyDoneSheet shows the three choice texts above and sends `{ carryOn: '2026-12-22', note: 'east side' }`, `{ carryOn: '' }` for Leave it, and the blocked reason hides Pick a day.
- [ ] **Step 2–4:** RED, implement, GREEN plus `npx tsc --noEmit -p .`. **Step 5: Commit** "Partly done in the Done pop-up".

### Task 5: Needs you line, Extra day warning, odd jobs in the crew plan

**Files:**
- Modify: `artifacts/farm-planner-web/src/pages/needs-you.tsx` (MoveRow), `artifacts/farm-planner-web/src/components/plan/plan-view.tsx` and `move-sheet.tsx` (pass `workDaysFor`), `artifacts/farm-planner-web/src/pages/crew-plan.tsx` (hide odd jobs people with no job in the week), assignee pickers that list workers (sort odd jobs last, label `${name} (odd jobs)`)
- Test: `needs-you.test.tsx`, `crew-plan.test.tsx`, `plan-view.test.tsx` as fits

**Interfaces:**
- Consumes: `TaskMove.kind/note/workedDay` (Task 2), `Worker.workDays/oddJobs` (Task 3), `moveWarnings` `workDaysFor` (Task 1).
- Produces: partly MoveRow text: `${movedByName}: partly done ${taskTitle} on ${dayLabel(workedDay)}. Carries on ${days(new days after workedDay)}.` or `... Needs another day.` when fromDates equal toDates (Seen only, no Undo); then `What's left: ${note}` when a note exists.
- [ ] **Step 1: Failing tests** for both MoveRow texts, Undo hidden on the "Needs another day" line, crew plan leaving out an odd jobs worker with no jobs but showing one with a job this week, Extra day warning gone for a Monday worker.
- [ ] **Step 2–4:** RED, implement, GREEN; full web suite and typecheck. **Step 5: Commit** "Partly done for Harnold, work days on the plan, odd jobs in the crew plan".

### Task 6: Test page and checks

- [ ] Stand-in (`scratchpad/demo/demo-api.js`): members carry workDays/oddJobs (Otto Tue–Thu, Eli Mon–Wed, Harnold all weekdays), PATCH team, partlyDone on task save with the same rules (import nothing: mirror them), moves with kind/note/workedDay. Bump the DB key.
- [ ] Browser check as Otto at 390 px: Done pop-up → Partly done → Next working day; as Harnold: Needs you line, Undo, Settings work days and Odd jobs only, Extra day warning on a Monday job for Eli gone.
- [ ] Update artifact `bdc978c0-2d5d-40a9-a698-670d047b79cd` (mode replace, label "Partly done and work days").
- [ ] All suites: web, API (10 DB-only fails), rules, root typecheck.
