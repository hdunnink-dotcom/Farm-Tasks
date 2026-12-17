# Wide Hours View and Timesheets Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On a PC, Harnold sees a week or month of everyone's hours by person, day, work type and job. Anyone can log hours that aren't on a job (work type, activity and notes). Harnold prints monthly timesheets laid out like the budget sheet's payroll PDFs.

**Architecture:**
- **Server:**
  - Work entries gain `activity` and `category` columns. `category` is used for hours that aren't on a job; their task ids start with `other-`.
  - `GET /hours` sends each entry's work type and block. Job hours get them from the task list. Other hours get them from the stored category.
  - A new `PUT /hours/me/other` saves other hours. Notes go up to 1000 characters.
- **Web:**
  - Summary helpers (`lib/hours-summary.ts`).
  - A `HoursWide` view for managers on screens 1280 px and wider.
  - An "Add other hours" form, with activity and note fields in the Change editor.
  - A print section for monthly timesheets (hours only).
- **Not in this plan:** money, budget against actual, emailing, the Smartly file and budget sheet rows. They come in the next plan, "Month approval and sending".

**Tech Stack:** Express, Drizzle and Neon, OpenAPI codegen, React, Vite, react-query and Tailwind, with Vitest and Testing Library.

**Spec:** No spec file. The spec is Harnold's chat requests:
1. "The hours tab is mostly viewed on an ultra-wide screen, so add a lot more detail to it when viewed on PC so I have a clear overview per week and month of what work and for how long each has been working on." Grouping answer: "Job and work type (Recommended)" (each job plus its category and block, with totals like "Orchard 42 h this month").
2. "yes start building, but we did discuss print and export in the form as sending payrolls report to everyone and Gary and Carlene. Check how they are build up in the scripts from the budget sheet ... there are also notes on it may add this option as well especially for me as my tasks are often not in this app but my hours should also go trough this app in the future."
   - Examples given: "Timesheet - Harnold - September 2026" and "Payroll & Timesheet Summary - September 2026", made by PayrollEmail.gs v13.
   - Their columns: DATE, PROJECT, ACTIVITY, HRS, NOTES / WORK DONE, TOTAL HOURS, then TOTALS BY CATEGORY. Entries with no project show as "Unallocated". The ref is "PAY-SEP-2026".
3. `docs/plans/2026-12-planner-and-hours-plan.md`, sections "Phase 3", "Phase 4" and "Hours reports (decided 17 Dec)": the app sends the reports; pay rates are read from the Assumptions tab at send time and never stored in the repo.

## Global Constraints

- Branch `claude/admiring-pasteur-n2vo2t`. Never push to main or merge. No PR. A push to main runs DB migrations.
- The repo is public:
  - Fixtures use made-up names (Kit, Lou, Sam).
  - No pay rates, emails, payroll codes or budget sheet ids in code, tests or docs.
- Crew only ever get their own hours. Crew may record hours for today and the 14 days before. Harnold may correct any day (existing rules).
- Copy is NZ English, with no underscores and no em or en dashes in text people read.
  - On screen, hours show with `hoursText` and " h".
  - On print, hours show with two decimals ("8.00") and "hrs".
- The phone and narrow-screen Hours page keeps working as it does today. The new "Add other hours" form is the only addition there.
- Test commands:
  - Web: `cd artifacts/farm-planner-web && npx vitest run` and `npx tsc --noEmit -p .`.
  - API: `cd artifacts/api-server && DATABASE_URL=postgres://x:x@localhost:5432/x npx vitest run`. The 10 orchard-calendar DB tests always fail.
  - Rules: `cd lib/planner-rules && npx vitest run`.
  - Root: `pnpm run typecheck`.

## Review Focus

1. Harnold corrects someone's other hours, which have no job: the change saves. It must not fail with "Job not found." (T2 test).
2. Hours on a job that has since been deleted, and other hours with no work type, still count. They show under "Unallocated" with their saved title (T1 and T3 tests).
3. The task list can't be read: `GET /hours` still returns the hours, with work type and block blank for job hours, and logs a warning (T1 test).
4. Months of 28, 30 and 31 days, and moving from December to January: the right day columns and labels (T3 and T4 tests).
5. A long note (up to 1000 characters) saves, and wraps on the printed timesheet instead of running off the page (T2 test; print CSS in T7, checked by screenshot).

---

### Task 1: Work type, block and activity on hours entries

**Files:**
- Modify: `lib/db/src/schema/farm-tasks.ts`. Add to `farmWorkEntries`: `activity text not null default ''` and `category text not null default ''`. Add `activity` to `farmWorkEntryEvents` only if that table already holds the task title; otherwise leave it.
- Create: migration `lib/db/drizzle/0010_work_entry_activity.sql`, made the same way as `0009_stock` (with the temporary relative drizzle config). Delete that config after.
- Modify: `lib/api-spec/openapi.yaml`. `HoursEntry` gains required `category`, `location` and `activity` strings. In `HoursInput`, `note.maxLength` goes to 1000, and it gains an optional `activity` (maxLength 60). Then run codegen.
- Modify: `artifacts/api-server/src/lib/work-entries.ts`:
  - `toEntry` returns `activity` and `category`;
  - `recordHours` takes optional `activity` and `category` (both kept as they are when not passed).
- Modify: `artifacts/api-server/src/routes/hours.ts`
- Test: `artifacts/api-server/src/routes/hours.test.ts`
- Fix fixtures: add `category: '', location: '', activity: ''` to the `HoursEntry` builders in `farm-planner-web/src/components/hours/hours-view.test.tsx` and `src/lib/hours-week.test.ts`.

**Interfaces:**
- Produces:
  - `HoursEntry.category`: for an `other-` entry, the stored category; otherwise the job's `group`, or `""` when the job is gone.
  - `HoursEntry.location`: the job's `location` trimmed, `""` for other hours or a missing job.
  - `HoursEntry.activity`: the stored activity, or `""`.
  - `isOtherHoursId(taskId: string): boolean`, exported from `lib/work-entries.ts`. It is true when the id starts with `other-`.

- [ ] **Step 1: Write the failing tests** in `hours.test.ts`. Add `listSheetTasks: state.listTasks` to the farm-sheet mock, defaulting to `[{ id: "a", group: "Orchard", location: " Apple block " }]`.
  - `adds each job's work type and block, blank for a job that is gone`: entries on `a` and `gone` give `[["Orchard","Apple block"],["",""]]` for `[category, location]`.
  - `uses the saved work type for hours that are not on a job`: the entry `{ taskId: "other-admin-general-admin", category: "Admin", activity: "General admin" }` gives `category "Admin"`, `location ""` and `activity "General admin"`. The task list is not used for it.
  - `still gives the hours when the job list can't be read`: `listTasks` rejects, the status is 200, and the entry has `category ""` and `location ""`.

- [ ] **Step 2: Run them.** `cd artifacts/api-server && DATABASE_URL=postgres://x:x@localhost:5432/x npx vitest run src/routes/hours.test.ts`. Expected: the 3 new tests FAIL.

- [ ] **Step 3: Implement** the schema, the migration, the spec and codegen, `work-entries.ts`, and in `hours.ts`:
  - a private `jobDetails(log)` that reads `listSheetTasks()` into a `Map(id → { category, location })`;
  - on error it calls `log.warn({ err }, "Could not read jobs for the hours")` and returns an empty map;
  - it runs alongside `listHoursPeriod` in `Promise.all`.

- [ ] **Step 4: Run them again.** Expected: PASS. Then run `pnpm run typecheck` (exit 0) and the web suite (all pass) after the fixture fix.

- [ ] **Step 5: Commit.** `git commit -m "Hours: work type, block and activity on each entry"` (with the session trailer).

---

### Task 2: Saving other hours, activity and long notes

**Files:**
- Modify: `lib/api-spec/openapi.yaml`. Add a new path `PUT /hours/me/other` (operationId `setMyOtherHours`), with body schema `OtherHoursInput { date: string; hours: number; category: string (minLength 1, maxLength 60); activity?: string (maxLength 60); note?: string (maxLength 1000) }`. It returns `HoursEntry`. Then run codegen.
- Modify: `artifacts/api-server/src/routes/hours.ts`. Add the new route. In `PUT /hours/:memberId/:taskId`, handle `other-` ids.
- Modify: `artifacts/api-server/src/routes/tasks.ts`. `PUT /tasks/:taskId/hours/me` passes `activity` through.
- Modify: `artifacts/api-server/src/lib/work-entries.ts`. Add `otherHoursId(category: string, activity: string): string`. It returns `other-` plus a lowercase slug of `category`, a `-`, and a slug of `activity` (a-z, 0-9 and `-` only, at most 80 characters). For example, `("Admin", "General admin")` gives `other-admin-general-admin`.
- Test: `artifacts/api-server/src/routes/hours.test.ts`. Also extend the existing `tasks-hours` test file if it covers `/hours/me`.

**Interfaces:**
- Consumes: T1's columns and `isOtherHoursId`.
- Produces: `setMyOtherHours(input: OtherHoursInput): Promise<HoursEntry>` (generated client) and `otherHoursId`.
  - The task title stored is `category` alone, or `${category}: ${activity}` when there is an activity.
  - One entry per person, category, activity and day. Saving again replaces it, like job hours.

- [ ] **Step 1: Write the failing tests.**
  - `saves hours that are not on a job, with work type, activity and note`: Kit PUTs `{ date: TODAY, hours: 2, category: "Admin", activity: "General admin", note: "Reply emails" }`. Then `recordHours` is called with `taskId "other-admin-general-admin"`, `taskTitle "Admin: General admin"`, `category "Admin"`, `activity "General admin"`, `minutes 120` and `memberId "kit"`. The status is 200.
  - `refuses other hours with no work type, or a day too long ago for crew`: no category gives 400; for Kit, `date` 15 days ago gives 400. Harnold may save 15 days ago.
  - `takes a note of 1000 characters, not 1001`.
  - `lets Harnold correct someone's other hours`:
    - `findWorkEntry` returns Kit's entry on `other-admin-general-admin`;
    - Harnold PUTs `/hours/kit/other-admin-general-admin` with `{ date, hours: 3 }`;
    - the status is 200, `findTask` is not called, and `recordHours` keeps `memberName "Kit"`, `category "Admin"` and `activity "General admin"`.
    - With no saved entry, it gives 404 `{ error: "Hours not found." }`.
  - `keeps the activity sent with job hours`: in the `/tasks/:taskId/hours/me` test, `activity: "Mowing"` reaches `recordHours`.

- [ ] **Step 2: Run them.** Expected: FAIL. The route does not exist, and the correction gives 404 "Job not found.".

- [ ] **Step 3: Implement** the spec and codegen, `otherHoursId`, the new route (same `checkHours` rules as `/tasks/:taskId/hours/me`), the `other-` branch in the Harnold correction route, and the activity pass-through.

- [ ] **Step 4: Run them again,** plus the whole API suite. Expected: PASS, apart from the 10 known DB tests.

- [ ] **Step 5: Commit.** `git commit -m "Hours: other hours with work type, activity and notes"`

---

### Task 3: Summary helpers

**Files:**
- Create: `artifacts/farm-planner-web/src/lib/hours-summary.ts`
- Test: `artifacts/farm-planner-web/src/lib/hours-summary.test.ts`

**Interfaces:**
- Consumes: `HoursEntry` (T1), plus `weekStart`, `dayName` and `hoursText` (`lib/hours-week.ts`) and `shiftDay` (`lib/my-hours.ts`).
- Produces:
  - `type HoursMode = 'week' | 'month'`
  - `monthStart(date: string): string`
  - `periodRange(mode, start): { from: string; to: string; days: string[] }`. Week mode runs Monday to Sunday from `weekStart(start)`. Month mode runs from the 1st to the last day.
  - `shiftPeriod(mode, start, by: -1 | 1): string` gives the new `from`.
  - `periodLabel(mode, start): string`. Month mode gives `December 2026`. Week mode gives `${dayName(first)} to ${dayName(last)}`.
  - `UNALLOCATED = 'Unallocated'`
  - `type JobRow = { taskId; title; location; perMember: Record<string, number>; total }`
  - `type WorkTypeGroup = { category; perMember: Record<string, number>; total; jobs: JobRow[] }`
  - `workBreakdown(entries): WorkTypeGroup[]`
  - `dayTotals(entries, days): Record<string, number>`
  - `type PersonSummary = { memberId; memberName; total; days }`
  - `personSummaries(entries): PersonSummary[]` (by name)
  - `payRef(monthFrom: string): string`. For example, `'2026-09-01'` gives `'PAY-SEP-2026'`.
  - `printHours(hours: number): string` rounds to a quarter and prints 2 decimals (`8` gives `'8.00'`, `3.75` gives `'3.75'`).
  - `type TimesheetRow = { date: string; category: string; activity: string; job: string; hours: number; note: string }`
  - `timesheetRows(entries, memberId): TimesheetRow[]`. Rows are sorted by date, then category, then activity.
    - `category` is `entry.category || UNALLOCATED`.
    - `job` is the entry's `taskTitle` for job hours, and `""` for other hours.
  - `categoryTotals(rows: TimesheetRow[]): Array<{ category: string; hours: number }>`, sorted by name.

- [ ] **Step 1: Write the failing tests.** Use an `entry()` builder with all `HoursEntry` fields.
  - `gives the month range and label, for 28, 30 and 31 day months`:
    - `periodRange('month','2027-02-10')` gives from `2027-02-01` to `2027-02-28` (28 days);
    - `'2026-11-30'` gives 30 days and `'2026-12-17'` gives 31;
    - `periodLabel('month','2026-12-01')` is `'December 2026'`.
  - `steps months across the new year, and weeks by seven days`:
    - `shiftPeriod('month','2026-12-01',1)` is `'2027-01-01'`, and `-1` from `'2027-01-01'` is `'2026-12-01'`;
    - `shiftPeriod('week','2026-12-14',1)` is `'2026-12-21'`;
    - `periodRange('week','2026-12-17')` runs from `2026-12-14` to `2026-12-20`.
  - `groups hours by work type then job, biggest first, with per person totals`:
    - entries: a/Orchard/Apple block, Kit 2 h and Lou 3 h; b/Maintenance, Kit 6 h; c/Orchard, Kit 0.5 h;
    - expect `[['Maintenance',6],['Orchard',5.5]]`;
    - Orchard jobs are `[['a',5],['c',0.5]]`, Orchard `perMember` is `{kit:2.5, lou:3}`, and job a has `title 'Mow rows'`, `location 'Apple block'` and `perMember {kit:2, lou:3}`.
  - `puts hours with no work type under Unallocated`: `category ''` gives a group named `'Unallocated'`, with its hours.
  - `shows a renamed job once, with the newest title`.
  - `totals each day and each person, counting days worked`.
  - `builds a person's timesheet rows and category totals`:
    - with Kit's other hours (Admin, General admin, 1 h, note 'Reply emails') and a job entry (Orchard, Mow rows, 2 h), on the same day, the rows are sorted Admin before Orchard;
    - the job is `''` for the other hours and `'Mow rows'` for the job entry;
    - `categoryTotals` gives `[{category:'Admin',hours:1},{category:'Orchard',hours:2}]`;
    - Lou's entries are left out.
  - `formats print hours and the pay ref`: `printHours(8)` is `'8.00'`, `printHours(137.25)` is `'137.25'`, and `payRef('2026-09-01')` is `'PAY-SEP-2026'`.

- [ ] **Step 2: Run it.** `cd artifacts/farm-planner-web && npx vitest run src/lib/hours-summary.test.ts`. Expected: FAIL, the module is not found.

- [ ] **Step 3: Implement** `lib/hours-summary.ts`.
  - The month label uses `Intl.DateTimeFormat('en-NZ', { month: 'long', year: 'numeric', timeZone: 'UTC' })`.
  - Groups and jobs sort by total, highest first, then by name.
  - A job's title and location come from its latest-dated entry.

- [ ] **Step 4: Run it again.** Expected: PASS.

- [ ] **Step 5: Commit.** `git commit -m "Hours: week, month and timesheet helpers"`

---

### Task 4: The wide view

**Files:**
- Create: `artifacts/farm-planner-web/src/components/hours/hours-wide.tsx`
- Create: `artifacts/farm-planner-web/src/hooks/use-wide-screen.ts`
- Modify: `artifacts/farm-planner-web/src/components/hours/hours-view.tsx`. Export `PersonDays`, and give it a `totalLabel = 'Week total'` prop in place of the fixed text.
- Test: `artifacts/farm-planner-web/src/components/hours/hours-wide.test.tsx`

**Interfaces:**
- Consumes: T3's helpers, plus `PersonDays`, `canEditHours`, `historyLine`, `teamWeek` and `hoursText`.
- Produces:
  - `useWideScreen(minWidth = 1280): boolean`, built on `matchMedia('(min-width: 1280px)')` with a change listener. It is false when `matchMedia` is missing.
  - `HoursWide(props: { meId: string; today: string; mode: HoursMode; start: string; entries: HoursEntry[]; history: HoursEvent[]; onMode: (mode: HoursMode) => void; onPeriod: (by: -1 | 1) => void; onEdit: (entry: HoursEntry, hours: number) => Promise<unknown>; onPrint: (memberId: string | null) => void })`.

**Layout (top to bottom):**
1. A bar:
   - Week and Month buttons (`aria-pressed`).
   - "Previous week" and "Next week" buttons, or "Previous month" and "Next month". Next is disabled when `start >= periodRange(mode, today).from`.
   - The `periodLabel`.
   - In month mode only, a "Print timesheets" button that calls `onPrint(null)`.
2. Summary cards (`hours-summary`):
   - "Team total" (`summary-total`).
   - One card per person (`summary-person-<id>`) with the name, "X h" and "N days".
   - One card per work type (`summary-type-<category>`) with the name and "X h".
3. A person by day grid (`wide-grid`):
   - Day columns are headed by `shortDay`, with weekends shaded, then a Total column.
   - Rows are `wide-row-<id>`, cells are `wide-cell-<id>-<date>`, and the row total is `wide-row-total-<id>`.
   - The late dot shows as it does today.
   - A last row "All" has `wide-day-total-<date>` cells.
   - Each name is a button that selects that person; a second click clears the choice.
4. Two columns (`xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]`):
   - Left: "Work by job" (`work-breakdown`). The header has one column per person, then Total.
     - Each work type row is `type-row-<category>`, in bold, with its subtotals.
     - Under it, job rows (`job-row-<taskId>`): the title, the location muted, `job-cell-<taskId>-<memberId>` cells, and the total.
     - When a person is selected, their column is highlighted.
   - Right:
     - The selected person's `PersonDays` (`totalLabel` "Month total" in month mode). In month mode it has a "Print <Name>'s timesheet" button that calls `onPrint(id)`.
     - With no one selected, the hint "Click a name to see their days and change hours."
     - Then "Changes this week" or "Changes this month", with the history lines.
5. With no entries, the grid and breakdown are replaced by "No hours this week." or "No hours this month."

- [ ] **Step 1: Write the failing tests.** The fixtures cover Kit and Lou in December 2026:
  - Kit: 2 h Mow rows (`a`, Orchard, Apple block) on 14 Dec, and 6 h Fence fix (`b`, Maintenance) on 16 Dec.
  - Lou: 3 h Mow rows on 14 Dec.

  Tests:
  - `month view shows every day of December and the totals`:
    - 31 day headers;
    - `wide-row-total-kit` is 8 and `wide-day-total-2026-12-14` is 5;
    - `summary-total` has "11 h";
    - `summary-person-kit` has "8 h" and "2 days";
    - `summary-type-Orchard` has "5 h";
    - "December 2026" is shown.
  - `week view shows seven days`.
  - `breaks the work down by work type and job, per person`:
    - Maintenance comes before Orchard;
    - `job-row-a` has "Mow rows" and "Apple block";
    - `job-cell-a-lou` is 3 and `job-cell-b-lou` is empty.
  - `clicking a name shows their days with Change, a month total and a print button`:
    - `hours-week-total` reads "Month total: 8 h";
    - "Print Kit's timesheet" calls `onPrint('kit')`;
    - a second click on Kit brings the hint back.
  - `switches mode and period, but not past this month`:
    - "Week" calls `onMode('week')`;
    - "Next month" is disabled for start 2026-12-01 and today 2026-12-17;
    - "Previous month" calls `onPeriod(-1)`;
    - "Print timesheets" calls `onPrint(null)`.
  - `says when there are no hours`.

- [ ] **Step 2: Run it.** `npx vitest run src/components/hours/hours-wide.test.tsx`. Expected: FAIL.

- [ ] **Step 3: Implement.** The grid sits in an `overflow-x-auto` wrapper. Cells use `whitespace-nowrap`, and day cells are empty for 0.

- [ ] **Step 4: Run it again,** plus `hours-view.test.tsx`. Expected: PASS.

- [ ] **Step 5: Commit.** `git commit -m "Hours: wide week and month view"`

---

### Task 5: Add other hours, and activity and notes in Change

**Files:**
- Create: `artifacts/farm-planner-web/src/lib/hours-activities.ts`. It exports `HOURS_ACTIVITIES: readonly string[]` = `['General admin', 'Staff and contractor coordination', 'Planning and research', 'Staff meetings', 'Mowing', 'Tree care', 'Spraying', 'Weed control', 'Planting', 'Hand release', 'Fencing', 'Water', 'Trapping', 'Harvest', 'Vehicle and equipment maintenance', 'Other']`.
- Create: `artifacts/farm-planner-web/src/components/hours/other-hours-form.tsx`
- Modify: `artifacts/farm-planner-web/src/components/hours/hours-view.tsx`. `EntryRow`'s editor gains Activity (an input with a datalist of `HOURS_ACTIVITIES`) and Note (a textarea, max 1000). It shows the activity and the note under the title.
  - `onEdit` becomes `(entry, change: { hours: number; activity: string; note: string }) => Promise<unknown>`. Update `HoursView`, `HoursWide` and the page to match.
- Tests: `other-hours-form.test.tsx`, plus updates to `hours-view.test.tsx`.

**Interfaces:**
- Produces: `OtherHoursForm(props: { today: string; earliest: string; workTypes: string[]; onSave: (input: { date: string; hours: number; category: string; activity: string; note: string }) => Promise<unknown> })`.
  - `earliest` is today minus 14 days for crew and `''` (no limit) for Harnold.
  - The fields are Day (date input, max today), Work type (select), Activity (input with a datalist), Hours (number, step 0.25) and Note (textarea).
  - The button is "Add hours".
  - Problems (exact copy):
    - "Pick a work type."
    - "Hours must be 0.25 to 16 in quarter hours."
    - "Pick today or a day in the last 14 days."
  - After a save the form clears, keeping the Day and the Work type.

- [ ] **Step 1: Write the failing tests.**
  - `other-hours-form.test.tsx`:
    - `saves other hours with work type, activity and note`: fill in Admin, "General admin", 1.5 and "Reply emails", then click Add hours; `onSave` is called with `{ date: today, hours: 1.5, category: 'Admin', activity: 'General admin', note: 'Reply emails' }`.
    - `asks for a work type and quarter hours`: the exact copy above shows, and `onSave` is not called.
    - `refuses a day before the earliest`.
  - `hours-view.test.tsx` (the `changes an entry` test): it now also sets Activity "Mowing" and Note "Top rows". `onEdit` gets `{ hours: 2.5, activity: 'Mowing', note: 'Top rows' }`.

- [ ] **Step 2: Run them.** Expected: FAIL.

- [ ] **Step 3: Implement** the form, the activities list and the `EntryRow` changes.

- [ ] **Step 4: Run them again,** plus the web suite and tsc. Expected: PASS.

- [ ] **Step 5: Commit.** `git commit -m "Hours: add other hours; activity and notes on hours"`

---

### Task 6: Page wiring

**Files:**
- Modify: `artifacts/farm-planner-web/src/pages/hours.tsx`
- Test: `artifacts/farm-planner-web/src/pages/hours.test.tsx` (new)

**Behaviour:**
- `const wide = useWideScreen() && Boolean(me?.isManager)`.
- State is `mode` (default `'week'`) and `start` (default `weekStart(today)`). The query params come from `periodRange(mode, start)`.
- Switching to month sets `start` to `monthStart(start)`. Switching to week sets `start` to `weekStart(min(today, periodRange('month', start).to))`. When `wide` turns false in month mode, the page goes to week mode at `weekStart(today)`.
- The container is `max-w-3xl` normally, and `max-w-[2400px]` when wide.
- `OtherHoursForm` shows for every member, under a "Hours not on a job" heading. It goes above the history on the narrow view, and in the right column on the wide view.
  - Its `workTypes` are the farm settings groups, from the same hook the job form uses.
  - Its save calls `setMyOtherHours` and shows the toast "Hours saved.". Then it invalidates `['/api/hours']`.
  - Server errors show with `serverMessage(cause, 'Could not save the hours.')`.
- Edit:
  - Harnold uses `setMemberTaskHours(entry.memberId, entry.taskId, { date, hours, activity, note })` for any entry.
  - Crew use `setMyOtherHours({ date, hours, category: entry.category, activity, note })` for `other-` entries, and `setMyTaskHours` otherwise.
  - If the activity changed on another-hours entry, the old entry is removed (hours 0) after the new one saves. Its id includes the activity.
- `onPrint` sets `printing` (`'all'` or a member id). The page then shows `TimesheetPrint` (T7) and calls `window.print()` in an effect. It clears `printing` on `afterprint`.

- [ ] **Step 1: Write the failing tests.**
  - Mock `@workspace/api-client-react` (`listHours`, `getListHoursQueryKey`, `setMyOtherHours`, `setMyTaskHours`, `setMemberTaskHours`), `use-me`, the farm settings hook and `@clerk/react`. Stub `window.matchMedia`.
  - `Harnold on a wide screen gets the wide view and can load a month`: clicking "Month" leads to `listHours` being called with this month's 1st and last day.
  - `a narrow screen keeps the normal week view`: there is no "Month" button.
  - `narrowing the window in month view goes back to this week`.
  - `crew never get the wide view`.
  - `anyone can add other hours`: as crew, Add hours calls `setMyOtherHours` with the form values.
  - `changing the activity on other hours moves them to the new activity`:
    - `setMyOtherHours` is called with the new activity;
    - then the old `other-` entry is saved with hours 0;
    - `setMyTaskHours` is not called.

- [ ] **Step 2: Run them.** Expected: FAIL.

- [ ] **Step 3: Implement** the Behaviour.

- [ ] **Step 4: Run them again,** plus the full web suite and tsc. Expected: PASS.

- [ ] **Step 5: Commit.** `git commit -m "Hours page: wide view, other hours and printing"`

---

### Task 7: Printable timesheets

**Files:**
- Create: `artifacts/farm-planner-web/src/components/hours/timesheet-print.tsx`
- Modify: `artifacts/farm-planner-web/src/index.css`. Add `@page timesheet { size: A4 portrait; margin: 14mm }`. In print, show `.print-timesheets` with `page: timesheet` and hide the shell, as for the spray list. `.timesheet-page + .timesheet-page { break-before: page }`. Notes wrap (`overflow-wrap: anywhere`).
- Test: `artifacts/farm-planner-web/src/components/hours/timesheet-print.test.tsx`

**Interfaces:**
- Consumes: T3's `timesheetRows`, `categoryTotals`, `personSummaries`, `printHours`, `payRef` and `periodLabel`.
- Produces: `TimesheetPrint(props: { monthStart: string; entries: HoursEntry[]; memberId: string | null; preparedOn: string })`. A `null` `memberId` means a summary page first, then one page per person with hours.

**Layout:** this copies PayrollEmail.gs v13, with hours only. Money, budget and sending come in the next plan.
- **Header on each page:**
  - "Mahakaruna Farm" over "Ngatimoti · Nelson · New Zealand · BioGro Certified".
  - On the right, "Timesheet - <Name> - <Month Year>" (or "Hours Summary - <Month Year>") and "Ref: <payRef>".
  - A green rule under the header (`#3d5a3e`). Section labels in brown (`#8b6f47`).
- **Person page:**
  - A bar with the name and "<printHours> hrs".
  - A table with the columns Date ("01 Sep"), Work type, Activity, Job, Hrs and Notes / work done.
  - A "Total hours" row.
  - "Totals by work type", with a Work type and Hours table and a Total row.
  - The footer "Mahakaruna Farm | Ngatimoti, Nelson, NZ | Ref: <payRef>".
- **Summary page** (printing all):
  - "Prepared: <d MMMM yyyy>".
  - "Hours by person": Name, Days, Hours and Total.
  - "Hours by work type": Work type and Hours, with a total.
- `data-testid`s: `timesheet-page-<memberId>`, `timesheet-summary`, `timesheet-row` and `timesheet-total`.

- [ ] **Step 1: Write the failing tests** with September 2026 fixtures for Kit (job and other hours, one entry with no work type) and Lou.
  - `prints one person's timesheet like the payroll PDF`:
    - with `memberId 'kit'`, one page;
    - the heading is "Timesheet - Kit - September 2026" and the ref is "Ref: PAY-SEP-2026";
    - the rows are in date order, the dates read "01 Sep", and there is an "Unallocated" row;
    - `timesheet-total` reads "8.00";
    - the totals by work type are listed by name.
  - `prints a summary then a page per person`: with `memberId null`, `timesheet-summary` comes first and lists Kit and Lou with their days and hours; then `timesheet-page-kit` and `timesheet-page-lou` follow, in name order.
  - `leaves out people with no hours that month`.

- [ ] **Step 2: Run it.** Expected: FAIL.

- [ ] **Step 3: Implement** the component and the print CSS.

- [ ] **Step 4: Run it again,** the whole web suite, tsc, the API and rules suites, and `pnpm run typecheck`. Expected: all pass, apart from the 10 known DB tests.

- [ ] **Step 5: Commit.** `git commit -m "Hours: printable monthly timesheets"`

- [ ] **Step 6: Update the test page.**
  - Stand-in `demo-api.js`:
    - `/api/hours` gets `category`, `location` and `activity`, plus a month of made-up hours for the stand-in crew (4 or 5 jobs, 3 work types, some other hours with long notes);
    - add `PUT /api/hours/me/other`.
  - Rebuild the bundle.
  - Browser check at 2560 x 1080 as Harnold: week, month, clicking a name, Add other hours, and printing to PDF (A4 portrait, notes wrapping). Check at 390 px that the old view and the form show.
  - Update artifact `bdc978c0-2d5d-40a9-a698-670d047b79cd` with mode replace and label "Wide hours view and timesheets".

- [ ] **Step 7: Final review, one fix pass, push** to `claude/admiring-pasteur-n2vo2t`. No merge, no PR.

---

## Next plan: month approval and sending (not in this plan)

Per the master plan's "Hours reports (decided 17 Dec)":
- Approve month: write the Jibble-layout rows (Date, Name, Project, Activity, Hours, Notes) into "Actuals vs Budget" from row 190.
- Money: rates are read from the Assumptions tab at send time, never stored. That gives the person pages' "$/hr" and amounts, and the "Bank transfer summary".
- "Hours by category" budget against actual, read back from the sheet's "<Category> TOTAL" Budget and Actual rows.
- Send each person their timesheet, and Gary and Carlene the summary, through Harnold's Gmail. This needs the `gmail.send` scope added to the farm Google connection, and Harnold to reconnect once.
- The Smartly CSV for Harnold and Melissa. Invoice checks for Otto and Eli.
- Needs from Harnold: how the app's work types map to the sheet's projects (Farm managment, Orchards, Gully mainenance, Natives Prep/Planting, New Projects Exploration, Property & Grounds, Others).
