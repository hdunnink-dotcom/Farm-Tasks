# Farm planner and hours: build plan

Status: plan only, not built. Agreed with Harnold in two threads on 11 and 12 Dec 2026:
"Farm task automation planning" (this one) and "Farm app hours logging integration".

Test pages:
- Planner test: https://claude.ai/artifact/QSGioanCWXHSCEpPMS9by6 (file: `.claude-prototype/farm-plan-test.html`)
- Hours mockup: https://claude.ai/artifact/7vob6QfULorGkKE4fghFAx

## Who uses it

| Person | Role | Hours |
|---|---|---|
| Harnold | Manager, employee | Clock, start/finish/break, leave types, Smartly |
| Melissa | Employee | Same as Harnold |
| Otto, Eli | Contractors, Tue to Thu, 7 to 8 h | Clock (Add hours as backup), budget sheet only, never Smartly |

Jason, Olle and Tom have left.

## How the pieces fit

```
Plan the week ──> Pin "I'm on it" ──> clock runs on that job ──> Done
     ^                                                              |
     └──── actual hours feed next year's estimates <────────────────┘

Hours (app is the master record)
  ├─> Smartly CSV, monthly, Harnold and Melissa only
  ├─> Budget sheet rows in Jibble layout (copy, record keeping)
  └─> Reports (later)
```

Pinning a job and clocking on are the same tap. Switching the pin switches the job the hours go to.

## Phase 1: flexible planner

From the test page, which Harnold has tried and liked.
- New task fields: do-by date, estimated hours, fixed date (lock), weather need (dry, calm, evening).
- One plan screen with Day, Week and Month views.
  - On the PC week view, Tue to Thu are wide, Mon and Fri narrow as extra days, and the weekend sits behind a toggle.
  - Ultra-wide screens show 2 weeks.
  - Each person gets a load bar per day out of 8 h.
- A "To plan" list sorted by do-by date, dragged onto days.
- Phone opens on "My week". Tapping a job opens a sheet with day buttons and short warnings: rain, full day, extra day, after deadline, fixed date.
- Workers may move any unlocked job to any day before its do-by date.
  - Harnold is notified of every move, each time, with undo.
  - The job shows "Moved by Otto" until Harnold has seen it.
- Pin "I'm on it": the job sits at the top with its steps as tick boxes. Harnold sees "Otto is on: ... (step 3 of 5)".
- Server change: workers can change dates within these rules. Today they can't.

## Phase 2: the bot as the main way to add jobs

- "+" opens "What needs doing?" with typing or the mic.
- It fills in day, area, priority, hours, steps and weather need, and checks the weather, full days, events and deadlines. It asks one question when something essential is missing.
- Jobs added by crew show "Waiting for Harnold". Harnold can approve, change or reject them. Once approved, they show "Checked by Harnold". Simple jobs may skip approval later.
- Spray and input jobs from crew always go to Harnold. The bot never sets rates.

## Phase 3: hours recording

- Buttons: Start day, tap or pin a job, Break (optional), Finish day.
  - At Finish day, a summary appears that the worker can correct before confirming.
  - Add hours is the backup: date, job, hours and a note.
- Everyone gets the clock. If it doesn't suit Otto and Eli, they use Add hours.
- Employees also record start, finish and unpaid breaks.
  - Day types for employees: Annual leave, Sick, Public holiday, Alternative day.
- Records are kept for 6 years. Every later edit is logged with who made it and when.
- Harnold's month check:
  - What it shows: who worked, leave taken, and flags for missing days, days over 10 h, and entries edited after the day.
  - Approve month, then two things happen:
    - Smartly CSV for Harnold and Melissa: #50 ordinary hours, #60 sick, #62 public holiday, #70 annual leave with dates. It uses Smartly employee codes.
    - Rows go to the Budget 2026 sheet in the Jibble layout (Date, Name, Project, Activity, Hours, Notes), so its tabs keep working. The Payroll tab becomes redundant.
- Run alongside Jibble for 2 pay periods (2 months) and compare the totals before switching Jibble off.
- App task groups are mapped to the budget categories. Harnold decides the mapping.

## Phase 4: reports

- Hours per category, person and job, for the month and the year to date.
- Comparison against the Labour budget tab, if wanted.
- The biggest jobs by time, for example "Mowing 0673-1: 64 h this year".

## Phase 5: farm knowledge

- A Routines tab in the Master sheet, updated monthly from the Work log and actual hours.
- Event prep generated from the Farm events calendar, starting with Gary's arrival about 2 Jan.
- Later: weekly and monthly lists that crew tick off.

## Build order

1. Phase 1, server first (new fields, move rules, notifications), then the screens.
2. Phase 3 clock and Add hours, tied to the pin. It runs alongside Jibble.
3. Phase 2 bot.
4. The Smartly file and budget rows, once the codes and Alex's OK are in.
5. Phases 4 and 5.

Each step goes on the branch `claude/admiring-pasteur-n2vo2t`. Nothing goes live until it's merged to main.

## Still needed from Harnold

- Smartly employee codes for Harnold and Melissa (from Alex).
- Alex's OK to receive a monthly import file.
- Reports in hours only, or dollars as well? Dollars means the app holds pay rates that only Harnold can see.
- How app groups map to budget categories.
- The Farm events calendar ID.
- How notifications should arrive: by email or on the phone.
- The text copied from the md file Harnold mentioned on 12 Dec. It didn't come through.
