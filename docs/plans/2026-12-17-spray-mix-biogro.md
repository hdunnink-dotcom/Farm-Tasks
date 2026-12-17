# Spray mix list, tank calculator, mix warnings and BioGro record: implementation plan

> For agentic workers: REQUIRED SUB-SKILL: use superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** spray jobs carry a mix list per 100 L. The crew pick a tank size, get the amounts for that tank, tick each ingredient in, count tanks, add extra stock products with warnings from the farm rules (they can carry on once they tick "Checked with Harnold"), and at Done fill a BioGro record. Harnold checks each record in Needs you and sends it to the BioGro diary tab and, for copper, the BioGro copper load tab of the Orchard and Garden Master.

**Architecture:** the rules engine and amount maths are pure functions in `@workspace/planner-rules`, used by the app for live warnings. The server keeps the stock list, rules, block details and records in new tables, gives the app one setup call, and writes to the Master sheet through the farm Google connection when Harnold approves a record. The app keeps tank progress on the phone, so it works with no signal, and sends records through an outbox.

**Tech stack:** as the rest of the app (Express, Drizzle on Neon, React, react-query, vitest).

**Spec:** `docs/plans/2026-12-planner-and-hours-plan.md`, section "Spray jobs: mix list and tank calculator (decided 17 Dec)", and Harnold's answers on 17 Dec: pick extra stock with warnings, ticks per tank and tank count, totals into BioGro, and a "Checked with Harnold" tick that lets the worker carry on.

## Global constraints

- Repo is public: no pay rates or personal details. Test data uses made-up names (Kit, Lou, Sam).
- The Master sheet ID comes from `FARM_MASTER_SHEET_ID`, with the current Master as the default (same pattern as `FARM_TASK_SHEET_ID`).
- Nothing is written to the Master sheet until Harnold approves a record. Diary lines go in as APPLIED.
- Rules come from the farm Rules tab (checked 26 Oct 2026): Borozinc goes in **last**.
- A warning never blocks the worker. Carrying on needs the "Checked with Harnold" tick, and the record carries it.
- NZ English, no dashes or underscores in text shown to people.

## Review focus

1. Scaling: 2 L per 100 L in 40 L is 800 mL; 90 g per 100 L in 25 L is 22.5 g; 1.1 L in 300 L is 3.3 L. No float noise like 0.30000000000000004.
2. Gap rules use the job's places and the day sprayed, with 10 days meaning 10 calendar days in Auckland, not 240 hours.
3. A record sent twice (outbox retry) is stored once. A record approved twice writes the diary once.
4. Copper rows go in the first empty row of the copper load table, not below the pre-filled formula rows.
5. A worker cannot approve records, edit the stock list or edit rules.

---

### Task 1: Rules engine and amounts (planner-rules)

Files: `lib/planner-rules/src/spray.ts` (+ `spray.test.ts`), export from `src/index.ts`.

Produces:
- Types `SprayUnit = 'L' | 'mL' | 'kg' | 'g'`, `MixItem { id; productId: string; name; amount: number; unit: SprayUnit }` (per 100 L, array order is mixing order), `SprayProduct { id; name; unit: 'L' | 'kg'; tags: string[]; approved: boolean; approvalNote: string; copperFraction: number | null; hidden: boolean }`, `SprayRuleKind = 'never-mix' | 'gap' | 'not-on' | 'alone' | 'needs' | 'last' | 'on-hold'`, `SprayRule { id; kind; tagsA: string[]; tagsB: string[]; days: number; places: string[]; bothWays: boolean; message: string; on: boolean }`, `RecentSpray { date: string; placeIds: string[]; tags: string[] }`, `MixWarning { ruleId: string; message: string }`.
- `scaleAmount(amount, unit, tankLitres): { amount: number; unit: SprayUnit }`: per 100 L to tank; below 1 L shows mL, below 1 kg shows g; rounded to 3 significant places of the shown unit.
- `formatAmount({amount, unit}): string` ("800 mL", "3.3 L", "22.5 g").
- `parseMixNotes(notes): Array<{ amount; unit; name }>`: reads the lines starting "- " under a "MIX PER 100 L" heading.
- `tagsForRegisterRow(category, name): string[]` and `copperFractionFrom(active): number | null` for the register import.
- `defaultSprayRules(): SprayRule[]`: from the Rules tab: never mix copper and lime sulphur; 10 days copper to lime sulphur both ways; never mix biology with copper, sulphur or lime sulphur; biology 10 days after copper, sulphur or lime sulphur; no oil within 14 days of lime sulphur both ways; no lime sulphur on apples; no sulphur or lime sulphur on stonefruit; QualiCal (tag calcium-foliar) alone; Borozinc last; ulexite on hold on orchard places; metal sulphates need fish or seaweed; zinc never with copper.
- `mixWarnings({ items: Array<{ name; tags; approved }>, places: Array<{ id; name; group }>, date, recent: RecentSpray[], rules }): MixWarning[]`, plus a warning for each unapproved item: "Check BioGro approval before use: <name>". Place words match the place name or group, case blind.

Tests: the five review focus amounts; each rule kind fires and stays quiet; gap across a month end; rules switched off stay quiet; notes parsing of the sample "MIX PER 100 L" block; register tags for the categories in the input register.

### Task 2: Server

Files: `lib/db/src/schema/farm-spray.ts`, migration `0007_spray_mix`, `lib/api-spec/openapi.yaml` + codegen, `artifacts/api-server/src/lib/spray-store.ts`, `lib/spray-sheet.ts` (Master sheet writer), `routes/spray.ts` (+ tests), task `mix` field through `task-repository`, `farm-sheet` types, normalisation and the spec, and `sprayRecordCount` on tasks.

Tables: `farm_spray_products`, `farm_spray_rules`, `farm_spray_blocks` (placeId, crop, areaHa), `farm_spray_records` (id from the phone, taskId, taskTitle, date, operator, blocks jsonb, products jsonb, tankLitres, tanks, weather, equipment, warnings jsonb, checkedWithHarnold, status waiting/sent/not-applied, target, justification, sentAt, sentByName, createdAt). Task gets `mix jsonb` default `[]`.

Routes:
- `GET /spray/setup` (members): products (not hidden), rules (seeded with the defaults on first read), recent sprays (records in the last 30 days, not "not applied", as RecentSpray), block details.
- `PUT /spray/products` and `PUT /spray/rules` (Harnold): replace the lists.
- `POST /spray/products/import` (Harnold): reads the input register tab, merges by name, keeps Harnold's tags on known products.
- `PUT /spray/records/{id}` (members, own record): stores once per id.
- `GET /spray/records?status=waiting` (Harnold).
- `POST /spray/records/{id}/send` (Harnold, body: blocks with crop and area, target, justification, weather): appends one diary line per block and one copper line per block per copper product, saves block details, marks sent. A sent record is not written again.
- `POST /spray/records/{id}/not-applied` (Harnold).

Tests: access rules, idempotent record store, send writes once, copper row lands in the first empty row, diary line text.

### Task 3: Mix on the job card (web)

Files: `components/spray/mix-panel.tsx` (+ test), `lib/spray-progress.ts` (+ test), `hooks/use-spray-setup.ts`; job card shows the panel when the job has a mix.

- Tank size box with 2, 20, 40, 100 and 300 L buttons; amounts per ingredient for that tank.
- A tick box per ingredient in order; "Next tank" counts the tank and clears ticks; "Tank 2" shown.
- "Add from stock": pick a product and amount per 100 L; it joins the mix for this job on this phone.
- Warnings listed in amber; a "Checked with Harnold" tick appears when there is a warning.
- Progress is kept on the phone per job.

### Task 4: BioGro record at Done (web)

Files: `components/spray/record-sheet.tsx` (+ test), `lib/spray-outbox.ts` (+ test), `hooks/use-finish-job.tsx`.

- After the hours sheet on a job with a mix, the record sheet opens: blocks with litres sprayed (all litres on one block, or split evenly to start), each product with rate and total per block, batch numbers, weather, equipment, warnings and the Checked tick. Save queues the record.
- The card shows "Record input" on a done spray job with no record yet.

### Task 5: Mix editor and spray setup (web)

Files: `components/spray/mix-editor.tsx` (+ test) in the job form, `pages/spray-setup.tsx` (+ view test), link from Settings for Harnold.

- Job form: rows of product (from stock or typed), amount, unit; up, down, remove; "Read from notes".
- Spray setup: "Load from input register", product tags, approved, copper per kg, hide; rules with message, kind, tags, days, places, both ways, on; add and remove.

### Task 6: BioGro check in Needs you (web)

Files: `components/spray/biogro-check.tsx` (+ test), `pages/needs-you.tsx`, Needs you count.

- Each waiting record: job, day, who, blocks and litres, products with totals and batch, warnings and whether "Checked with Harnold" was ticked. Crop and area per block (filled from last time), target, justification and weather can be changed. "Send to BioGro diary" and "Not applied".

### Task 7: Test page and checks

Stand-in server routes for spray, a sample spray job with a mix and stock, a browser check of the whole round, update the test page artifact, all suites and the typecheck.
