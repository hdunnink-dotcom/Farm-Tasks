# Calendar Link Off, Spray Skip and Move, Spray List Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stop the Orchard calendar sync (keep the calendar as a backup), let anyone move or skip a spray job with a 4 week spray overview, and give everyone a printable spray list like the Master "Month calendar" tab.

**Architecture:** One shared switch `CALENDAR_LINK_ON = false` in `@workspace/planner-rules`, and a helper `isCalendarLinked(task)` that every calendar-only rule uses, so turning the link back on is one line. Imported jobs keep their data and behave like manual jobs. Spray jobs are jobs with a `mix`. The spray overview and list are built in the web app from the task list (no new API), with pure helpers in `lib/spray-plan.ts`. Moves and skips use the existing task update (crew moves and skips already go to Needs you).

**Tech Stack:** Express, React/Vite PWA, react-query, vitest.

**Spec:** Harnold, 17 Dec 2026:
- "I don't need the calendar link any longer ... Don't delete it in case we need it as backup but I don't see a reason for a sync between them."
- Spray jobs get a Skip option. Skip shows the sprays for the next 4 weeks, then lets you pick another day or skip it entirely. After a new day, offer to shift the later sprays too.
- Crew can move or skip a spray; it goes to Harnold in Needs you. Everyone sees the spray list.
- A full list of planned sprays for all of us, like the Master sheet list we print (Month calendar: Date, Block, Job, Key rates, Volume, Priority, Done, Done by).
- Remove Jason from future jobs (done through the connector); people already on a job must not block saving it.

## Global Constraints

- Copy: NZ English, plain, no dashes in UI text. Test data uses made-up names (Kit, Lou, Sam). The repo is public: no personal data.
- The Google Calendar itself is never changed or deleted by this work. With the link off the app neither reads nor writes it.
- Crew moves keep the existing move rules (`checkWorkerMove`): a fixed date still needs Harnold.
- No push to main and no merge without Harnold.

## Review Focus

1. An imported job with the link off can be given two or more days, can repeat, and its edits never call the calendar.
2. A worker moves a spray to a day that clashes (copper then biology within 10 days on the same block): the overview shows the warning before they save.
3. Shift the later sprays: only open spray jobs on the same blocks after the old date move, by the same number of days, and a failed move of one does not stop the others.
4. A job whose assignee has left the team still saves when that person is left on it unchanged; a new unknown person is still refused.
5. The spray list prints on A4 with only the list (no menus), and a job with several days shows on each day.

---

### Task 1: Calendar link off, and old assignees

**Files:** `lib/planner-rules/src/calendar-link.ts` (+ test, export from index); `artifacts/api-server/src/index.ts`, `routes/internal.ts`, `routes/calendar.ts`, `routes/tasks.ts`, `lib/farm-sheet.ts`; web `components/plan/move-sheet.tsx`, `components/task-form-dialog.tsx`, `lib/offline-fieldbook.ts`, `lib/plan-drag-maths.ts`, `lib/task-month.ts`, `pages/settings.tsx`; tests beside each.

**Interfaces (produces):** `CALENDAR_LINK_ON: boolean` (false); `isCalendarLinked(task: { source?: string }): boolean` = `CALENDAR_LINK_ON && task.source === "Google Calendar"`.

- [ ] Every `source === "Google Calendar"` rule in the API and web listed above uses `isCalendarLinked` instead. The sheet keeps the Source column as it is.
- [ ] With the link off: `startOrchardCalendarSchedule` is not started; `/internal/tick` reports `calendar: { ok: true, result: "off" }` without syncing; `POST /calendar/orchard/sync` answers 409 "The calendar link is off."; the Settings calendar panel is hidden.
- [ ] `authorizedAssignments` takes the existing task's assignees: an id already on the job is kept (with its saved name) even when that person is no longer a member; a new id must still be an active or invited member.
- [ ] Tests: `isCalendarLinked` false for an imported job; PUT on an imported job with two dates saves and never calls `writeBackToCalendar`; tick does not call `syncOrchardCalendar`; a job with an ex-member saves; a new unknown id is 400; a worker may move an imported job without a fixed date (plan-drag-maths).

### Task 2: Spray plan helpers

**Files:** `artifacts/farm-planner-web/src/lib/spray-plan.ts` and test.

**Interfaces (produces):**
- `isSprayJob(task): boolean` = open or done job with `mix.length > 0`.
- `sprayRows(tasks, from, to, places): SprayRow[]` one row per job per day in range, sorted by date then title. `SprayRow { date, taskId, title, blocks: string, rates: string, volume: string, done: boolean, doneBy: string, priority: string }`. `rates` is `"Per 100 L: Name amount unit; ..."`; `blocks` from the job places, else `location`.
- `laterSprays(tasks, task, fromDate): FarmTask[]` open spray jobs after `fromDate` sharing a place with `task` (or the same location when there are no places).
- `shiftDates(dates: string[], days: number): string[]`.
- `moveWarnings(task, newDate, tasks, setup, places): MixWarning[]` `warningsForMix` for the job on `newDate`, with `recent` made from `setup.recent` plus the other spray jobs planned within 30 days before `newDate` (their product tags and places).

- [ ] Tests for each, with made-up jobs: a two-day job shows on both days; rates text; later sprays on the same block only; shift across a month end; a copper job 5 days before gives the biology warning on the new day.

### Task 3: Skip or move a spray

**Files:** `components/plan/spray-skip-sheet.tsx` and test; `hooks/use-finish-job.tsx` (skip on a spray job opens it); test.

**Interfaces:** `SpraySkipSheet({ task, tasks, places, setup, today, onMove(task, date, also: FarmTask[]), onSkip(task, reason), onClose })`.

- [ ] Shows "Sprays in the next 4 weeks" (`sprayRows` from today to today + 27), this job marked.
- [ ] "Move to another day": a date box (today or later), the warnings for that day (`WarningLines`), then, when later sprays exist, "Also move these by N days" with a tick per job (all ticked). Save calls `onMove`.
- [ ] "Skip this spray": a reason box, same as the Skip sheet. Save calls `onSkip`.
- [ ] `useFinishJob.skip(task)` opens this sheet for a spray job, the old sheet otherwise. `onMove` saves the job with the new date and each ticked job shifted, one save each; failures show one toast "Could not move N sprays." and the rest still save. Crew moves reach Needs you as moves already do.
- [ ] Tests: overview lists the 4 weeks; a clash warning shows for the picked day; Save with two later sprays ticked moves three jobs with the right dates; unticked job not moved; Skip still sends the reason.

### Task 4: Spray list page

**Files:** `pages/sprays.tsx` and test; `components/spray/spray-list.tsx` and test; route `/sprays` in `App.tsx`; a "Spray list" link in Settings for everyone and under the mix panel.

- [ ] Table like the Master Month calendar: Date, Block, Job, Key rates (per 100 L), Volume, Done (☐ or ☑), Done by. Default the next 4 weeks; a month picker (This month, next month, the one after) and "Show done sprays". On wide screens the table is full width.
- [ ] Print button calls `window.print()`; print CSS hides the app menus and shows only the heading and the table, A4 landscape.
- [ ] Tests: rows for the range; done hidden until ticked; the print button calls `window.print`.

### Task 5: Test page and checks

- [ ] Stand-in server: spray jobs over the next 4 weeks on a few blocks (copper on the apples, seaweed and fish, Contego), DB key `demo-db-v7`.
- [ ] Browser check: Otto skips a spray to another day and shifts the later one; Harnold sees the moves in Needs you; the spray list shows them; print view.
- [ ] Update the artifact. All suites and the root typecheck. Final review, one fix pass, push. No merge.

## Later (not in this plan)

- Wide Hours view (week and month, by job and work type): its own plan next.
- Turning the calendar link back on is `CALENDAR_LINK_ON = true`.
