# Wide Hours View Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On a PC screen, Harnold's Hours page shows a week or a whole month: who worked which days, and how long each person spent on each job and work type.

**Architecture:** `GET /hours` adds each job's work type (the task's group) and block (the task's location) to every hours entry, looked up from the task list. The web app gets pure summary helpers (`lib/hours-summary.ts`) and a new `HoursWide` component. The Hours page shows `HoursWide` to managers on screens 1280 px and wider, and keeps the current `HoursView` everywhere else.

**Tech Stack:** Express and Drizzle API, OpenAPI codegen (`lib/api-zod`, `lib/api-client-react`), React, Vite, react-query and Tailwind, with Vitest and Testing Library.

**Spec:** No spec file. The spec is Harnold's request in chat, with his answer:
- Request: "The hours tab is mostly viewed on an ultra-wide screen, so add a lot more detail to it when viewed on PC so I have a clear overview per week and month of what work and for how long each has been working on."
- Answer on grouping: "Job and work type (Recommended)". The option read: "Each job plus its category (Orchard, Pasture, Garden, Maintenance and so on) and block. The server looks these up from the task list. Gives totals like 'Orchard 42 h this month'."

Rulings made without a spec file are provisional.

## Global Constraints

- Branch `claude/admiring-pasteur-n2vo2t`. Never push to main or merge. No PR.
- The repo is public. Test fixtures use made-up names (Kit, Lou, Sam) only. No pay rates, no payroll codes.
- Crew still only ever get their own hours from `GET /hours`. The wide view is for managers (`me.isManager`).
- Copy is NZ English, with no underscores and no em or en dashes in text people read. Hours show with `hoursText` and an " h" suffix.
- The phone and narrow-screen Hours page behaves exactly as it does today.
- Test commands:
  - Web: `cd artifacts/farm-planner-web && npx vitest run` and `npx tsc --noEmit -p .`.
  - API: `cd artifacts/api-server && DATABASE_URL=postgres://x:x@localhost:5432/x npx vitest run`. The 10 orchard-calendar DB tests always fail.
  - Root: `pnpm run typecheck`.

## Review Focus

1. Hours on a job that has since been deleted: the hours still count. The job shows under "No work type" with the title saved on the hours (T1, T2 tests).
2. The task list can't be read: `GET /hours` still returns the hours, with a blank work type and block, and logs a warning (T1 test).
3. Months of 28, 30 and 31 days, and moving from December to January: the grid has the right day columns and the right label (T2, T3 tests).
4. A job renamed between entries: it shows as one row with the newest title, not two rows (T2 test).
5. The window narrows below 1280 px while Month is showing: the page falls back to the normal week view of the current week, never a blank page (T4 test).

---

### Task 1: Work type and block on each hours entry

**Files:**
- Modify: `lib/api-spec/openapi.yaml` (the `HoursEntry` schema)
- Modify: `artifacts/api-server/src/routes/hours.ts`
- Test: `artifacts/api-server/src/routes/hours.test.ts`
- Modify fixtures: `artifacts/farm-planner-web/src/components/hours/hours-view.test.tsx` and `artifacts/farm-planner-web/src/lib/hours-week.test.ts` (add `category: '', location: ''` to the `HoursEntry` builders)

**Interfaces:**
- Produces: `HoursEntry.category: string` (the task's `group`, `""` when the job is gone or unknown) and `HoursEntry.location: string` (the task's `location` trimmed, `""` when gone). Both are required in the schema.

- [ ] **Step 1: Write the failing tests** in `hours.test.ts`. Add `listSheetTasks: state.listTasks` to the `../lib/farm-sheet` mock, with the default `state.listTasks.mockResolvedValue([{ id: "a", group: "Orchard", location: " Apple block " }])`.

```ts
it("adds each job's work type and block, blank for a job that is gone", async () => {
  state.listHoursPeriod.mockResolvedValue({ entries: [
    { memberId: "kit", memberName: "Kit", taskId: "a", taskTitle: "Mow rows", date: "2026-12-14", hours: 2, note: "", savedOn: "2026-12-14", changed: false, changedByName: "" },
    { memberId: "kit", memberName: "Kit", taskId: "gone", taskTitle: "Old job", date: "2026-12-15", hours: 1, note: "", savedOn: "2026-12-15", changed: false, changedByName: "" },
  ], history: [] });
  const response = await request("GET", "/hours?from=2026-12-14&to=2026-12-20");
  expect(response.body.entries.map((e: { category: string; location: string }) => [e.category, e.location]))
    .toEqual([["Orchard", "Apple block"], ["", ""]]);
});

it("still gives the hours when the job list can't be read", async () => {
  state.listHoursPeriod.mockResolvedValue({ entries: [
    { memberId: "kit", memberName: "Kit", taskId: "a", taskTitle: "Mow rows", date: "2026-12-14", hours: 2, note: "", savedOn: "2026-12-14", changed: false, changedByName: "" },
  ], history: [] });
  state.listTasks.mockRejectedValue(new Error("down"));
  const response = await request("GET", "/hours?from=2026-12-14&to=2026-12-20");
  expect(response.status).toBe(200);
  expect(response.body.entries[0]).toMatchObject({ category: "", location: "" });
});
```

The existing test "gives a worker their own hours only" still expects `entries: []`.

- [ ] **Step 2: Run it.** `cd artifacts/api-server && DATABASE_URL=postgres://x:x@localhost:5432/x npx vitest run src/routes/hours.test.ts`. Expected: the 2 new tests FAIL, because `category` is undefined.

- [ ] **Step 3: Implement.**
  - In `openapi.yaml`, add to `HoursEntry`: `category: { type: string, description: The job's work type (task group). Blank when the job is gone. }` and `location: { type: string, description: The job's block. Blank when the job is gone. }`. Add both to `required`.
  - Run `pnpm --filter ./lib/api-spec run codegen`.
  - In `routes/hours.ts`, add a private `async function jobDetails(log): Promise<Map<string, { category: string; location: string }>>` using `listSheetTasks()`. On error it calls `log.warn({ err }, "Could not read jobs for the hours")` and returns an empty map.
  - Run it alongside `listHoursPeriod` with `Promise.all`. Map each entry to `{ ...entry, category: details.get(entry.taskId)?.category ?? "", location: details.get(entry.taskId)?.location ?? "" }`.

- [ ] **Step 4: Run it again.** Expected: hours.test.ts all PASS.

- [ ] **Step 5: Fix the web fixtures and check types.** Add `category: '', location: ''` to the `entry` builders in `hours-view.test.tsx` and `hours-week.test.ts`. Run `pnpm run typecheck` (expected exit 0) and the web suite (expected all pass).

- [ ] **Step 6: Commit.** `git commit -m "Hours: send each job's work type and block"` (with the session trailer).

---

### Task 2: Summary helpers

**Files:**
- Create: `artifacts/farm-planner-web/src/lib/hours-summary.ts`
- Test: `artifacts/farm-planner-web/src/lib/hours-summary.test.ts`

**Interfaces:**
- Consumes: `HoursEntry` (with T1's `category` and `location`). Also `weekStart`, `weekDays` and `teamWeek` from `lib/hours-week.ts`, and `shiftDay` from `lib/my-hours.ts`.
- Produces:
  - `type HoursMode = 'week' | 'month'`
  - `monthStart(date: string): string` turns `2026-12-17` into `2026-12-01`.
  - `periodRange(mode: HoursMode, start: string): { from: string; to: string; days: string[] }`. Week mode runs Monday to Sunday from `weekStart(start)`. Month mode runs from the 1st to the last day of `start`'s month.
  - `shiftPeriod(mode: HoursMode, start: string, by: -1 | 1): string` gives the next or previous period's `from`.
  - `periodLabel(mode: HoursMode, start: string): string`. Month mode gives `December 2026`. Week mode gives the same text as today's `${dayName(first)} to ${dayName(last)}`.
  - `NO_WORK_TYPE = 'No work type'`
  - `type JobRow = { taskId: string; title: string; location: string; perMember: Record<string, number>; total: number }`
  - `type WorkTypeGroup = { category: string; perMember: Record<string, number>; total: number; jobs: JobRow[] }`
  - `workBreakdown(entries: HoursEntry[]): WorkTypeGroup[]`
  - `dayTotals(entries: HoursEntry[], days: string[]): Record<string, number>`
  - `type PersonSummary = { memberId: string; memberName: string; total: number; days: number }`
  - `personSummaries(entries: HoursEntry[]): PersonSummary[]`

- [ ] **Step 1: Write the failing tests.** Use an `entry()` builder like the one in hours-view.test.tsx, with `category` and `location`.

```ts
it('gives the month range and label, for 28, 30 and 31 day months', () => {
  expect(periodRange('month', '2027-02-10')).toMatchObject({ from: '2027-02-01', to: '2027-02-28' });
  expect(periodRange('month', '2027-02-10').days).toHaveLength(28);
  expect(periodRange('month', '2026-11-30').days).toHaveLength(30);
  expect(periodRange('month', '2026-12-17').days).toHaveLength(31);
  expect(periodLabel('month', '2026-12-01')).toBe('December 2026');
});
it('steps months across the new year, and weeks by seven days', () => {
  expect(shiftPeriod('month', '2026-12-01', 1)).toBe('2027-01-01');
  expect(shiftPeriod('month', '2027-01-01', -1)).toBe('2026-12-01');
  expect(shiftPeriod('week', '2026-12-14', 1)).toBe('2026-12-21');
  expect(periodRange('week', '2026-12-17')).toMatchObject({ from: '2026-12-14', to: '2026-12-20' });
});
it('groups hours by work type then job, biggest first, with per person totals', () => {
  const groups = workBreakdown([
    entry({ taskId: 'a', taskTitle: 'Mow rows', category: 'Orchard', location: 'Apple block', hours: 2 }),
    entry({ taskId: 'a', taskTitle: 'Mow rows', category: 'Orchard', location: 'Apple block', memberId: 'lou', memberName: 'Lou', hours: 3 }),
    entry({ taskId: 'b', taskTitle: 'Fence fix', category: 'Maintenance', hours: 6 }),
    entry({ taskId: 'c', taskTitle: 'Thin fruit', category: 'Orchard', hours: 0.5 }),
  ]);
  expect(groups.map((g) => [g.category, g.total])).toEqual([['Maintenance', 6], ['Orchard', 5.5]]);
  expect(groups[1].jobs.map((j) => [j.taskId, j.total])).toEqual([['a', 5], ['c', 0.5]]);
  expect(groups[1].perMember).toEqual({ kit: 2.5, lou: 3 });
  expect(groups[1].jobs[0]).toMatchObject({ title: 'Mow rows', location: 'Apple block', perMember: { kit: 2, lou: 3 } });
});
it('puts a job with no work type under No work type, and keeps its hours', () => {
  const groups = workBreakdown([entry({ taskId: 'gone', taskTitle: 'Old job', category: '', hours: 1 })]);
  expect(groups).toEqual([expect.objectContaining({ category: NO_WORK_TYPE, total: 1 })]);
});
it('shows a renamed job once, with the newest title', () => {
  const groups = workBreakdown([
    entry({ taskId: 'a', taskTitle: 'Mow', date: '2026-12-14', category: 'Orchard' }),
    entry({ taskId: 'a', taskTitle: 'Mow orchard rows', date: '2026-12-16', category: 'Orchard' }),
  ]);
  expect(groups[0].jobs).toHaveLength(1);
  expect(groups[0].jobs[0].title).toBe('Mow orchard rows');
});
it('totals each day and each person, counting days worked', () => {
  const list = [entry({ date: '2026-12-14', hours: 2 }), entry({ date: '2026-12-14', taskId: 'b', hours: 1 }), entry({ date: '2026-12-15', memberId: 'lou', memberName: 'Lou', hours: 4 })];
  expect(dayTotals(list, ['2026-12-14', '2026-12-15', '2026-12-16'])).toEqual({ '2026-12-14': 3, '2026-12-15': 4, '2026-12-16': 0 });
  expect(personSummaries(list)).toEqual([
    { memberId: 'kit', memberName: 'Kit', total: 3, days: 1 },
    { memberId: 'lou', memberName: 'Lou', total: 4, days: 1 },
  ]);
});
```

- [ ] **Step 2: Run it.** `cd artifacts/farm-planner-web && npx vitest run src/lib/hours-summary.test.ts`. Expected: FAIL, the module is not found.

- [ ] **Step 3: Implement** `lib/hours-summary.ts` with the Interfaces signatures.
  - The month label uses `Intl.DateTimeFormat('en-NZ', { month: 'long', year: 'numeric', timeZone: 'UTC' })` on the UTC date.
  - Groups sort by total, highest first, then by name. Jobs inside a group sort the same way.
  - A job's title and location come from its entry with the latest `date`.
  - `personSummaries` sorts by name.

- [ ] **Step 4: Run it again.** Expected: PASS.

- [ ] **Step 5: Commit.** `git commit -m "Hours: week and month summary helpers"`

---

### Task 3: The wide view

**Files:**
- Create: `artifacts/farm-planner-web/src/components/hours/hours-wide.tsx`
- Create: `artifacts/farm-planner-web/src/hooks/use-wide-screen.ts`
- Modify: `artifacts/farm-planner-web/src/components/hours/hours-view.tsx`. Export `PersonDays`, and give it a `totalLabel = 'Week total'` prop, used in place of the fixed "Week total" text.
- Test: `artifacts/farm-planner-web/src/components/hours/hours-wide.test.tsx`

**Interfaces:**
- Consumes: T2's helpers. `PersonDays`, `canEditHours`, `historyLine`, `teamWeek` and `hoursText`.
- Produces:
  - `useWideScreen(minWidth = 1280): boolean`, built on `window.matchMedia('(min-width: 1280px)')` with a change listener. It is false when `matchMedia` is missing.
  - `HoursWide(props: { meId: string; today: string; mode: HoursMode; start: string; entries: HoursEntry[]; history: HoursEvent[]; onMode: (mode: HoursMode) => void; onPeriod: (by: -1 | 1) => void; onEdit: (entry: HoursEntry, hours: number) => Promise<unknown> })`. Harnold only, so editing uses `isHarnold: true`.

**Layout (top to bottom):**
1. A bar with Week and Month buttons (`aria-pressed`), the previous and next buttons, and `periodLabel`.
   - The buttons are labelled "Previous week" and "Next week", or "Previous month" and "Next month".
   - Next is disabled when `start >= periodRange(mode, today).from`.
2. Summary cards (`data-testid="hours-summary"`):
   - "Team total" (`summary-total`).
   - One card per person (`summary-person-<memberId>`) with the name, "X h" and "N days".
   - One card per work type (`summary-type-<category>`) with the name and "X h".
3. A person by day grid (`wide-grid`): one column per day of the period, headed by `shortDay`, with Saturday and Sunday columns shaded. Then a Total column.
   - Rows are `wide-row-<memberId>`, cells are `wide-cell-<memberId>-<date>`, and the row total is `wide-row-total-<memberId>`.
   - The late-change dot shows as it does today (from `teamWeek` `lateDays`).
   - A last row "All" has `wide-day-total-<date>` cells.
   - Each name is a button that selects that person, and a second click clears the choice.
4. Below that, two columns (`xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]`):
   - Left: "Work by job" (`work-breakdown`). The header has one column per person, then Total.
     - Each work type row is `type-row-<category>`, in bold, with its subtotals.
     - Under it, job rows (`job-row-<taskId>`): the title, the location in muted text, `job-cell-<taskId>-<memberId>` cells, and the total.
     - When a person is selected, their column is highlighted.
   - Right: the selected person's `PersonDays` (`totalLabel` "Month total" in month mode), or the hint "Click a name to see their days and change hours." Below it, "Changes this week" or "Changes this month" with the history lines.
5. With no entries, the grid and breakdown are replaced by "No hours this week." or "No hours this month."

- [ ] **Step 1: Write the failing tests** in `hours-wide.test.tsx`. Use fixtures with Kit and Lou in December 2026: Kit has 2 h Mow rows (Orchard, Apple block) on 14 Dec and 6 h Fence fix (Maintenance) on 16 Dec. Lou has 3 h Mow rows on 14 Dec. Write these tests:
  - `month view shows every day of December and the totals`:
    - in `wide-grid`, 31 day headers;
    - `wide-row-total-kit` reads 8;
    - `wide-day-total-2026-12-14` reads 5;
    - `summary-total` contains "11 h";
    - `summary-person-kit` contains "8 h" and "2 days";
    - `summary-type-Orchard` contains "5 h";
    - the label "December 2026" is shown.
  - `week view shows seven days`: in week mode with start 2026-12-14, the grid has 7 day headers and the label is the week text.
  - `breaks the work down by work type and job, per person`:
    - `type-row-Maintenance` comes before `type-row-Orchard`, because it has the larger total;
    - `job-row-a` contains "Mow rows" and "Apple block";
    - `job-cell-a-lou` reads 3;
    - `job-cell-b-lou` is empty.
  - `clicking a name shows their days with Change, and a month total`:
    - click "Kit";
    - `hours-week-total` reads "Month total: 8 h";
    - a "Change" button is shown;
    - click "Kit" again and the hint comes back.
  - `switches mode and period, but not past this month`:
    - clicking "Week" calls `onMode('week')`;
    - "Next month" is disabled when start is 2026-12-01 and today is 2026-12-17;
    - "Previous month" calls `onPeriod(-1)`.
  - `says when there are no hours`: with no entries in month mode, it shows "No hours this month." and no `wide-grid`.

- [ ] **Step 2: Run it.** `npx vitest run src/components/hours/hours-wide.test.tsx`. Expected: FAIL, the module is not found.

- [ ] **Step 3: Implement** `use-wide-screen.ts`, the `PersonDays` export and its label prop, and `hours-wide.tsx` as laid out above. The grid sits in an `overflow-x-auto` wrapper. Cells use `whitespace-nowrap`, and day cells show nothing for 0.

- [ ] **Step 4: Run it again,** plus `hours-view.test.tsx`. Expected: PASS. The existing "Week total" assertion is unchanged.

- [ ] **Step 5: Commit.** `git commit -m "Hours: wide week and month view"`

---

### Task 4: Page wiring, test page, finish

**Files:**
- Modify: `artifacts/farm-planner-web/src/pages/hours.tsx`
- Test: `artifacts/farm-planner-web/src/pages/hours.test.tsx` (new)
- Stand-in for the test page (scratchpad, not the repo): `demo-api.js` `/api/hours` entries get `category` and `location`.

**Interfaces:**
- Consumes: `useWideScreen`, `HoursWide`, `periodRange`, `shiftPeriod`, `monthStart`, `HoursMode`.

**Behaviour:**
- `const wide = useWideScreen() && Boolean(me?.isManager)`.
- State is `mode` (default `'week'`) and `start` (default `weekStart(today)`).
- The query params come from `periodRange(mode, start)`.
- Switching to month sets `start` to `monthStart(start)`. Switching to week sets `start` to `weekStart(min(today, periodRange('month', start).to))`.
- When `wide` turns false while in month mode, the page goes to week mode at `weekStart(today)`.
- The container is `max-w-3xl` normally, and `max-w-[2400px]` when wide.
- The narrow `HoursView` keeps `monday = start` and `onWeek` maps to `shiftPeriod('week', ...)`.

- [ ] **Step 1: Write the failing tests** in `pages/hours.test.tsx`.
  - Mock `@workspace/api-client-react` (`listHours` resolving entries, `getListHoursQueryKey` returning `['/api/hours', params]`), `@/hooks/use-me` (manager Harnold), and `@clerk/react` (signed in).
  - Stub `window.matchMedia` to return `matches` from a variable.
  - `Harnold on a wide screen gets the wide view and can load a month`:
    - `matches = true`;
    - expect a "Month" button;
    - click it;
    - expect `listHours` to have been called with `{ from: '<this month>-01', to: <last day> }` (work out the dates from `aucklandDate(new Date())` with T2's `periodRange`).
  - `a narrow screen keeps the normal week view`: with `matches = false`, there is no "Month" button and `hours-week-total` or the team table renders as today.
  - `narrowing the window in month view goes back to this week`:
    - start wide;
    - click Month;
    - fire the matchMedia change listener with `matches = false`;
    - expect the last `listHours` call to be this week's Monday to Sunday.
  - `crew never get the wide view`: with a worker `me` and `matches = true`, there is no "Month" button.

- [ ] **Step 2: Run it.** `npx vitest run src/pages/hours.test.tsx`. Expected: FAIL, there is no Month button.

- [ ] **Step 3: Implement** the page changes as described in Behaviour.

- [ ] **Step 4: Run it again.** Expected: PASS. Then run the whole web suite, `npx tsc --noEmit -p .`, the API suite, and `pnpm run typecheck`. Expected: all pass, apart from the 10 known DB tests.

- [ ] **Step 5: Commit.** `git commit -m "Hours page: wide view on PC for Harnold"`

- [ ] **Step 6: Update the test page.**
  - Give the stand-in's hours entries `category` and `location`, and add a month of made-up hours for the stand-in crew across 4 or 5 jobs in 3 work types.
  - Rebuild the bundle (vite.demo2 config steps).
  - Check it in the browser at 2560 x 1080 as Harnold, in week and month mode, and click a name. Check at 390 px that the old view shows. Take screenshots.
  - Update artifact `bdc978c0-2d5d-40a9-a698-670d047b79cd` with mode replace and label "Wide hours view".

- [ ] **Step 7: Final review, one fix pass, push** to `claude/admiring-pasteur-n2vo2t`. No merge, no PR.
