# Shopping list

**Why:** on a town run Harnold wants one list of everything that is needed, whoever thought of it. Some jobs, and some steps in jobs, are really shopping.

**Decided by Harnold (28 Dec 2026):** the design below as shown in chat; only Harnold and Melissa do the shopping. Everyone may add items and see the list.

## Approaches

1. **One list fed from three places (picked):** typed in, from a job, and "Running low" on Stock.
2. Shopping as a job category: quick, but every small item becomes a job with dates and hours.
3. A separate shopping app: cannot link to jobs, stock or the BioGro list.

## How it works

- **Item:** name; optional amount, shop, needed by, note. Shows who added it and which job it is for.
- **The list** is grouped by shop, "Anywhere" last, then "Ordered, waiting", then "Bought today", where a wrong tick can be put back.
- **Needed by** falls back to the job's next day, so it moves with the job.
- **Bought / Ordered / Put back:** managers, and members with "Does the shopping" on in Settings. Whoever added an item can change it or take it off.
- **Stock products** ask how much came in; that goes on the count, once. Putting it back takes it off again.
- **No signal:** the last list opens, and adding and ticking wait on the phone, as crew notes do.
- **BioGro:** a product that is not approved, or a typed name that sounds like an input, says to check the portal first.
- **Job card:** a "To buy" box with what is still to buy and room to add. Job rows on Plan show the count.
- **Today:** shoppers see what is needed within 7 days.
- **Bot:** list, add and tick through the Claude connector.
- Names of jobs a worker may not find are never sent to them.

## Data

The To order list table (`farm_stock_flags`) becomes the shopping list: an empty `product_id` means it is not a stock product. So a product is only ever on one list. New columns: amount, shop, needed by, job, who bought it.

## Not included

Prices, receipts, and turning steps into items automatically.
