# Farm planner and hours: build plan

Status: plan only, not built. Agreed with Harnold in two threads on 11 and 12 Dec 2026:
"Farm task automation planning" (this one) and "Farm app hours logging integration".

Test pages:
- Planner test: https://claude.ai/artifact/QSGioanCWXHSCEpPMS9by6 (file: `.claude-prototype/farm-plan-test.html`)
- Hours mockup: https://claude.ai/artifact/7vob6QfULorGkKE4fghFAx

## One app

Everything below goes into the existing Farm Tasks app (web and phone): planner, bot, map, hours and reports. No separate apps.
The new planner is added on top of what the app already does. Nothing in "Keep from the current app" is dropped.
The test page is a cut-down mockup to try the planning ideas. It leaves out most of the job details on purpose; the real job card keeps them all.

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
- Phone drag (decided 17 Dec): long press a job, it lifts with a short buzz and can be dragged to another day.
  - While dragging, every day shows its load bar and jobs, so you can see where there is room. Days you can't use (before today, after the do-by) are greyed out.
  - The lifted job becomes a slim one-line label floating above the finger: job name plus where it lands ("Thu 17, no. 3 · Otto full"). The spot it came from shows faded with a dashed outline.
  - A labelled gap ("Drop here, no. 2") opens between the jobs where it will land. Top half of a job puts it above, bottom half below. Never on or inside a job. The day being hovered gets a light tint.
  - Hover a day to see its warnings (rain, over 8 h, extra day) before you let go.
  - Near the top or bottom of the screen the list scrolls slowly (faster the closer to the edge).
  - Hold at the top edge for about half a second to go back a week, at the bottom edge to go forward a week. A band shows "Last week" or "Next week". Never back past this week, never past the do-by.
  - Let go: "Moved to Thu 18. Undo" shows for a few seconds. Harnold is told as with any move.
  - Fixed-date and unchecked jobs don't lift; a short note says why.
  - The tap sheet stays as a second way to move, for gloves, one hand or a small screen.
- Order within a day (decided 17 Dec): drag a job above or below another on the same day to set what gets done first. Jobs show 1, 2, 3. The order is shared by the team; Harnold sets it, the crew can change it. Changing the order is not a move, so Harnold is not notified. A new job goes to the bottom of the day.
- Workers may move any unlocked job to any day before its do-by date.
  - Harnold is notified of every move, each time, with undo.
  - The job shows "Moved by Otto" until Harnold has seen it.
- Pin "I'm on it": the job sits at the top with its steps as tick boxes. Harnold sees "Otto is on: ... (step 3 of 5)".
- Server change: workers can change dates within these rules. Built 16 Dec on the branch (not live yet).

### The job card (full instructions, decided 17 Dec)

When someone opens a job, on PC or phone, they see everything they need to do it without asking:
- Title, priority, work group, who is on it, day(s) and time, do-by date, hours, weather need, fixed date.
- Location, a small map of the job area with the right layers (see Map), and Open in Atlas / Google Maps.
- Notes in full: rates, mixing order, safety and BioGro rules. Never cut short on the phone.
- Steps as tick boxes (same steps as the pin).
- Photos and files: thumbnails that open full screen, file links.
- Reference link.
- For spray and input jobs: the BioGro record line (litres, batch, weather, initials), as on the printed route sheet.
- "Moved by Otto" or "Waiting for Harnold" when that applies.
- Actions: I'm on it (pin and clock), Done, Move, Edit (Harnold), Copy to another day, Delete (Harnold).

### Keep from the current app

The planner screens replace the Week, Crew plan and agenda views only once they do everything below.
- Task form: name, group, priority, date and time, linked days, repeat (weekly to yearly), assigned team (Harnold only), month, location list, GPS pin (use current location, coordinates), Atlas link, notes, steps, reference link, photos and files (take photo, choose photo, choose file).
- Task card: complete and reopen, tick steps, change priority, edit, delete.
- Crew board actions: move or assign, copy to another day, drag and drop.
- Home: today's work, daily plan (auto generate), suggestions to review, worker submissions to approve.
- Tasks list: search, month, week and unscheduled filters.
- Printing: week or month print, the A4 route sheet with numbered instruction cards and the BioGro write-in line, print to-do.
- Monthly overview: scheduled, done, outstanding, overdue, by person, group and location, recent completions.
- Weather panel with hourly rain and wind.
- Settings: groups and locations, defaults, farm team and access, Google Sheet and calendar import, add to home screen, show completed, compact cards.
- Assistant page (becomes the bot in Phase 2).
- Offline queue, retry, and the "Keep my version / use newer version" conflict notice.
- Phone app tabs: Home, My week, Tasks with the work map, Plan, Settings; daily plan saved for offline use.

#### Check after Phase 1b (17 Dec)

On the new Plan page now:
- Task form: the same full form opens from the job card (Harnold), now with farm places, do-by, hours, fixed date and weather.
- Task card: done, tick steps, edit and delete (Harnold), I'm on it, move, copy to another day.
- Crew board: move (tap or drag), copy to another day, drag and drop with order.
- Home: worker submissions to approve (Needs you), today's work (Day view).
- Offline queue, retry, conflict notice and failed changes.
- Phone: workers open on My week; Plan has Week, Day and Month.

Still only on the old pages, so Week, Crew plan and the agenda stay for now:
- Reopen a done job and change priority from the card.
- Assign people straight from the board (on the Plan page only through Edit).
- Crew editing their own jobs (Crew plan editor).
- Daily plan (auto generate) and suggestions to review (Home).
- Tasks list search and filters (All tasks).
- Printing: week or month print, route sheet, print to-do.
- Monthly overview figures (Home). Month view shows job counts per day only.
- Weather panel with hourly rain and wind. The plan only flags rain days.
- Settings and the Assistant page are unchanged and stay where they are.

#### Asked for after the test page (17 Dec)

- Done: tapping a job opens the job card first. The card has a Change date button.
- Doing it now: a big button on the home screen for an urgent job found on the spot. Type or say what it is, and the job is added for today, for me, and I'm on it straight away (the clock starts). At the end, Done with hours puts it in jobs done and the timesheet. Harnold sees it in Needs you to check.
- Done asks for the hours worked. It fills in the time since "I'm on it" and the worker can change it. The hours go to the timesheet (Phase 3).
- Skip job: for a job that is no longer needed. The worker gives a short reason. Harnold sees it in Needs you and can put it back. A repeating job skips only this time.
- Shared job moves: when a job has two or more people, moving it asks "Move for everyone" or "Just me". Just me splits the job: the mover's part goes to the new day, the others keep theirs.
- BioGro record: spray and input jobs get a Record input button. The form fills itself from the job (date, block, product, rate, operator, weather) and the worker adds batch number and total used. Entries wait in a weekly BioGro check in Needs you. Harnold ticks each one and the app adds it to the BioGro diary tab in the Orchard and Garden Master as APPLIED.

Decided (17 Dec):
- Hours on Done for a shared job: each person enters their own hours.
- Shared job split with Just me: the hours are halved.
- Move for everyone by crew: the other person gets a notice, and Harnold checks it in Needs you.
- BioGro: only APPLIED lines, once the job is done.
- BioGro: the app also updates the Copper load tab, after the worker confirms the quantity used on each block.
- Build next: Doing it now, hours on Done and Skip job.

#### Spray jobs: mix list and tank calculator (decided 17 Dec)

- Mix list: spray jobs get a proper list of ingredients, not only notes. Each line has the product, amount, unit (L, mL, kg or g) per 100 L, and its place in the mixing order. Jobs that only have "MIX PER 100 L" in the notes are read into a list when the job opens.
- Tank size: the worker types the tank size, or taps one of the usual sizes (2, 20, 40, 100 or 300 L). Every amount is worked out for that tank. Small amounts show in mL or g. Example: 2 L per 100 L in a 40 L tank is 800 mL.
- Tick boxes: one box per ingredient, in mixing order. The ticks clear when the next tank starts. The card counts tanks ("Tank 2 of 3") and adds up the litres sprayed.
- Extra ingredients: the worker can add a product from the farm's stock list. The app warns when it clashes with the mix or with a recent spray on the same block. The warnings come from a fixed list of farm rules, not guesses. Each stock product gets tags (copper, sulphur, lime sulphur, biology, oil, metal sulphate, boron) and the rules work on the tags. Harnold keeps the tags and rules up to date in Settings. Starting rules, from the farm rules:
  - Never mix copper and lime sulphur, and keep them 10 or more days apart.
  - Never mix biology with copper or sulphur. Biology goes on 10 or more days after copper or lime sulphur.
  - No oil within 14 days of lime sulphur.
  - No lime sulphur on apples. No sulphur of any kind on the stonefruit block (apricots).
  - Borozinc goes in last, slowly, then top up and spray straight away (farm Rules tab, checked against the label 26 Oct 2026).
  - QualiCal Pro goes in the tank alone.
  - Zinc sulphate never with copper.
  - Ulexite is on hold on the orchard until the January leaf tests.
  - Metal sulphates go on with fish and seaweed.
  - A product with no BioGro approval recorded shows "Check BioGro approval before use".
- Recent sprays: the timing rules look at spray jobs marked done in the app for the same block.
- BioGro: at Done, the total of each product (amount per tank times tanks) and the blocks fill the Record input form. The worker confirms the quantities. Then it goes to the weekly BioGro check, the BioGro diary tab and the Copper load tab, as decided above.
- Decided: a warning does not stop the worker. They carry on once they tick "Checked with Harnold", and Harnold sees it in the BioGro check.
- Build plan: `docs/plans/2026-12-17-spray-mix-biogro.md`.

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

## Phase 4: reports (hours and money)

Two levels, decided 12 Dec.

**1. Report groups (simple)**

| Group | App categories in it |
|---|---|
| Orchard | Orchards, orchard mowing and sprays |
| Gullies and natives | Gullies, Planting, Trapping |
| Property maintenance | Repair, grounds, lawns, fences, water |
| Garden | Market garden, homestead garden |
| Admin and management | Admin, planning, records, BioGro |
| Other ventures | Yurts, Meat, Pommeau (kept apart from farm costs) |

- Hours and dollars per group, per person and per month, with the year to date.
- Comparison against the Labour budget tab.
- Pay rates are held in the app but seen only by Harnold. They're never put in this repo.

**2. Smart report (AI)**
- Each time entry also gets an activity, guessed by the AI from the job and checked by Harnold when he approves the month. Examples: planting, hand release, weed control, spraying, mowing, fencing, water, trapping, harvest, admin.
- A monthly written summary covers:
  - where the most time and money went
  - changes on last month and last year
  - jobs that took much longer than planned
  - suggestions for next season
- Example lines: "Gullies: 64 h, of which weed control 41 h".

## Map (from the map handover, 12 Dec)

- PR #9 `claude/farm-map` (open) adds a map with aerial photos inside the app.
  - It puts numbered task pins on the week page.
  - It adds "Pick on map" to the task form.
  - No LINZ key is needed: the app carries its own cut of the free 2024 LINZ photo (`scripts/farm-photo.py`).
- PR #8 `claude/location-picker` (open) adds quick add with a location field and current position. Harnold hasn't decided on it yet.
- How the map ties into this plan:
  - Every job gets a pin or an area, so new crew can find the job. This is the guidance they need because they don't know the property yet.
  - The bot suggests the area from the map and from the phone's position.
  - The plan's Day view and the job sheet show the map.
- Still to do from the handover:
  - Add the shapes overlay (Paddocks, Gullies, Troughs, Tanks, Water pipes, Planting zones 2027). Harnold exports these from Atlas as GeoJSON.
  - Give the named areas coordinates.
  - Add an "Open in Atlas" button.

### Locations list (decided 17 Dec)

One list of named places on the farm, used by the task form, the bot (Claude planner) and the map. It replaces the flat location list in Settings.
- Built from the Atlas layers: paddock names, gully names, orchard blocks, buildings, yards, water points, planting zones per year, garden beds. Each place keeps its group, its name and its shape or point, so picking a place also puts the job on the map.
- Stored in the app database with the map layers, served only to signed-in members, never in the repo.
- Grouped in fold-out folders when picking by hand, with a search box on top:
  - Orchards (Apple 0673-1, Stonefruit 0672-1, Home block 0678-1, Olives, Citrus, Grapes, Feijoa)
  - Gullies (Gully 1, 2, 3 and so on, Container gully #75)
  - Paddocks
  - Plantings (by year: 2024, 2025, 2026, 2027)
  - Buildings and yards (house, Gary's house, Gary's Tiny, sheds, workshop, classroom, storage yard, nursery, yards)
  - Water (tanks, troughs, pumps, ponds, lines)
  - Garden (market garden, home garden)
  - Fences and gates
  - Other
- Recently used places show at the top. A job can have more than one place (for example "Apple 0673-1, Stonefruit 0672-1").
- The bot picks the place from the words in the job and from the phone's position, and says which it chose.
- Harnold can add, rename or hide a place by hand. When he says "shapes updated", Claude refreshes the list from Atlas and shows what changed before saving.
- Old jobs keep their typed location text. Where it matches a place, they are linked to it.

### Where section on the job form (decided 17 Dec)

One "Where" section, the same on quick add and the full form. It combines PR #8 (closed) and the map from PR #9.
- Pick a place: the grouped list above.
- Use my location: the phone's GPS (from PR #8).
- Pick on map: tap the spot (from PR #9).
- Picking a named place also drops the pin. The job card shows the place name and a small map.

### Map layers (decided 12 Dec)

- Claude pulls the layers straight from Atlas with an export, which was tested and works on 12 Dec. Harnold doesn't need to export anything. After he edits shapes in Atlas, he says "shapes updated" and Claude refreshes them.
- The layers are stored in the app database and served only to signed-in farm members. They are never committed, because the repo is public.
- Layers to include:
  - Base: boundary, Paddock Name+Ha, farm tracks, gates, building footprints, orchard blocks.
  - Water: troughs, tanks, pumps, valves, pipe runs.
  - Gullies: Gullies, Weed, broom and gorse control, culvert repairs.
  - Planting: "Planting zones all years". It holds Year (2025 to 2030) and Status (Planted or Planned) on every shape.
  - Fences: existing fencing, upgrades and repairs.
  - Stock: paddock connections, routes to yards, troughs by paddock, yards.
  - BioGro: non-productive zone and quarantine zone.
  - Wet ground.
- Never include Gary's farm plan layers, the boundary adjustment, solar, or the aerial photo files. The app's own cut of the LINZ photo covers it.
- Two looks, one tap apart. The **Simple** look opens by default (decided 12 Dec):
  - It's in the style of the map mockup: a flat app-green background with no photo, and soft outlines for paddocks and blocks with their names.
  - Orchards are dotted, gullies are green bands, job areas have dashed outlines, and pins are numbered and turn grey when done.
  - The **Aerial** look puts the same shapes over the 2024 LINZ photo.
- Labels only for paddocks and blocks. They hide as you zoom out. Small items such as troughs, valves and gates only show when you zoom in or turn their layer on.
- Tapping a job zooms to its area and fades the rest.
- A Layers button lets anyone turn layers on and off.
- Each task opens with the right layers turned on and zooms to them:

| Job | Layers turned on |
|---|---|
| Planting natives | Planting zones for this season, Planned |
| Hand release, weed control in plantings | Planting zones for that job's planting year only, Planted |
| Gully blackberry, broom, gorse | Gullies, weed control |
| Water, trough, leak | Water system |
| Fencing | Fences, gates |
| Orchard spray or mowing | Orchard blocks, BioGro zones |
| Stock moves | Paddocks, gates, connections, troughs |

  - Hand release runs per planting year, youngest first: 2026, then 2025, then 2024. Each year is its own job with its own map, so the crew finishes one year before starting the next. No hand release for "Taggies Gary 2024".
  - Atlas has no 2024 planting shapes yet, apart from Taggies Gary 2024. Harnold will draw the 2024 zones in "Planting zones all years" with Year 2024 and Status Planted.
  - "This season" for planting means 2027, the next winter's planting.
  - The task's category and words pick the layers, and the bot sets them when it creates a job. Harnold can change them on any task.

## Phase 5: farm knowledge

- A Routines tab in the Master sheet, updated monthly from the Work log and actual hours.
- Event prep generated from the Farm events calendar, starting with Gary's arrival about 2 Jan.
- Built: the app fills the Routines tab each time a month is approved. Prep lists come from a calendar or a typed event, and wait for approval.
- Later: weekly and monthly lists that crew tick off.

## Asked on 17 Dec, to plan next

- **Crew notes on jobs.** Workers can add a note to any job they can see. Notes keep the writer and the time, and sit under Harnold's instructions; they never change them. Harnold sees new notes in Needs you.
- **Hours reports (decided 17 Dec, after reading the budget sheet scripts).**
  - How it runs now: the Jibble menu pulls last month's hours from Jibble into "Actuals vs Budget" from row 190 (Date, Name, Project, Activity, Hours, Notes, breaks left out). The sheet's formulas total them into the Budget and Actual rows per category. The Payroll menu then emails each person a timesheet PDF and sends Gary and Carlene a summary PDF (pay per person, hours by category against budget, one detail page per person). The Smartly menu makes the CSV for Harnold and Melissa, adds leave from Jibble and offers to email it to Carlene. Rates and emails come from the hidden Assumptions tab.
  - Decided: the app sends the reports; the budget sheet stays the books.
    - Jibble goes, so the sheet's import, payroll and Smartly scripts lose their source. The app already has the hours, the month check and the change history.
    - At "Approve month" the app writes the same six columns into "Actuals vs Budget" from row 190, in place of the Jibble import, so the sheet's totals, budget rows and drill-down keep working.
    - The app then makes the same three things, checked by Harnold before they go:
      1. A timesheet PDF for each person (days, job, activity, hours, notes, totals by category). It goes to that person.
      2. The summary PDF for Gary and Carlene, with the same tables as now. Budget against actual is read back from the sheet after the rows go in.
      3. The Smartly CSV for Harnold and Melissa in the same layout as now: no header; #50 rows a day with the department code of the main job that day; leave rows #60, #62, #63, #64, #66 and #70 with dates. Leave now comes from the app, not Jibble.
    - Better than now: a desktop preview of every PDF and the CSV before sending, flags for missing days and late edits, and the contractor invoices attached.
    - Pay rates and emails stay in the Assumptions tab and are read at send time. They are never stored in the repo.
    - Smartly employee codes and the department map move from the script into the app's settings.
  - Otto and Eli, automatic (decided 17 Dec): their invoices already go through the Invoices label into the Invoice Log, under their own name, and that is where their pay is counted. The app writes hours only, never money, so nothing is counted twice. At the month check the app finds each one's invoice for that month in the Invoice Log and the invoice folder, reads the hours and amount, and shows "Invoice in, matches" or a flag (no invoice yet, or hours or amount differ from what was recorded). The invoice goes with the summary to Gary and Carlene.
  - Reports and the Smartly file are sent straight from the app through Harnold's Gmail, so they come from him. One press of "Send" after the preview.
  - Needs: Gmail send and Drive read (the invoice folder) on the farm Google connection.
  - Keep the sheet scripts running for the 2 months alongside, then turn off the Jibble, Payroll and Smartly menus. The invoice and Farmlands scripts stay.

## Build order

0. Start: Wed 16 Dec 2026, 9 pm (a scheduled task).
1. Phase 1, server first (new fields, move rules, notifications), then the screens. Built on top of the map branch so the two don't clash in the week page. The locations list comes with the screens, because the job card and the move sheet use it.
2. Phase 3 clock and Add hours, tied to the pin. It runs alongside Jibble.
3. Phase 2 bot.
4. The Smartly file and budget rows, once the codes and Alex's OK are in.
5. Phases 4 and 5.

Each step goes on the branch `claude/admiring-pasteur-n2vo2t`. Nothing goes live until it's merged to main.

## Still needed from Harnold

- Alex's OK for the Smartly file. The employee codes and department map are in the budget sheet's Smartly script.
- Decided: reports show hours and money.
- Decided: report groups (above). Harnold to check the table.
- The Farm events calendar: paste its link on the assistant page. Until then, type the visit or event in there.
- How notifications should arrive: by email or on the phone.
- Merge PR #9 before the build, and what to do with PR #8.
- Employee costs: hourly rate only, or with on-costs (holiday pay, KiwiSaver, ACC)?
- The GeoJSON exports from Atlas.
