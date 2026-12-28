# Hand release, planting and trap maps

**Why:** Harnold wants to see on the map what is released, planted and trapped, and what still needs doing, without keeping lists. He asked for the three overviews on 28 Dec 2026 and to keep things simple.

## Approaches

1. **Tick it off on the map (picked):** three more views on the Farm map page. Finished hand release jobs count by themselves; anything else is ticked on the map. Traps are pins dropped on the spot.
2. Lists from Harnold first, typed in by Claude: slow, and out of date after the first round.
3. All in Atlas: no dates, no crew access, no signal in the gullies.

## How it works

Farm map gets a row of buttons: Jobs, Hand release, Planting, Traps. Each of the last three shows the map with a list beside it (PC) or under it (phone). Tap an area, pin or line to open its details in the list. In full screen the details show on the map.

- **Hand release:** every planted area, by planting year. Green is done, orange partly done, blue has a day in the plan, red still to do, grey only just planted. "Done" means released since the day the round started. A manager starts a new round by changing that day, and everything is to do again. This works with any number of rounds a year.
- What counts as released: a finished Hand release job linked to the area, or anyone's tick on the map with its day. Hours on an open job count as partly done. A tick also finishes the open job, when that job is for this area only. A wrong tick can be taken off.
- **Planting:** every area still to plant, one colour per year, and this season's planted ones in green. Anyone taps Planted, and the area moves to Hand release. Atlas can say planted too; the last tick in the app wins.
- **Traps:** anyone drops a pin (on the map, or where they stand) with a kind and how often to check. Everyone logs a check: nothing caught, or what and how many, and new bait. Green is checked in time, orange is due. Taking a trap away keeps its records.
- **Who may do what:** everyone ticks areas and sets traps. The crew take off, change or take away only their own; managers everything. Only managers start a new round. Harnold sees what others tick and set under Needs you, with Seen; checks of traps are not news.
- **No signal:** the last list opens, and ticks, checks and new traps wait on the phone.

## Data

`farm_plant_marks` (area, released, part, planted or unplanted, day), `farm_traps`, `farm_trap_checks`, `farm_field_news` (what Harnold has not seen), and the start of the round in `farm_settings`. Areas and shapes stay as loaded from Atlas.

## Not included

Making a new set of jobs for each round, photos on traps, and BioGro reports of the trapping.
