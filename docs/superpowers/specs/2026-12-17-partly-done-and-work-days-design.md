# Partly done and work days: design

Date: 17 December 2026. Asked for by Harnold. Approved: Harnold said "finish the partly done job as well and push it live" (17 Dec).

## Intent

Jobs often take more than one go. Today a crew member can only press Done (job finished) or leave the job, so a half finished job drops off the plan or turns up as Overdue until Harnold notices. Partly done records today's work and puts the rest of the job on another day in one step.

"Next working day" needs to know who works when. The crew are new and each works their own days, so Harnold sets each person's days. Jason and Olle no longer work regularly but still come in for odd jobs, so they stay on the team but stay out of the way.

Harnold wants control while the crew is new: every day a crew member adds or moves through Partly done goes to him to check in the evening, like crew moves now.

## Goals

1. A Partly done button on the Done pop-up. It saves the hours and stock like Done, leaves the job open, takes an optional "What's left?" note, and offers two ways to carry on:
   - Next working day: the job keeps today and gains the person's next working day.
   - Pick a day: today is swapped for the chosen day.
2. Both go onto the plan at once and into Harnold's Needs you list, where he presses Seen or Undo as for crew moves now.
3. Each team member has work days (Mon to Sun ticks), set by Harnold in Settings. New members start on Tue, Wed, Thu.
4. Each team member has an "Odd jobs only" switch, set by Harnold.
5. The plan's "Extra day" warning uses the work days of the people on the job instead of the fixed Tue to Thu.

## Non-goals

- No farm-wide days off list (24 and 31 Dec and the like). Harnold unticks days or moves jobs by hand.
- No change to how Harnold himself uses Done. He gets Partly done too, and his changes need no check, as now.
- No auto-fill. It does not exist yet; when it is built it must skip odd jobs people.
- Push messages and reminders do not exist yet; when built they must skip odd jobs people.
- No taking people off the team (no delete).

## Anti-goals

- A crew member must never be able to add days to a job outside Partly done. The current rule ("Ask Harnold to add or remove days") stays for ordinary moves.
- Partly done must never mark the job done or count as a completion.
- Hours from odd jobs people must never be dropped from Hours, timesheets or totals.

## How it works

### Partly done

The Done pop-up gets a second button: **Partly done | Done**. The hours box and stock list stay the same; for Partly done the hours are still required.

After Partly done the pop-up shows a second step:

```
Partly done: Mulch young apple trees
What's left?  [ about half the row on the east side        ]
Carry on
  [ Next working day: Tue 22 Dec ]
  [ Pick a day ]  -> date box, today or later, not after the do by date
  [ Leave it for Harnold ]
```

- **The worked day is replaced, not kept.** Both carry-on choices take the job off today and off any past days, keep its later days, and add the carry-on day. The hours and the Needs you line are the record that it was worked. (Keeping today would make the job Overdue tomorrow.)
- **A job that already has a later day** offers "Carry on Wed 23 Dec (already planned)" instead of Next working day, and adds no day. So when two people press Partly done on one job, the second one sees the day the first one added.
- **Next working day** is the first day after today that is one of the saving person's work days and is not already one of the job's days, and is on or before the job's do by date. If there is none, the button is not shown and the person is told "No working day before the do by date. Pick a day or leave it for Harnold."
- **Pick a day**: the new day replaces today in the job's days. Other future days of the job stay.
- **Leave it for Harnold**: the job's days do not change.
- The "What's left?" note is added to the end of the job's notes as `Partly done Thu 17 Dec (Kit): <note>`.
- Jobs with a fixed date, calendar-linked jobs, recurring jobs, jobs waiting for Harnold's check, and spray jobs with a mix offer only **Leave it for Harnold**, with the reason shown. Sprays stay with Harnold because a moved spray shifts the BioGro intervals of the sprays after it.
- "Today" is the real Auckland date when the server receives the save (an offline save sent the next day works from that day).
- A Partly done job is not "Overdue" the next day when a carry-on day was chosen, because it still has a future day.
- When the job is a spray with a mix, the BioGro record step after Done also follows Partly done (the spray part done today is recorded).

### What Harnold sees

Every crew Partly done makes one Needs you line, whichever carry-on was chosen:

```
Kit: partly done Mulch young apple trees on Thu 17 Dec. Carries on Tue 22 Dec.
What's left: about half the row on the east side
[ Seen ] [ Undo ]
```

- Undo puts the job's days back as they were before the Partly done. It does not remove the hours or the note.
- "Leave it for Harnold" lines read "...Needs another day." and have Seen only.
- Harnold's own Partly done makes no Needs you line.

### Work days and odd jobs only

Settings, team list (Harnold only), each active person:

```
Kit     Mon [ ] Tue [x] Wed [x] Thu [x] Fri [ ] Sat [ ] Sun [ ]   Odd jobs only [ ]
Jason   Mon [ ] Tue [x] Wed [x] Thu [x] Fri [ ] Sat [ ] Sun [ ]   Odd jobs only [x]
```

- At least one day must stay ticked.
- Odd jobs only people are left out of the crew plan's columns unless they have a job in the week shown, and are listed last in assignee pickers under "Odd jobs only". They can still be put on a job by hand. Their hours count as normal everywhere.
- The plan's Extra day warning on a day shows when the day is not a work day of any person on the job. A job with nobody on it uses Tue, Wed, Thu.

## Constraints

- Public repo: test fixtures use made-up names (Kit, Lou, Sam). No pay rates, emails or personal details.
- Server is the authority: the move rules live in the shared planning rules and the server checks them again. The phone's check is only for showing the buttons.
- Offline: a Partly done saved offline queues like Done does now.
- New database columns go in a migration that runs on merge.
- NZ English, no underscores or dashes in visible text.

## Approaches

- **A. Work days per person (picked by Harnold).** Days and the odd jobs switch live on each team member. Next working day uses the saving person's days; the Extra day warning uses the people on the job. A little more to build than B.
- **B. One farm set of days.** Simpler, but wrong as soon as two people work different days, which is already the case.
- For Partly done the alternative was letting crew add a day without a check. Harnold ruled that out: every carry-on goes to him while the crew is new.

## Decided by Harnold

- Per person work days (approach A).
- Crew carry-ons go to Harnold to check (Seen or Undo in Needs you), both for next working day and a picked day.
- Jason and Olle become "odd jobs only": still on the team for odd jobs, left out otherwise.

## My calls (Harnold can change these)

- The third choice "Leave it for Harnold", so a crew member is never forced to pick a day.
- The note goes on the end of the job's notes with the date and name.
- New members start on Tue, Wed, Thu.
- Undo puts back the days only, not the hours or note.

## How it is built (my calls)

- The task save gains a `partlyDone` part: `{ day, carryOn, note }` (carryOn a date or empty for Leave it for Harnold). The server works out the new days itself with a shared rule, appends the note, and writes the crew move log. This uses the existing save path, so offline saves queue as now.
- The crew move log gains a kind (move or partly), the note and the worked day.
- Team members gain work days (weekday numbers, default Tue, Wed, Thu) and an odd jobs switch, changed through the existing team update.

## Left to the builder

- Storage of work days (a list of weekday numbers on the member) and of the move kind and note on the existing crew move log.
- Exact layout of the second step and of the Settings rows, within the sketches above.
