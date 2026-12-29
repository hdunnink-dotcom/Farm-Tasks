# Remaining steps (agreed 24 Dec)

Built on `claude/admiring-pasteur-n2vo2t`, one step at a time. Nothing goes to main until Harnold says so. No pay rates, emails, payroll codes or sheet ids in this repo.

## Order

1. Main category, location and type of work
2. End of day check and the 6 pm reminder
3. Month approval and sending
4. Leave and the Smartly file
5. Run alongside Jibble for January and February, Jibble off before 1 March
6. Farm map: Atlas shapes, Simple and Aerial look, layers, per job layers, small map on the job card
7. Crew notes on jobs
8. The bot fills in the whole job
9. Smart monthly report
10. Farm knowledge: routines, event prep, tick lists

## Step 1: main category, location, type of work

- Every job and every hour has a main category, a location (the places list) and a type of work.
- Main categories: Farm management, Gullies & Natives, Orchards, Property & Grounds, Firewood, Projects, Others. Yurts stays outside the farm budget.
- Old names change once: Admin to Farm management; Gullies, Planting and Trapping to Gullies & Natives; Repair to Property & Grounds; Meat and Pommeau to Projects. An old name sent by a phone that was offline is changed as it arrives.
- Each main category has its own type of work list. Harnold edits both in Settings.
- Dam build is under Projects as "Wetland and water security". "Stock and pasture" is added under Property & Grounds, because moving sheep had no place.
- Existing jobs get a type of work from their words. No clear match stays blank.
- New jobs: category and type are suggested while typing. A choice made by hand is never overwritten. Jobs from quick add, the bot and the connector are filled in by the server.
- Hours follow the job's category and type until the month is approved. Then they are fixed. The category is also stored with the hours, for a job that is deleted later.

## Step 2: end of day check

- "My day" shows today's hours: every job and other hours, with the total. Each line can be changed, and hours can be added.
- "Submit my hours" records the day as checked. A work day with no hours can be submitted as "I didn't work today".
- Changing hours after submitting is allowed. The screen then offers "Submit again".
- At 6 pm Auckland time on a person's work day, anyone who hasn't submitted gets one email with a link. Odd jobs people only get it on a day they have a job. Nothing is sent on days off.
- The reminder runs on the 30 minute tick, so it goes out between 6 and 6.30 pm.
- The email needs the Gmail send permission. Until Harnold reconnects Google, the app shows the reminder on screen only.
- Since 29 December there is a clock too. Clock in and Clock out are on the home screen and the Plan. Clocking out opens the day with start, finish, break and the jobs filled in, and one tap saves and submits it.
- Half an hour or more next to timed jobs stays open when clocking out, to name as a small job (cleaning tools, tidying up, something else) with a note, or to put on the jobs.
- Payroll keeps using the job hours. The clock is the check: the Hours page and the month check show days where the two differ, or where nobody clocked out.
- The 6 pm reminder is now a phone notification. The email is only used for someone without one, once Gmail may send.
- A morning notification (7 am, the time is in Settings) opens Today with the jobs of the day. Only on days with work.

## Step 3: month approval and sending

- Month check: missing work days, days not submitted, days over 10 h, edits after the day, hours without a category or type of work, and hours that look filed under the wrong category.
- Approve month fixes the hours and writes them to the budget sheet in the Jibble layout (Date, Name, Project, Activity, Hours, Notes). Project is the main category, Activity the type of work, Notes the location and job name. Yurts hours are left out.
- Own labour hours and cost for each budget project go on the projects tab.
- Rates and email addresses are read from the budget sheet when sending, never stored.
- Otto's and Eli's invoices are matched with their recorded hours.
- Preview, then Send: a timesheet PDF to each person, the summary PDF to Gary and Carlene.

## Step 4: leave and Smartly

- Leave days for employees: annual, sick, public holiday, alternative day.
- The Smartly file has the same layout as now. Codes are kept in the app's settings, not in the repo. Alex hasn't been asked yet; nothing is sent to Smartly without Harnold.

## Added 24 Dec (evening)

Steps 1 to 4 and 6 to 10, the map from anywhere, the Jibble comparison and the tick lists are all live. On a phone the small map doesn't show the details card; it shows in full screen and on the map page.

Only step 5 is left: use the app beside Jibble in January and February, compare each month, and turn Jibble off before 1 March.

### Map from anywhere

- A map button in the phone's top bar and in the PC menu, on every page. It opens `/map`: the farm map over the whole page.
- Pins: today, this week, all open jobs, or none. A pin shows its card, and opens the job.
- "Go to" picks a place and zooms to it.

### Step 5: compare with Jibble

- While Jibble fills the budget sheet, the month check can compare the app's hours with the sheet's rows for that month, per person and per day.
- It only reads the sheet. Yurts hours are left out on both sides. Days that differ by less than a quarter hour count as the same.

### Step 10: tick lists

- Harnold makes lists in Settings: a name, weekly or monthly, the lines, and who it is for (everyone, or picked people).
- They show on Today. A tick is shared: it says who ticked it and when. Ticks wait on the phone when there is no signal.
- A weekly list starts again on Monday, a monthly list on the 1st. Harnold sees what was left open last time.
- Ticks are not hours.

### Last things from the old pages

On the branch. The Plan page and the job card can now do these too:

- Not done yet: puts a done or skipped job back on the list (Harnold).
- Change people and priority on the card, without opening the whole form (Harnold).
- Print week and Print month, for everyone or the person picked. Late work is printed on this week's sheet only.
- Weather with hourly rain and wind above the week and the day. The crew sees the saved forecast; only a manager can ask for a new one.
- Crew can edit a job they added while it waits for Harnold. After that they have Change date, notes, steps and Skip.

Staying on the Today page: the daily plan and the month figures.
