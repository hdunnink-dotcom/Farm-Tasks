# Hours on any day, change history and timesheet: build plan

> For agentic workers: use superpowers:executing-plans. Steps are TDD: failing test first, then code.

**Goal:** crew can add or fix hours for an earlier day, each entry shows when it was added or changed on a later day, every change is kept with who made it and when, and Harnold gets a weekly timesheet like Jibble's.

**Spec:** `docs/plans/2026-12-planner-and-hours-plan.md`, Phase 3 (hours), and Harnold's request of 17 Dec: "fix this so they can add hours retrospectively but give me a small indicator that these hours are added or adjusted on another day", "I need that overview, we use Jibble and it works well for us".

**Ideas taken from Jibble:** manual entries are marked; a Change History lists who added, changed or deleted an entry and when; admins see everyone, members see their own; the team week view shows a row per person with a total.

**Architecture:** a new `farm_work_entry_events` table logs every add, change and removal of hours (old and new minutes, by whom, when). Each hours entry carries the Auckland day it was last saved, so the app can mark entries saved on a later day than the work. A new `/hours` API gives a week of entries and their history; Harnold can correct anyone's entry. A new Hours page shows the week.

## Global constraints

- Branch `claude/admiring-pasteur-n2vo2t`. No merge to main, no deploy.
- No pay rates or personal details in code or repo. Test fixtures use made-up names (Kit, Lou).
- Hours: quarter hours, 0.25 to 16 a person a day. Crew may record up to 14 days back, never ahead.
- NZ English, no underscores or dashes in text people see.
- Web tests have no jest-dom.

## Decisions (implementer, to confirm with Harnold)

- The marker: "added Thu 19" or "changed Thu 19" beside an entry saved on a later day than the work date. Nothing when it was saved on the day.
- Crew add and fix their own hours for the last 14 days. Harnold can fix anyone's hours, any day; his fixes show as "changed by Harnold".
- Removing hours (setting 0) is logged as removed.
- Crew see their own week and history; Harnold sees everyone.

## Review focus

1. An entry saved twice on the same day with the same hours adds no history line.
2. Harnold fixing Kit's hours: the entry stays Kit's, the history says Harnold.
3. A week that crosses a month end, and Auckland midnight: the marker uses the Auckland day.
4. A worker asking for someone else's week or history gets only their own.
5. Hours queued offline and sent next day still keep the work date chosen, and are marked as added later.

### Task 1: History and timesheet on the server

Files: `lib/db/src/schema/farm-tasks.ts`, `lib/db/drizzle/0006_hours_history.sql` (+ meta), `lib/api-spec/openapi.yaml` + codegen, `artifacts/api-server/src/lib/work-entries.ts`, `artifacts/api-server/src/routes/hours.ts` (+ test), `routes/tasks.ts`.

- `farm_work_entry_events`: id, entry_id, member_id, member_name, task_id, task_title, work_date, action (added, changed, removed), old_minutes, new_minutes (nullable), by_id, by_name, at. Index on member_id plus work_date.
- `recordHours({ member, task, date, minutes, note, by })`: reads the entry, saves or deletes it, logs one event when something changed.
- `WorkedHours` gains `savedOn` (Auckland day last saved), `changed` (saved again after first added), `changedByName`.
- `GET /hours?from&to[&memberId]`: entries with job titles and the same flags. Crew get their own only.
- `GET /hours/history?from&to[&memberId]`: events, newest first. Crew get their own only.
- `PUT /hours/{memberId}/{taskId}` (Harnold): body `{date, hours}`; no 14 day limit for him.

### Task 2: Pick the day when adding hours (web)

Files: `components/plan/finish-sheets.tsx`, `hooks/use-finish-job.tsx`, `components/job-card-parts.tsx`.

- Hours sheet gets "Day worked": Today, Yesterday, then the last 14 days by name. Done starts on today; Add my hours starts on the job's planned day when that is in range.
- Job card hours line shows the marker per person.

### Task 3: Hours page (web)

Files: `pages/hours.tsx` (+ test), `components/hours/*`, `App.tsx`, menu.

- Week view, Monday first, with previous and next week.
- Harnold: a row per person with a total per day and a week total; a dot on days with entries added or changed later. Tap a person to see their days.
- Crew: their own days.
- A day lists job, hours and the marker; tap an entry to change it (crew: own, last 14 days; Harnold: anyone). History for the week below, newest first: "Fri 19 Dec 7:42 pm, Harnold changed Kit, Mow orchard rows, Wed 17: 2 h to 2.5 h".

### Task 4: Test page and checks

- Stand-in server gets the new endpoints and sample history; rebuild and update the artifact.
- Web, API and planner rules suites green, root typecheck clean.
