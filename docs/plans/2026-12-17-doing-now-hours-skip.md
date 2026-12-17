# Doing it now, hours on Done, Skip job: build plan

> For agentic workers: use superpowers:executing-plans. Steps are TDD: failing test first, then code.

**Goal:** crew can start an urgent job on the spot, record their own hours when a job is done, and skip a job that is no longer needed, with Harnold checking both in Needs you.

**Spec:** `docs/plans/2026-12-planner-and-hours-plan.md`, sections "Asked for after the test page (17 Dec)" and "Decided (17 Dec)", plus Phase 3 (hours).

**Architecture:** hours live in a new `farm_work_entries` table, one row per person, job and day (upsert), sent through a new endpoint and a small offline outbox on the phone. Skip rides on the existing task update (done plus a reason), so the offline fieldbook carries it. Doing it now is a quick create that also pins the job and remembers the start time on the phone.

## Global constraints

- Branch `claude/admiring-pasteur-n2vo2t`. No merge to main, no deploy.
- No pay rates or personal details in code or repo. Test fixtures use made-up names (Kit, Lou).
- Hours: 0.25 to 16 a person a day, stored as whole minutes. Each person records their own hours only.
- NZ English, no underscores or dashes in text people see.
- Web tests have no jest-dom: use textContent, toBeTruthy, toBeNull.

## Review focus

1. Done offline: the hours must reach the server once signal returns, even when the job itself was made offline (stable client id).
2. A shared job done by one person: the others can still add their own hours from the card.
3. Skip on a repeating job: the next one is still made, the skipped one does not count as work done.
4. A worker cannot record hours for someone else or for a job they are not on.
5. Put back after a skip clears the reason and the job shows again.

### Task 1: Data and API

Files: `lib/db/src/schema/farm-tasks.ts`, `lib/db/drizzle/0005_hours_skip.sql` (+ meta), `lib/api-spec/openapi.yaml`, codegen.

- `farm_tasks`: `skipped_reason text default ''`, `skipped_by_id text default ''`, `skipped_by_name text default ''`, `skip_checked_at timestamptz null`.
- `farm_task_completion_events`: `outcome text default 'done'` ('done' or 'skipped').
- New `farm_work_entries`: `id text pk` (`memberId|taskId|date`), `member_id`, `member_name`, `task_id`, `task_title`, `work_date` (Auckland date), `minutes integer`, `note text ''`, `created_at`, `updated_at`, `updated_by_id`. Index on task_id, member_id plus work_date.
- API:
  - `TaskInput.skipReason?: string` (max 200).
  - `FarmTask`: `skippedReason?`, `skippedByName?`, `skipCheckedAt?: string|null`, `workedHours?: WorkedHours[]` (`memberId`, `memberName`, `date`, `hours`).
  - `PUT /tasks/{taskId}/hours/me` body `{date, hours, note?}` returns `WorkedHours`. `hours: 0` deletes my entry.
  - `GET /tasks/skipped` (Harnold): `{tasks, uncheckedCount}` for skips not yet checked.
  - `POST /tasks/{taskId}/skip-checked` (Harnold).

### Task 2: Server

Files: `artifacts/api-server/src/lib/work-entries.ts` (+ test), `routes/tasks.ts`, `lib/task-repository.ts`, `lib/farm-sheet.ts`, tests in `routes/tasks-hours.test.ts`, `routes/tasks-skip.test.ts`.

- Hours endpoint: member must be assigned to the job or have pinned it; date within the last 14 days or today; hours 0.25 to 16 in quarter steps; upsert by id; 0 deletes.
- `withAttachments` adds `workedHours` for the listed jobs.
- Skip: PATCH with `done: true` and `skipReason` stores the reason and who; completion record gets `outcome: 'skipped'`; pins clear; repeating jobs still roll on. Workers may skip their own jobs. PATCH `done: false` clears the reason and `skip_checked_at`.
- Skipped list and check for Harnold.

### Task 3: Done with hours (web)

Files: `components/plan/done-sheet.tsx` (+ test), `lib/hours-outbox.ts` (+ test), `hooks/use-hours.ts`, `pages/plan.tsx`, `components/job-card-parts.tsx`.

- Done opens a sheet: "Hours you worked" (quarter steps), filled from my pin start or the Doing it now start, rounded to the nearest quarter. Buttons: Done, Cancel. Hours may be left empty.
- Saving: task update `done: true` through the fieldbook, hours through the outbox (localStorage, retried when online, kept on 404 for 3 days, dropped on 400 or 403 with a notice).
- Job card shows "Hours worked: Kit 2 h, Lou 1.5 h" and, on a done job I am on without my hours, an "Add my hours" button.

### Task 4: Skip job (web)

Files: `components/plan/skip-sheet.tsx` (+ test), `pages/needs-you.tsx`, `hooks/use-moves.ts`, card action bar.

- Card button "Skip job" (not on done jobs) opens a sheet with a reason (required) and Skip.
- Needs you lists skipped jobs: title, who, reason, with Put back and OK. The badge count includes them.
- Card shows "Skipped by X: reason" on a skipped job.

### Task 5: Doing it now (web)

Files: `components/doing-now.tsx` (+ test), `pages/home.tsx`, `pages/plan.tsx`, `lib/doing-now.ts` (+ test).

- A big "Doing it now" button at the top of Home and Plan.
- Sheet: "What are you doing?" (required), optional place picker, Start.
- Start: creates the job for today, assigned to me, urgency Urgent, through the fieldbook with a client id; pins it when online; keeps `{taskId, startedAt}` on the phone so Done can fill in the hours even offline. Crew jobs show in Harnold's waiting list as now.

### Task 6: Test page and checks

- Update the test page stand-in server for the new endpoints, rebuild and update the artifact.
- Web, API and planner rules suites green, root typecheck clean.
