# Stock Tracking Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Keep on-hand amounts for every farm input, take use off automatically, let the crew say "Running low", and give Harnold a To order list.

**Architecture:** Counts live on the stock list (`farm_spray_products`, which already holds every input from the register). Every change is a row in a new `farm_stock_moves` table; "Running low" and low counts are rows in `farm_stock_flags`. Pure maths (unit conversion, totals from a record) goes in `@workspace/planner-rules`. After each change the server writes the counts into a new column on the Master Inputs tab.

**Tech Stack:** Express + Drizzle (Neon), OpenAPI codegen, React/Vite PWA with react-query, vitest.

**Spec:** Harnold's answers in chat, 17 Dec 2026:
- Track all inputs, spray and ground.
- Spray use comes off when Harnold sends the BioGro record. Ground inputs: the crew enter what they used when they tick Done.
- "Running low" (crew tap, or a count below its low level) goes to Harnold in Needs you and onto a To order list.
- The app writes the counts to the Master sheet.

## Global Constraints

- Only Harnold (role `master`) changes counts, low levels or the To order list. Any member can see stock, tap Running low and enter stock used on a job.
- Units: stock is counted in the product's unit (L or kg). Mix amounts in mL or g convert by 1000. A line whose unit can't convert (L against kg) is not taken off, and the server logs it.
- A failure in stock or the sheet never fails the BioGro send, the Done or the hours.
- Master sheet: column H "Stock or purchase record" holds audit notes and is never written. The counts go in column I, header "On hand (app)" in I4, rows matched by product name as in `ratesFromInputs`.
- Copy: NZ English, plain, no dashes in UI text. Test data uses made-up names (Kit, Lou, Sam). The repo is public: no personal data.
- No push to main and no merge without Harnold.

## Review Focus

1. A record sent twice (retry after a 502 on the copper line) takes stock off once only.
2. Taking off more than is on hand stops at 0 and shows 0, not a negative.
3. A second Running low on a product with an open flag adds the note to it and makes no new card.
4. Arrived with an amount on a product that was never counted sets the count to that amount.
5. A product renamed in the stock list still finds its Inputs row, or writes nothing (never the wrong row).

---

### Task 1: Stock maths (planner-rules)

**Files:** Create `lib/planner-rules/src/stock.ts`, `lib/planner-rules/src/stock.test.ts`; export from `lib/planner-rules/src/index.ts`.

**Interfaces (produces):**
- `toStockUnit(amount: number, unit: SprayUnit, stockUnit: "L" | "kg"): number | null`: mL→L and g→kg by /1000, the same unit passes through, otherwise null.
- `usedFromRecord(record: { blocks: Array<{ litres: number }>; products: Array<{ productId: string; name: string; amount: number; unit: string }> }): Array<{ productId: string; name: string; amount: number; unit: SprayUnit }>`: per product, amount per 100 L × total litres / 100, in the line's unit.
- `isLow(onHand: number | null, lowAt: number | null): boolean`: true only when both are set and onHand <= lowAt.
- `formatStock(onHand: number | null, unit: "L" | "kg"): string`: "12.5 L", "Not counted" for null.

- [ ] Tests: `toStockUnit(250, "g", "kg") === 0.25`, `toStockUnit(2, "L", "kg") === null`; `usedFromRecord` with blocks 150 L + 50 L and 2 L/100 L gives 4 L; `isLow(5, 5)` true, `isLow(5, null)` false; `formatStock(null, "kg") === "Not counted"`. RED, implement, GREEN, commit.

### Task 2: Server: schema, API and routes

**Files:**
- Modify `lib/db/src/schema/farm-spray.ts`: products `onHand numeric null`, `lowAt numeric null`. New tables:
  - `farm_stock_moves`: id, productId, productName, change (numeric), reason ("sprayed" | "used" | "arrived" | "count"), taskId, recordId, byId, byName, note, createdAt.
  - `farm_stock_flags`: id, productId, productName, status ("needed" | "ordered" | "arrived" | "closed"), note, raisedById, raisedByName, source ("crew" | "count"), createdAt, orderedAt, closedAt.
- Migration `0009_stock`, made with the temporary relative drizzle config.
- `lib/api-spec/openapi.yaml`, then codegen.
- Create `artifacts/api-server/src/lib/stock-store.ts` and `artifacts/api-server/src/routes/stock.ts` (mounted like spray), with the test `routes/stock.test.ts`.

**Interfaces (produces):**
- Schemas:
  - `StockItem {productId, name, unit, onHand: number|null, lowAt: number|null, low: boolean}`
  - `StockFlag {id, productId, productName, status, note, raisedByName, source, createdAt, orderedAt: string|null}`
  - `StockList {items: StockItem[], flags: StockFlag[]}` (open flags: needed and ordered)
- Routes:
  - `GET /stock` (listStock, any member; hidden products left out)
  - `PUT /stock/{productId}` (setStock, Harnold) body `{onHand, lowAt}`, returns StockList; a changed onHand writes a "count" move
  - `POST /stock/use` (useStock, any member) body `{taskId, items: [{productId, amount, unit}]}` (max 20), returns StockList
  - `POST /stock/{productId}/low` (flagStockLow, any member) body `{note}` (max 300), returns StockFlag
  - `POST /stock/flags/{flagId}/ordered` (markStockOrdered, Harnold)
  - `POST /stock/flags/{flagId}/arrived` (markStockArrived, Harnold) body `{amount: number|null}`
  - `POST /stock/flags/{flagId}/close` (closeStockFlag, Harnold)
- `stock-store.ts`:
  - `listStock()`
  - `setStock(productId, {onHand, lowAt}, by)`
  - `takeOff(lines: Array<{productId, amount, unit}>, reason, ref: {taskId, recordId}, by): Promise<void>`: converts with `toStockUnit`, floors at 0, skips uncounted products, then raises a "count" flag for any product now low with no open flag
  - `raiseFlag(productId, note, by, source)`: an open flag gets " / note" appended
  - `orderFlag`, `arriveFlag(flagId, amount, by)`: adds the amount, or sets it when uncounted; status "arrived"
  - `closeFlag`

- [ ] Tests (route, mocked store like `spray.test.ts`):
  - a worker gets 403 on PUT, ordered, arrived and close; a worker can GET, use and low
  - use with an empty items list is 400
  - low with a note over 300 characters is 400
- [ ] Store tests against pure helpers only (in `lib/stock-store.ts`, exported):
  - `nextOnHand(current: number|null, change: number): number|null` floors at 0 and keeps null as null.
  - `arrivedOnHand(current: number|null, amount: number|null): number|null`: adds the amount, sets it when current is null, and keeps current when the amount is null.
  - `appendNote(old, note)` joins with " / " and keeps 300 characters.
- [ ] RED, implement, GREEN; api suite and root typecheck; commit with migration 0009.

### Task 3: Spray send takes stock off, and the Master column

**Files:** Modify `routes/spray.ts` (send), `lib/spray-sheet.ts`, `lib/spray-records.ts` (export `inputsRowFor`), `routes/stock.ts`; tests in `routes/spray.test.ts`, `lib/spray-records.test.ts`.

**Interfaces:**
- Consumes `usedFromRecord`, `takeOff`.
- Produces:
  - `writeOnHand(items: StockItem[]): Promise<void>` in spray-sheet: reads `'Inputs'!A5:A80`, writes I4 "On hand (app)" and I5:I80. Matched rows get `formatStock`; unmatched rows keep what is there. Calls are serialised like `writeCopperRows`.
  - `onHandColumn(names: string[][], items: StockItem[]): Array<[string]>` (pure, in spray-records): the value for each row, or the current cell when nothing matches.

- [ ] Tests:
  - send calls `takeOff(usedFromRecord(record), "sprayed", {taskId, recordId}, by)` only after the diary write. A resend of an already sent record (the `current.status === "sent"` path) does not call it.
  - a `takeOff` failure still returns 200.
  - `onHandColumn` matches "Grochem Lime Sulphur" for the product "Lime sulphur" and leaves "Soil conditioner" alone.
- [ ] Every stock route calls `writeOnHand` after a change, without awaiting the response on failure (log only).
- [ ] RED, GREEN, commit.

### Task 4: Stock page (web)

**Files:**
- Create `hooks/use-stock.ts` (`STOCK_QUERY_KEY = ['/api/stock']`, `useStock(enabled)`).
- Create `components/stock/stock-view.tsx` and `stock-view.test.tsx`, and `pages/stock.tsx` and `stock.test.tsx`.
- Route `/stock` in `App.tsx`; a Settings link `data-testid="link-stock"` "Stock" for everyone; a link "Running low on something?" under the mix panel.

**Interfaces:** `StockView({ items, flags, isHarnold, onLow(productId, note), onSet(productId, {onHand, lowAt}), onOrdered(flagId), onArrived(flagId, amount|null), onClose(flagId) })`.

- [ ] Tests:
  - each row shows its name and `formatStock`, with a red "Low" mark when `low`
  - "Running low" opens a note box (label "Note for Harnold"), and Send calls `onLow`
  - a product with an open flag shows "On the To order list" instead of the button
  - for Harnold: the "On hand" and "Low at" boxes and Save call `onSet` (an empty box gives null)
  - the To order section lists open flags with Ordered, Arrived (with an amount box) and Not needed
  - the crew see the To order list without buttons
  - the page invalidates `STOCK_QUERY_KEY` after each action and shows the server error on failure
- [ ] RED, GREEN, web suite and typecheck, commit.

### Task 5: Needs you and stock used at Done

**Files:** `hooks/use-moves.ts` (count), `pages/needs-you.tsx`, `components/plan/finish-sheets.tsx` (`HoursSheet`), `hooks/use-finish-job.tsx`, and their tests.

- [ ] Needs you gets a "To order" section for flags with status "needed": product, who flagged it, note, and Ordered and Not needed buttons, plus a link "Open stock". The badge count adds the needed flags (Harnold only).
- [ ] `HoursSheet` in done mode for a job with no mix gets "Add stock used". Each row has a product (select of stock), an amount and a unit (L, mL, kg, g). On save `onSave` also passes `stockUsed: Array<{productId, amount, unit}>`. `useFinishJob` posts `useStock({taskId, items})` when there are any. A failure shows the toast "Could not save the stock used. Tell Harnold." and the Done still goes through.
- [ ] Tests:
  - the count includes needed flags
  - Ordered calls `markStockOrdered`
  - the Done sheet sends the stock rows, and leaves out rows with no amount
  - a spray job (with a mix) shows no "Add stock used"
- [ ] RED, GREEN, commit.

### Task 6: Test page and checks

- [ ] Stand-in server:
  - stock routes
  - on hand counts on a few products (for example Nordox 6 kg with low at 2; BioSea seaweed 40 L with low at 20)
  - one crew flag from Eli
  - DB key `demo-db-v6`
- [ ] Browser check:
  - Otto taps Running low on Borozinc and Harnold sees it in Needs you
  - sending a BioGro record takes the seaweed and fish off
  - Arrived adds stock back
  - Done on the lime job with stock used takes lime off
- [ ] Update the artifact. Run all suites and the root typecheck.
- [ ] Final review, one fix pass, push. No merge.

## Later (not in this plan)

- Offline queue for Running low and stock used (online only for now; the toast says so).
- Reading counts back from the sheet.
- A purchase line written into column H when stock arrives.
