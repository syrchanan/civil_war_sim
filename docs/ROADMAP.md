# Imperial Generals — Roadmap

> Single source of truth for goals, priorities, and design decisions.
> Status: ✓ done · ► next · ○ backlog · ⏸ parked

> **2026-11-14: the Python engine is removed.** The TypeScript engine is the only engine, and the project lives at
> the repository root (formerly `web/`). Its defaults are edited in `src/engine/defaults.json` (they were
> `config/*.yaml`), and `src/engine/fixtures/` holds golden fixtures recorded from the former Python engine, now
> frozen. Phase A and the build notes below describe what was built in Python at the time and are kept as a record
> (git keeps the code). Tuning (A13) and any tools it needs are built in TypeScript.

---

## What we're optimising for

This project replaces the battle resolution in the admin-run game at
[imperial-generals.connorhanan.com](https://imperial-generals.connorhanan.com/). Today admins invent casualty numbers
with no formula. The goal is a **combat resolver** that admins trust:

- Admins/players **place units interactively**; the engine does **not** handle movement.
- A battle is a sequence of **rounds of fixed game time**. The admin picks the round length and the number of rounds
  based on the battle's scale.
- Each round, the engine resolves combat between the engaged units and reports casualties and morale.
- The Lanchester structure is correct. The work is to **tune it** so each stat and unit-type combination performs
  sensibly, including rock-paper-scissors advantages between unit types.

One language, two audiences:

| Audience | Surface |
|---|---|
| Players and admins | Static client-side page on GitHub Pages: a **player mode** (fuzzy estimates) and an **admin mode** (exact seeded result) |
| Developer tuning the math | The TypeScript engine (`src/engine/`) and its tests; tuning tools are rebuilt in TypeScript as needed (A13) |

Until 2026-11-14 a Python engine was the reference implementation, with the tuning CLI; it has been removed.

Out of scope for now: movement, cover, weather. Since the positions pass (P1–P5), the engine uses range, facing and
flanks, flight, elevation and line of sight over a terrain grid; without one, a battle is on flat, open ground.

---

## Status Summary

### Phase A — Tunable Python core (removed 2026-11-14; its engine design lives on in TypeScript)
| # | Item | Status |
|---|---|---|
| A1 | Cross-language seeded RNG | ✓ |
| A2 | Morale model + time calibration (minutes) | ✓ |
| A3 | Per-battle parameter set + fast event log | ✓ |
| A4 | Round engine: N regiments per side, `resolve_round` | ✓ |
| A5 | Orders / targeting graph (merged into A4) | ✓ |
| A6 | Morale break / retreat: rout captures, wounded | ✓ |
| A7 | Unit-type matchup matrix | ✓ |
| A8 | Battle state serialization (JSON contract) | ✓ |
| A9 | Setup file + step API + CLI | ✓ (removed 2026-11-14) |
| A10 | Tuning harness: batch runner + matchup stats | ✓ (removed 2026-11-14; to rebuild in TS for A13) |
| A11 | Player-made validation scenarios (expectations + feedback) | ✓ (removed 2026-11-14) |
| A13 | Tuning pass on the A10 findings | ⏸ (user, 2026-11-15: after Phase F; to be done with help) |
| A12 | Field holder from battle performance (`finish` 'auto') | ✓ |

### Phase B — Playable web client
| # | Item | Status |
|---|---|---|
| B1 | TypeScript port of the round engine (replaces stale v0.2 port) | ✓ |
| B2 | Parity fixtures: Python ↔ TS identical results | ✓ (frozen as golden fixtures 2026-11-14) |
| B3 | GitHub Pages client: place units, set round length, resolve; the map | ✓ (deploys from main) |
| B4 | Player mode (Monte Carlo estimate ranges) vs admin mode (exact) | ✓ (2026-10-23) |
| B5 | One side per player (player files), admin rounds and modifiers, army files, phones | ✓ (2026-10-24) |

### Positions pass (2026-11-13 →)
The engine starts using where units stand. Each stage was built Python first (red/green TDD), then the TS port with
exact parity, then the client. Tuning waited until the pass was done.

| # | Stage | Status |
|---|---|---|
| P1 | Range: fire falls off with distance; charges take the distance | ✓ (2026-11-13) |
| P2 | Facing and flanks: fire only within the front arc; flank and rear attacks hit harder | ✓ (2026-11-13) |
| P3 | Flight: broken units flee during the round, slowing; pursuit and fire can catch them | ✓ (2026-11-13) |
| P4 | Terrain map: ported to TS, saved in the state file as a grid both engines read | ✓ (2026-11-13) |
| P5 | Elevation and line of sight from the terrain | ✓ (2026-11-13) |
| Then | Tuning pass (A13), in TypeScript | ⏸ (2026-11-15: after Phases E and F) |

### Phase D — Game flow and UI overhaul (2026-11-13 → 2026-11-15, merged in #12)
Decided with the user and the admins over the style A mockups (https://claude.ai/artifact/U3DDr5zsH8ssS1yQdAGqS2).
Built on one long-lived branch, merged when complete, so players never see a half-built UI.

| # | Stage | Status |
|---|---|---|
| D1 | File formats v3: unit `org` (corps / division / brigade), battle `plan` (rounds planned, start clock, phase, deployment zones); deployment and opening the battle (web engine); player file v3; army CSV with org | ✓ (2026-11-13) |
| D2 | Theme and shell: style A tokens, bundled fonts, map-centred layout with a docked unit card, phase router | ✓ (2026-11-14) |
| D3 | Battle screen: restyled map, orders given in the unit card, tabs, round strip | ✓ (2026-11-14) |
| D4 | Setup, army review (players submit, admins approve) and round 0 deployment | ✓ (2026-11-14) |
| D5 | Round results as a dispatch | ✓ (2026-11-14) |
| D5b | Layout: the map at viewport height on the left, one tabbed sidebar on the right (Unit, Orders, Armies, Dispatches, Result), each tab scrolling on its own (user, 2026-11-14: the unit card pushed the panels down the page) | ✓ (2026-11-14) |
| D6 | Large battles: org-grouped lists, Reconnaissance lookup, optional brigade / division orders and placement | ✓ (2026-11-14) |
| D7 | Battle end: verdict, ledger, generals, regiments ranked | ✓ (2026-11-14) |
| D8 | Phones, cleanup, merge | ✓ (2026-11-14; the merge is the user's) |

Later: roads, fences and railways (map stages 4–6, now Phase E); a dark "lamplight" theme; pixel cutscenes.

**Parity (user, 2026-11-13):** only the core engine (combat resolution) was kept in parity between Python and
TypeScript; the game flow and the web experience were web only. Since the Python engine's removal (2026-11-14)
everything is TypeScript, and D1's Python side below is a record.

**D1, built:**
- **State file version 3** (version 2 still loads):
  - each unit's `org` (`{corps, division, brigade}`, optional names: they organise lists and never affect combat);
  - the battle's `plan` (`rounds_planned`, `start_clock` 'HH:MM', `phase` deployment / battle, `zones` per side
    `{x, y, w, h}` in yards).
  - Both are validated (`validateOrg` / `validatePlan`, `plan.ts`). Reference files for versions 2 and 3 are in
    `src/engine/fixtures/` (`battle_state_v2.json`, `battle_state_v3.json`); the tests load both. (Python also
    accepted them in setup files and carried them through `scenario_from_state`, until its removal.)
- **The game flow (web engine only):**
  - no round is fought while deploying;
  - `openBattle` checks every standing unit is placed inside its side's zone (problems named), then opens round 1;
  - `setRoundsPlanned` (at least the rounds fought; null is open-ended); `inZone`, `deploymentProblems`.
- **Player file version 3:** carries org (the enemy's for units seen). While deploying it holds no enemy unit at
  all. Versions 1 and 2 still open.
- **Orders files are unchanged:** a round 0 deployment is an orders file with places and no orders.
- **Army CSV:** optional `corps`, `division` and `brigade` columns, carried into the battle.
- Not done: the players' xlsx template got no org columns (that Python workflow has since been removed).

**D2, built:**
- **Theme** (`style.css`): style A tokens (parchment, ink, rules, oxblood accent, Union blue, Confederate brown-gray,
  field colours), square corners, restyled buttons and inputs, focus rings. Light only; the old dark-mode block is
  gone until the lamplight theme.
- **Fonts, bundled** (no requests to Google): IM Fell English SC for display, Source Serif 4 for body, from the
  `@fontsource` packages (OFL, pinned).
- **Shell** (`App.tsx`):
  - a header bar with the battle's name, where it stands ("Round 2 of 4 · 2:00 pm", "Round 0 · deployment",
    "Nightfall · 3 rounds fought", from `plan` and `clockText`) and the file actions;
  - the field, with the selected unit's card docked beside it (a hint when none is selected);
  - a tabbed panel (Orders, Armies, Dispatches, Result) that opens on the tab the phase needs (setup and deployment
    on Armies, battle on Orders, nightfall on Result). A tab picked stays until the phase changes. Every panel stays
    on the page, hidden by style when not chosen.
- Phones: everything stacks. The header's buttons are still one per line; D8 tidies them.

**D3, built:**
- **Orders from the card** (`OrderCard.tsx`): under the selected unit's card while a round is being ordered, for a
  unit the viewer commands (the admin any, a player their own). It has a segmented Fire / Charge / Hold (Hold /
  Rally when broken; only what the unit can do), the target (broken targets marked), the range and effect (marked
  when fire can't tell: out of range, outside the front arc or no line of sight), a battery's ammunition, and "if
  the target breaks". The orders table under the Orders tab stays, for the whole army at once.
- **The round strip** (`RoundStrip.tsx`) under the field: rounds fought with their clock (click to see one on the
  map as it began), the round being ordered, the rounds still planned (dashed), nightfall.
- **The map** takes the theme's colours and gains a compass rose.

**D4, built** (decided with the user: CSV in and a note out; setup saveable; zones as bands; players' own table):
- **Setup** (`SetupPanel.tsx`, docked beside the field before the battle):
  - the admin sets the day (battle name, first round's clock, round length, rounds planned or open-ended), the
    ground and seed, and how deep each side's zone is: a band along its own edge (default 360 yd, which draws the
    armies up where the zoneless layout did). The zones are drawn on the map.
  - **Open round 0** builds the battle in deployment, with the plan and zones, each side drawn up inside its
    own zone (`defaultLayout` takes the zones). It needs both armies approved. **Start battle** still fights at once
    (practice, or admin-placed) and carries the day's plan and name.
  - A player's dock explains how to send an army and keeps a practice battle.
- **Setup file** (`setupFile.ts`, `imperial-generals-setup` v1, web only): name, sides, seed, ground, round length,
  rounds planned, start clock, zone depths, the unit drafts (with org) and each side's review. Saved from the setup
  panel and opened with the same button as a battle (admins only).
- **Army review** (`ArmyReview.tsx`, under each army's table while setting up):
  - an army CSV loads the lines it can read; the others are left out and listed (a wrong header or no readable
    line still loads nothing);
  - the review lists the problems (each linked to its highlighted row), shows the army at a glance against the
    other side, and takes a note;
  - **Send back** puts the note and the problems together, copied when the browser allows and shown either way;
  - **Approve** only works once no problems are left (the left-out lines can be let go);
  - any change to a side takes its approval away;
  - the army tables gain corps, division and brigade per unit;
  - players see their own army first and pick their side there, with the other side folded away to practise
    against.
- **Round 0** (`DeployPanel.tsx`, under Orders while deploying):
  - a player sees how many regiments stand in their zone (any outside are listed and marked on the map) and
    sends the file (Send deployment);
  - the admin sees whose deployment is in and opens round 1 once every unit stands in its zone;
  - a deployment is an orders file for round 0 with places and no orders; player files are named for round 0;
  - loading checks the round and refuses orders in a deployment;
  - nothing is aimed while deploying.
- Not done: dragging zone edges on the map (D8); brigade-at-a-time placement and org-grouped lists (D6).

**D5, built:**
- **The dispatch** (`dispatch.ts`, pure; `DispatchCard.tsx`): each round told as a newspaper report.
  - **Headline**, from the most notable event: a battery overrun or a regiment wiped out, then charges that
    broke their target or went home, then charges thrown back, then breaks ("Three regiments break"), then a rally;
    else how many fell ("A quiet round along the line").
  - **Summary**: up to three sentences in the order things happened (charges, breaks with their clock time,
    rallies, flights); a unit broken by a charge is told with the charge.
  - **Regiments**: lost, left and state per regiment. The state is steady (morale ≥ 60% of its start), shaken
    (≥ 30%), wavering, broken or wiped out. The admin sees both sides; a player sees "Your regiments".
  - **Charges** with their clock time.
  - **Of the enemy** (players only): prisoners taken (roughly), enemy regiments seen to break, and those that moved
    out of sight.
- **Where it shows:**
  - in the dock after the admin fights a round, and when a player opens a new file with rounds in it;
  - **On to round N orders** closes it (**Close** for an earlier round, or at nightfall); **Replay on the map**
    shows the round as it began;
  - clicking a fought round in the round strip opens its dispatch with the replay, and the round being ordered
    closes it.
- **The Dispatches tab** lists every round's dispatch, latest first, each with **The full report** (the old
  per-unit table, charges, target switches, modifiers, flights and rallies) folded underneath.

**After D5** (browser pass, 2026-11-14, Playwright on desktop):
- Contact reveals: an enemy unit that charges, is charged by, or trades fire with a side's unit is seen by that
  side as that round began (where it came at them), so a player's file and dispatch tell of a charge from a unit
  they couldn't see before. Not where it stands now, which could leak a move made since (`sight.ts`).
- Fixed: the round strip while deploying (round 1 was missing); the map's hint while deploying; morale on the unit
  card while replaying; the dispatch tables in the dock; a loaded army file's problems shown twice; the army tables
  overflowing at 1440 px.

**D5b, built** (the layout):
- **Map + sidebar**: under the header, the field on the left and one tabbed sidebar on the right, filling the
  window. Each column scrolls on its own, so selecting a unit or reading a dispatch never moves the map (checked in
  the browser: the map's box is unchanged after a selection). Below 900 px wide the page stacks (phones: D8).
- **Tabs by phase** (`PHASE_TABS`, store): setup Setup / Armies / Unit; deployment Deploy / Unit / Armies; battle
  Unit / Orders / Armies / Dispatches / Result; nightfall Result / Dispatches / Armies / Unit. The open tab is a store
  signal: a unit selected or aimed opens Unit; a round fought, a file opened with rounds in it, or a fought round
  clicked on the strip opens Dispatches (that dispatch first, with the way on); "On to round N orders" goes to Unit.
- **Widen / Narrow** in the tab bar: the sidebar takes 60% of the width for the wide tables, remembered per viewer.
  The sidebar is a CSS size container: while it is narrow, the tables you edit (armies, orders, guesses, modifiers)
  become cards, as on phones; widened, they are tables again.
- Also: a unit locked in melee with one of a side's units is seen by that side now (`sight.ts`); the unit card
  words morale as the dispatch does (steady / shaken / wavering).

**D6, built** (large battles: 60 to 80 regiments a side):
- **Field size per battle** (setup): Small 2,000 × 1,200 yd (as before), Medium 4,000 × 2,400, Large 8,000 × 4,800,
  or custom; the setup suggests the smallest on which each side draws up in three lines or fewer. Saved as
  `plan.field` (left out at the default, so older and default battles save as before). Zones take 30% of the
  field's height by default; generated ground keeps about a hundred cells across.
- **Map zoom and pan**: wheel, + and -, drag open ground; "Whole field" shows it all. Symbols, labels, the compass
  and the scale bar keep their size on screen.
- **Big test armies** (`bigBattle.ts`): `bigArmies(seed)`, two seeded armies of seventy (a corps of three divisions
  of four brigades, batteries and cavalry); `groupByOrg` for lists by corps, division and brigade. At this size a
  round takes about 20 ms and both sides' sight about 50 ms.
- **Grouped rosters** (Armies tab, `Rosters.tsx`): each side by corps, division and brigade, with regiments and men
  (now of at the start), folding open to its regiments; a regiment clicked is selected. The enemy only as far as
  known (seen or last seen, men roughly). The admin's army review names each problem's brigade.
- **Reconnaissance** (Recon tab in battle and at nightfall, `Recon.tsx`): everything known of both armies as of the
  battle's clock, grouped by division and brigade, with a search and filter chips with counts. A player sees Ours
  (exactly), In sight (roughly) and Lost from sight ("? last seen round N"); the admin sees each side whole. A
  regiment clicked is selected and brought to the middle of the map.
- **Brigades and divisions on the map**: a Regiments / Brigades / Divisions switch (remembered per viewer). Grouped,
  each is outlined and labelled with its regiments and men (roughly for the enemy, counting only what is shown).
  A label selects the group (`GroupCard.tsx`).
- **Group orders**: for the viewer's own group while ordering, pick an enemy brigade in sight and Fire / Charge /
  Hold. Each standing regiment takes the nearest regiment of that brigade it can reach (fire: in range, front arc
  and sight); the rest hold. The card says how many reached and how many were changed by hand since. The engine
  stays per regiment.
- **Placing brigades** (deployment): the Deploy tab lists brigades with whether all stand inside the zone; a
  brigade's card draws it up around where it stands (One line, Two lines, Column), facing the enemy. Dragging a
  brigade's or division's outline moves all of it; each regiment can still be moved on its own.

**After D6** (browser pass, 2026-11-14, Playwright on desktop, seventy a side on a Large field):
- **Labels give way** (`declutter`, `field.ts`): regiment and group labels that would overlap are hidden, the
  selected one's kept; zoomed in, more fit. A regiment's Unit card links to its brigade and division, the way to a
  group whose label gave way.
- **A brigade's label drags it** while deploying (its regiments cover most of its outline).
- **Formations keep to the zone** (`shiftInto`): drawn up near the zone's edge, the whole group shifts back inside.
- **A brigade's charge** takes only regiments it could reach within the round at its charge pace (until movement).
- **The Dispatches tab** puts the dispatches before the strength charts, so the round just fought is in sight.
- **Open, for later** (user, 2026-11-14):
  - A fixed most charge distance until movement exists? At the default 60-minute round the charge pace reaches
    7,200 yd (infantry), so the round-reach limit only bites in short rounds; the engine lets any charge land by the
    round's end. Movement (a per-round budget per unit, deciding charges, getting into range and pursuit) is to
    replace it.
  - The player file does not carry the round length: players plan with 60 minutes whatever the admin set.

**D7, built** (the battle's end; user, 2026-11-14: in the Result tab, opened wide, the map beside it):
- **At nightfall** (`finish`, or a finished battle opened from its file) the Result tab opens, the sidebar widened
  for that page only (a viewer's Narrow choice is not overwritten). Players see it all by opening the admin's
  battle file: the fog lifts once the battle is over.
- **The verdict** (`ending.ts`, pure): who holds the field, the winner's verdict as a headline ("A Decisive Union
  Victory", "A Pyrrhic …", "A Drawn Battle"), each side's casualties, and why the field went as it did.
- **The butcher's bill**: went into battle, killed, wounded, captured or missing, casualties, wounded back, guns
  lost, regiments broken; the men still in the ranks as bars.
- **The generals**: each side's general from the ladder, "at Ulm (1805): the stronger army, and was beaten" (odds
  from the expected share, outcome from the verdict); folded under it the odds against the day (expected and
  achieved) and the three parts of the result with their weights (`resultParts` / `ratingParts` in
  `commanders.ts`, the same numbers as before); the 15-general ladder with each side's marked.
- **Regiments ranked**, both armies: by casualties inflicted per man lost (none lost counts as one, so a regiment
  that never fought ranks low and reads "—"), inflicted, share of men kept, or time before breaking; ties to the one
  that inflicted more. Each with what it inflicted and lost and its day ("Broke in rounds 1 and 2, rallied",
  "Wiped out in round 2", "Shaken at nightfall"); a name selects it and centres the map. Over ten regiments: the
  best five, the worst five and all of them folded.
- **The full ledger**, folded: the former side-summary and casualties-by-unit tables, unchanged.

**D8, built** (phones; user, 2026-11-14: the phone mockup's layout, pinch to zoom, zone edges on the map):
- **Phones** (≤ 640 px; 641–900 px still stack as one page): the header, the field and the sidebar at the window's
  height, each scrolling on its own; the tabs in a bar along the bottom. The header holds the battle's name, where
  it stands and the one main action (a player's orders out, the admin's orders in); the other file actions fold
  behind **Files** (CSS only: on a wider screen they all show). The map fits the width (no more sideways scroll),
  its zoom buttons top left and the outline switch bottom right; the rounds of the day in one sideways row; the long
  map hint is left out.
- **Pinch to zoom**: two fingers zoom about their middle; a second finger stops a pan or a unit being dragged, and
  a finger left over does nothing until all are lifted. The map takes `touch-action: none`.
- **Zone edges**: in setup the admin drags a zone's inner edge on the map (or focuses it and uses ↑ / ↓, Shift for
  50 yd) to set its depth, from a yard to half the field.
- **Cleanup**: the phone-only sideways-scroll note and rules removed (a sweep found no unused classes or exports);
  the README tells the new game flow; the changelog lists Phase D.
- **The merge**: the branch is pushed and a pull request opened into `main`; the user merges it.

### Phase E — The map (2026-11-15 →)
What the ground can be, generated and saved, before the engine uses it (user, 2026-11-15: the map informs how the
engine changes are written). Takes in map stages 4–6 from Phase C. Details, concerns and open decisions per stage:
see [Phase E](#phase-e--the-map).

| # | Stage | Status |
|---|---|---|
| E1 | What the ground is: kinds, rough, lines, crossings and settlements decided; grid sizing; the terrain format; old readers removed; fixture re-record tool | ✓ (2026-11-15) |
| E2 | Landforms: placed and named ridges, hills and valleys over noise; heights that drain; realistic heights; presets as dials and named types; zones placed by the admin; cliffs as lines | ✓ (2026-11-15) |
| E3 | Water: streams, rivers and lakes, crossings | ✓ (2026-11-15) |
| E4 | Fences, walls and buildings | ✓ (2026-11-15) |
| E5 | Roads and railways (cuts and embankments) | ✓ (2026-12-13) |
| E6 | The map in the client: layers, legend, map hover tooltip, presets | Layers, legend, tooltip ✓ (2026-12-13); names on the map and contours ○ |
| E7 | The map editor: an admin tab to adjust the generated map or draw one from scratch | ○ |

### Phase F — The ground in the engine (after E)
Cover and charging uphill, planned as a whole so each part of the engine is written once (user, 2026-11-15). Tuning
(A13) waits until F is done. Details, concerns and open decisions per stage: see
[Phase F](#phase-f--the-ground-in-the-engine).

| # | Stage | Status |
|---|---|---|
| F0 | Groundwork: named fire factors, param conventions, the old position `cover` field | ○ |
| F1 | Where a unit stands and what it sees: the ground along its front; sight and range over the new ground | ○ |
| F2 | Cover from fire: woods, rough ground, fences, walls, buildings | ○ |
| F3 | The approach: charges over the ground between, uphill and downhill, water | ○ |
| F4 | Flight and pursuit over the ground | ○ (in or out: decide at F3) |
| F5 | Client and rollout: the factors shown, admins told | ○ |

### Phase C — Later
| Item | Status |
|---|---|
| Between-battle morale reconciliation / cooling-off | ⏸ (admins handle it for now; battles may not run back to back) |
| Rally override for broken units | ✓ (2026-11-13, both engines + client) |
| Admin effect modifier | ✓ (per unit per round in B5; per side for the whole battle 2026-11-13) |
| Finer outcomes: decisive / Pyrrhic / plain victory, defeat, draw | ✓ (2026-11-13) |
| Commander rating: historical general by performance | ✓ (2026-11-13; odds from the order of battle) |
| Weapon range stat + range/distance accuracy | ✓ (2026-11-13; covered by P1: close and max range per weapon and ammo) |
| Terrain map in the web client | ✓ (2026-11-13, P4: elevation presets, woods, rough ground; rivers not ported) |
| Map hover tooltip: terrain type, cover, elevation and the like for the spot under the cursor | → Phase E (E6), cover added in F5 |
| Unit info on click: the selected unit's box under the map (vignette, kind, men, quality, status, order, ground); foes show only what could be seen | ✓ (2026-11-13; a hover quick-read is still open) |
| Unit vignette: pixel art of the selected unit doing what it's ordered to | ✓ (2026-11-13) |
| Pixel-art cutscenes between rounds and for the result | ○ (user, 2026-11-13) |
| Terrain effects: cover (woods, rough ground) and charging uphill | → Phase F (F2, F3) |
| Terrain effects: fences and walls | → Phases E (E4) and F (F2, F3) |
| Weather | ⏸ |
| Lakes, river→lake termination, roads, fences (map stages 4–6) | → Phase E |
| Movement system | ⏸ (admins place units instead) |
| Live multiplayer rooms (Firebase, Google sign-in; real-time + async) | ⏸ (feasible on the free tier, 2026-11-13) |

### Done
| Item | Status |
|---|---|
| Admin YAML config (`ConfigLoader`) | ✓ (removed 2026-11-14: defaults are `src/engine/defaults.json`) |
| Units: Infantry/Cavalry/Artillery, Army, Position, subtypes | ✓ |
| Regiment combat modes (idle / ranged / melee, Lanchester law dispatch) | ✓ |
| Map pipeline stages 1–3 (Voronoi, biome/elevation, rivers) | ✓ (Python, removed 2026-11-14; elevation and woods ported in P4) |
| Streamlit prototype v1 (removed 2026-10-24; the web client replaces it) | ✓ |

---

## Phase A — Tunable Python core

### A1. Cross-language seeded RNG ✓
`utils/rng.py` (`Rng`) is injected into `Simulation(forces, rng=Rng(seed))`. There is no global randomness in combat.
Same seed + same state → **bit-identical** results in Python and JS. The spec the TS port must follow:
- **Seeding**: a 32-bit seed is expanded to 4 state words with splitmix32.
- **Core**: xoshiro128\*\* (32-bit ops only: `Math.imul`, `>>> 0`; no BigInt).
- **`random()`**: 53-bit float from two draws: `((hi >>> 5) * 2^26 + (lo >>> 6)) / 2^53`.
- **`exponential(rate)`**: `-log(1 - random()) / rate`, where `log` is `utils/fdlibm.py`, a pure-arithmetic fdlibm
  port. The Windows CRT `log` differs from V8 in the last bit (1 in 3 samples in testing). The port matched V8's
  `Math.log` on 300k random inputs with 0 mismatches.
- **`state` / `Rng.from_state`**: 4 uint32 words, for serialization (A8).
- Test goldens in `test_utils_rng.py` / `test_utils_fdlibm.py` come from JS/V8 and double as B2 parity fixtures.

### A2. Morale model + time calibration ✓
The old rules A–D are replaced. Measured before the redesign, they barely moved morale: a 4,000-man regiment
annihilated lost 0.7 of 60 raw morale, so every battle ended in annihilation. They also used cumulative losses on
every event, depended on unit size, and used time *remaining* in the round as `delta_t`. Bugs fixed separately
(`5285f24`): one-sided fire recorded no losses; negative weapon codes couldn't be entered.

**Game time is in minutes.** One round is about 60–120 min; a typical engagement (one day) is 3–5 rounds. Longer
battles are separate engagements, since armies redeploy overnight.

**Break point from veterancy + starting morale.** Each unit has a loss fraction at which pure attrition breaks it:
```
w       = α·(xp − 1)/9 + (1 − α)·(morale_stat − 1)/9        # α = weight of experience (default 0.5)
f_break = 0.15 + 0.60 · w^γ                                 # γ = 1.5 → 1/1: 15%, 5/5: ~33%, 10/10: 75%
```
Computed once at battle start from starting stats. Live morale is the **budget** being spent:
`budget = M₀ − M_break`. Same thresholds for every era for now; era-specific later.

**Per casualty on unit i** (N₀ = starting size, f = fraction lost so far):
```
ΔM = −a · (N₀/N_ref)^β · (1 + k·f) · (1 + c·S) · (1 + ψ·[not firing back]) / N₀
a  = budget / (f_break + k·f_break²/2)       # pure attrition (β=c=ψ=d=0) breaks exactly at f_break
```

| Term | Covers | "Off" |
|---|---|---|
| `(N₀/N_ref)^β` | Unit size. β < 0: big units absorb the same % better | β = 0 (default) |
| `(1 + k·f)` | Morale falls faster as the unit bleeds | k = 0 |
| `S`, shock | Per unit: +1/N₀ per loss, fades with half-life H (needs a fdlibm `exp` port) | c = 0 |
| `ψ` | Taking fire while idle or unable to reply | ψ = 0 |
| `dM/dt = −d` while engaged | Wear over time in combat, replacing a separate fatigue system; flat when idle | d = 0 |
| `+b` per fraction of enemy killed | Success lifts morale, **capped at starting morale M₀** | b = 0 |

These depend only on game time and per-unit state, so results don't depend on how the day is cut into rounds.
Tests should check this, and that the same % lost has the same effect at any size when β = 0.

**Calibration targets** (from Napoleonic / Civil War records; refine against Fox 1889, Livermore 1900, Bodart 1916):
- Day totals: loser **25–35%**, winner **12–25%**.
- Break points: morale/xp 5 → **25–35%**; 8–10 → 40–60%; 1–3 → 10–20%. Exceptional stands (1st Minnesota ~82%)
  are tail events.
- Even, sustained firefight: **5–10% per hour** per side. A global kill-rate scale in `combat.yaml` sets this;
  today a 4,000 v 4,000 fight ends in about 1 time unit.

**Built:**
- `utils/fdlibm.py` `exp`: 0 mismatches vs V8 on 300k inputs.
- `battles/morale.py`: `MoraleParams`, `MoraleState`, `break_fraction`.
- `Simulation(..., morale_params=)`: time in minutes; `ranged_kill_rate` / `melee_kill_rate` in `combat.yaml`; the
  battle ends when a side breaks or is wiped out; no event can land past the time limit.

**First calibration probe** (defaults, ranged fire, 200 seeds, one 450-min day):

| Matchup | Loser | Winner | Breaks after |
|---|---|---|---|
| Even 5/5 smoothbore | 28% | 26% | ~4.3 h |
| Even 5/5 rifled | 29% | 27% | ~3 h |
| Veteran 8/8 v green 2/3 | 17% | 12% | ~2 h |
| Rifled v smoothbore | 28% | 18% | ~2.7 h |
| 1000 v 2000, even stats | 27% | 6% | ~1.8 h |
| Elite 10/10 v 10/10 | 65% | 58% | 26% of fights still undecided at nightfall |

**Stat weights raised (2026-10-01)**: effectiveness is computed from each unit's stats (weapon × XP × live morale),
but the old weights made an elite 10/10 unit only ~1.5× as effective as a green 1/1 unit with the same weapon.
Veterancy paid off almost entirely through staying power. The XP boost per level went 4% → 8% and morale
2% → 4%, so elite is now ~2.1× green (fire and melee). The kill rates were scaled ×1.095 so an average 5/5 unit's
casualty rates didn't move (the even-fight probe is unchanged); only the spread widened. A veteran 8/8 beating a
green 2/3 now costs the winner 10% instead of 12%. The exact weights are for A10 to fit.

Open for tuning (A10):
- In even fights the winner bleeds nearly as much as the loser. Historically the gap comes largely from rout losses
  (pursuit, prisoners), which aren't modelled yet (see A6).
- `melee_kill_rate` is a placeholder.
- **Morale gains pin nearly broken units just above the break line** (found 2026-10-01 in the A9 example). In a long
  mutual firefight or melee, each casualty a unit inflicts tops its morale back up (`gain_weight` 0.5), so two
  worn units prop each other up. In the old example, 200 seeds: 76 of 400 unit-runs broke; with `gain_weight` 0,
  200 did. The median unbroken unit ended with 8% of its morale left. Tune in A10.

### A3. Per-battle parameter set + fast event log ✓
**Built** (`imperial_generals/params.py`):
- `BattleParams(combat=CombatParams(), morale=MoraleParams())`: frozen, validated, defaults from YAML.
- `with_overrides({'combat': {...}, 'morale': {...}})`: nested; a partial `weapon_multipliers` merges into the
  defaults; unknown keys raise. `to_dict` / `from_dict` are JSON-safe for A8.
- `Simulation(forces, rng, params=)`. Overrides never touch the global config or other regiments.
- `CombatParams.efficiency` / `unit_coef` is the single implementation of the effectiveness formula
  (`get_combat_efficiency` and `Regiment.coef` delegate to it).
- Matchup constants (A7) will join as a third section.

**Speed**: 7.5k → 42k casualty events/s; a 4,000 v 4,000 day went from 293 ms to 52 ms. Every change is exact:
- Per-event rows appended to a list, one DataFrame per run; `record_history=False` skips rows for rollouts.
- Coefficients come from the params object; before, each casualty rebuilt and re-parsed a stats string and
  re-read the config.
- The morale → stat lookup is arithmetic instead of a numpy scan, and is recomputed only when the stat changes.
- The debug log line is only formatted when debug logging is on.
- Competing clocks are sampled directly: one Exp(r₀ + r₁) draw for *when*, plus one uniform for *who*
  (P = rᵢ / (r₀ + r₁)), the same distribution as two separate clocks. Who is hit no longer depends on `log`.

Next speed lever: run battles across CPU cores in the A10 batch runner. The remaining cost is spread thinly
across Python overhead.

### A4 + A5. Round engine with orders (targeting graph) ✓
A5 is merged in: the round engine can't run without per-regiment orders.

`Battle` holds N regiments per side, the RNG, params, game time, round number and each unit's morale (which
carries across rounds). The admin/player enters every unit (what it is, its stats) and, each round, one **order**
per regiment:
```python
orders = {"reg_001": {"target": "reg_104", "mode": "ranged"},
          "reg_002": {"target": "reg_104", "mode": "melee"},
          "reg_104": {"target": "reg_001", "mode": "ranged"},
          "reg_105": {"mode": "idle"}}           # units left out of orders are idle
report = battle.resolve_round(duration=90, orders=orders)
```
- **The orders form a targeting graph.** Each unit points at most one target (one outgoing arrow) and can be
  attacked by any number of units (incoming arrows): `target[a] = b`, with "who is attacking b" derived.
- **Ranged fire is one-way along the arrow.** B only fires back if B's own order targets A. Several attackers on
  one target stack their kill rates. A unit's losses come only from arrows pointing at it.
- **Melee is mutual and forcing** (for now): a melee order creates a two-way contact, and the defender fights back
  in melee. A unit in any contact fights only in melee; its ranged order waits. Once movement exists, contact only
  forms if the charging unit actually reaches its target.
- **Melee with several contacts: exposure is the whole front, fighting strength is divided.** Each attacker hits
  the defender's full front, while a unit's own fighters are split across its contacts in proportion to their
  fronts. A surrounded unit takes more damage and deals the same total, spread thinner. One-on-one it reduces to
  the old front × front rule.
  ```
  melee  a→v:  melee_kill_rate · coef_a(melee) · front_a · share_a(v) · front_v,   share_a(v) = front_v / Σ fronts of a's contacts
  ranged a→v:  ranged_kill_rate · coef_a(ranged) · size_a
  ```
- **A target breaks or is wiped out mid-round** → its attackers go idle for the rest of the round; the admin
  re-orders next round. Later, a player option per unit: pursue / idle / engage closest.
- **Broken units can be targeted** (pursued) but can't fight back or act. Range will matter once positions do.
- One event loop over all arrows: `dt ~ Exp(Σ rates)`, then pick the arrow by a uniform draw weighted by rate.
  Arrows are ordered by (target, attacker) in unit order, so a 1-v-1 battle draws exactly like `Simulation`.
- A unit is **engaged** (morale drains) if it has an active arrow in or out; it's **helpless** (morale cost ×
  (1 + ψ)) when hit with no active fire of its own.
- `battle.engagements(orders)` previews the arrows and their current rates without rolling any dice (for UIs and
  tests).
- Round length is admin-chosen, in minutes (typically 60–120).

**Built** (`battles/battle.py`):
- `Battle(units={'id': (side, Regiment)}, rng, params)` with `Order`, `Engagement`, `RoundReport`, `UnitReport`.
- `RoundReport` gives per-unit losses, inflicted, size, morale, broken and `broke_at`; `record_events=True` adds a
  per-casualty event log.
- Bit-identical to `Simulation` in a 1-v-1 ranged fight (tested over 5 seeds). `Simulation` stays as the legacy
  1-v-1 used by `main.py` (and the bit-identical test), and can be retired once nothing uses it.
- A break from the in-combat drain alone is detected at the next casualty or at the round's end. The exact moment
  between events isn't solved for.

**Speed**, all exact: the arrow structure is rebuilt only when a unit breaks or is wiped out, and rates are
recomputed per event from it; coefficients are memoised per (stats, mode); the shock-decay `exp` is computed once
per event (every unit shares `dt` and half-life); the morale lookup reads its config once. 20 v 20 went from
2.2k to ≥4.6k events/s (a 4-round 20 v 20 battle takes ~1.7 s); 1 v 1 about 28k/s. The remaining cost is O(units)
Python work per event (advancing and syncing every engaged unit's morale). Next levers: parallel batches (A10),
and lazy morale updates (bring a unit up to date only when it's touched). Lazy updates would change floating-point
rounding slightly, so they'd need a parity decision first.

### A6. Morale break / retreat ✓
- Morale reaches the break line (budget spent; see A2 `f_break`) → the regiment is broken and stops fighting.
- Units rout before annihilation, which is the historical reality.
- **No recovery within a battle.** A broken unit stays broken for all remaining rounds of that engagement.
- Later (Phase C): the user can force a broken unit back into the fight, at a penalty: lower effectiveness and
  higher casualty rate.
- Thresholds live in `morale.yaml` / `BattleParams`.
- Break detection is done (A2). What's left for the round engine: the broken unit leaves its engagements, and other
  units' targets update.
- **Rout losses (captured)**: when a unit breaks it takes a one-off loss of a tunable fraction of its remaining men
  as prisoners, increased if enemy cavalry is engaged with it. This is most of why losers historically lost more
  than winners (the probe shows even-fight winners bleeding almost as much as losers without it).
- **Wounded recovered after the battle**: once the engagement ends, a semi-random share of each unit's casualties
  returns as wounded who recover. Seeded like everything else (drawn from the battle's `Rng`), with the share
  tunable. Captured men do not return. Reports should split casualties into killed, wounded (returned) and captured.
- **Wounded can be captured too**: some wounded are taken by whoever holds the field at the end of the battle.
  Others are "walking wounded" who leave with their unit when it breaks.
- **Pursuit**: broken units can be targeted in later rounds (A4). Range will matter here once positions do.

**Built** (defaults in `config/aftermath.yaml`, tunable as `BattleParams.aftermath`):
- **At the break**: the unit loses `rout_capture_share` (10%) of its remaining men as prisoners, ×2 if enemy
  cavalry is attacking it at that moment. `UnitReport.captured` and `RoundReport.prisoners` report it; the
  running total is `Battle.prisoners`.
- **`battle.finish(field_held_by='auto')`**: `'auto'` means the side still standing when the other is entirely
  broken or wiped out, else nobody. It returns a `BattleResult` with per-unit `UnitOutcome`:
  - hits split into killed (22%) and wounded;
  - on the losing side, walking wounded (40%) leave with their unit, and 60% of the rest are captured by the
    field holder;
  - 40% of uncaptured wounded return, and are added back to strength.

  The battle is closed afterwards.
- Every share is `mean × (1 ± share_spread)` from one uniform draw of the battle's `Rng`, rounded half up.

**Probe** (one day, 5 × 90 min, 1000 v 1000, 200 seeds, no pursuit of broken units):

| Matchup | Loser total (k + w + captured) | Loser prisoners | Winner total |
|---|---|---|---|
| Even 5/5 | 35% | 15% | 26% |
| Rifled v smoothbore | 35% | 15% | 18% |
| Veteran 8/8 v green 2/3 | 25% | 13% | 12% |
| Dragoons v infantry | 39% | 19% | 26% |

Even fights now have a loser/winner gap, and it comes from prisoners. Losers sit at the top of the 25–35% band,
and prisoners are about 40% of loser casualties, which may be high. Tune in A10. Pursuing broken units for hours
(admin choice) pushes loser totals past 50%.

### A7. Unit-type matchup matrix ✓
Most remaining design work goes here. Stats (xp / morale / weapon / melee) are complete; types carry the variety.
- A `type × type × mode` multiplier matrix (infantry / cavalry / artillery, later subtypes) applied to the attacker's
  coef against a given target. Rock-paper-scissors style: e.g. cavalry strong vs artillery in melee, weak vs
  infantry at range.
- Config-driven, so it's tunable in A10.
- Open: should subtypes do more than change the matrix (e.g. cavalry charge bonus in the first round of melee)?
- **Watch melee effectiveness closely.** Two kinds of unit:
  - **Melee-only** (pikes, light cavalry): effectiveness is 0 until they close to melee, so at range they can only
    take fire (and pay the helplessness morale cost).
  - **Dual-mode** (line infantry, dragoons): fire at range, and also fight in melee at a penalty that should
    differ by type (dragoons dismount or charge; line infantry uses the bayonet).

  Today that's `stats[3]` (melee-only flag) plus one global `melee_penalty_factor`, and `melee_kill_rate` is a
  placeholder. The matchup matrix should carry per-type melee strength, and A10 should report melee outcomes
  separately.

**Decisions** (2026-09-30):
- **Ranged strength = the unit's arms. Melee strength = its subtype. Matchups = situational advantage.**
  - Ranged: weapon stat as today. The stats melee-only flag (`stats[3]`) still decides whether a unit can fire at
    all. It stays because players choose each unit's arms; types and subtypes are approximations.
  - Melee: a per-subtype **melee rating** replaces the firearm multiplier and the global melee penalty in the round
    engine. Fixes a bug where pikes (weapon −2 → 0.2×) fought hand-to-hand at 20% strength. The legacy 1-v-1
    `Simulation` keeps the old penalty.
  - Matchups: a **type table** (inf / cav / art × target type, per mode) plus **subtype overrides** where a subtype
    really differs. Lookup, most specific first: attacker subtype + target subtype → attacker subtype + target type
    → attacker subtype + any target → attacker type + target subtype → type table.
- **Artillery fires per manned gun**: `coef × effective_guns × artillery_kill_rate_per_gun × matchup`. Losing crew
  below 7 per gun silences guns. Range bands (canister v round shot) come with positions.
- Plain `Regiment` (no type) counts as infantry with the default melee rating.

First-draft numbers (to tune; artillery's melee weakness lives in its rating, so its melee row is neutral):

| Attacker → target | Infantry | Cavalry | Artillery |
|---|---|---|---|
| Infantry, ranged | 1.0 | 1.2 | 0.8 |
| Infantry, melee | 1.0 | 0.7 (pikes 2.0) | 1.2 |
| Cavalry, ranged | 0.6 (dragoons 0.9) | 0.6 (dragoons 0.9) | 0.5 (dragoons 0.75) |
| Cavalry, melee | 1.5 | 1.0 | 2.0 |
| Artillery, ranged | 1.0 | 1.2 | 0.6 |
| Artillery, melee | 1.0 | 1.0 | 1.0 |

Melee ratings (same scale as weapon multipliers; line infantry 0.7 matches the old smoothbore × 0.7 penalty):
line 0.7, light 0.6, marine 0.8, pikes 1.2, irregulars 0.5; light cav 1.0, heavy cav 1.4, dragoons 0.9;
battery 0.25, horse battery 0.3, siege battery 0.2; default 0.7.

Still open: a cavalry charge bonus (extra shock at the start of a melee), and guns captured when a battery is
overrun.

**Built**:
- `config/matchups.yaml` → `BattleParams.matchups` (`MatchupParams`: type tables, validated subtype overrides,
  melee ratings; partial overrides deep-merge).
- `CombatParams.melee_efficiency` and `artillery_kill_rate_per_gun` (placeholder 0.12 ≈ 30 muskets per gun).
- The round engine applies matchups per arrow, uses melee ratings, and fires artillery per manned gun.

**First probe** (one 90-min round, 1000 men or a 6-gun / 120-man battery, 200 seeds):

| Round | Attacker lost | Defender lost | |
|---|---|---|---|
| Line v line firefight | 11% | 11% | ✓ |
| Rifles v muskets | 11% | 16% | ✓ |
| Battery v line firefight | 33%, breaks | 0.7% | ✗ artillery hopeless without range |
| Heavy cav charges line | 6% | 40%, breaks | ✗ too strong (4.3× stacked edge) |
| Heavy cav charges pikes | 33%, breaks 92% | 24% | ✓ |
| Light cav charges battery | 0.4% | 40%, breaks | ✓ |
| Heavy v light cav | 19% | 42%, breaks | ✓ |

**Decided and built** (2026-09-30, after that probe):
- **Standard battery = 8 guns × 9 crew (72)** (`config/artillery.yaml`, `ArtilleryBattery.standard`); players adjust
  from there. A gun needs 7 crew, and crew pool across guns: manned guns = min(guns, crew // 7).
- **Ammo is part of the battery's order**, fixed for the round; the engine never switches ammo by itself.
  `{'mode': 'ranged', 'target': ..., 'ammo': 'canister'}`. Per-gun rates: round shot 0.15, shell 0.25, canister
  0.45 (≈40 / 60 / 110 muskets); round shot if unspecified. Until positions exist, the admin judges whether the
  range suits the ammo.
- **Infantry fire on batteries cut to 0.1** (cavalry 0.1, dragoons 0.15): dispersed crews, beyond effective musket
  range. The way to silence guns is to charge them.
- **Cavalry charge factor** (cavalry charging infantry with its own melee order), recomputed per event:
  `(cav/inf numbers)^1 × (1 + 1.5 × (1 − steadiness))`, clamped to [0.25, 3], where steadiness blends the
  infantry's resolve, veterancy and recent shock. The static cavalry → infantry melee value is 0.5 and
  infantry → cavalry 1.0. Cohesive infantry repels a charge; outnumbered cavalry loses; shaken or green infantry
  is ridden down.

**Probe after** (one 90-min round, 200 seeds):

| Round | Attacker lost | Defender lost |
|---|---|---|
| Battery (round shot) v line firefight | 16% (breaks 3%) | 3% |
| Battery (canister) v line firefight | 15% | 10% |
| Line charges battery | 0.6% | 34%, breaks |
| 500 heavy cav charge 1000 line | 34%, breaks | 9% |
| 1000 heavy cav charge 1000 line | 13% | 40%, breaks |
| 1000 heavy cav charge 1000 veteran line | 34%, breaks 62% | 47%, breaks 38% |
| 500 heavy cav charge line after 60 min of rifle fire | 20% | 26%, breaks 90% |
| 500 light cav charge 1000 line | 34%, breaks | 6% |
| 500 heavy cav charge 1000 pikes | 32%, breaks | 2% |

- **Guns captured**: a battery **overrun** (crew reaches 0: all killed, wounded or captured) loses every remaining
  gun. A battery that **breaks** takes the usual rout prisoners, then escapes with only the guns its remaining crew
  can man (`min(guns, crew // 7)`); the rest are captured. Reported as `UnitReport.guns_lost`,
  `RoundReport.guns_captured` / `Battle.guns_captured` (per side) and `BattleResult.guns_captured`.

Deferred until range exists (decided 2026-09-30):
- Infantry fire on a battery is 0.1 whatever ammo the battery uses. A battery firing canister is within musket
  range, so it could arguably be exposed more.
- Whether ammo suits the range (canister is a close-range load).

Watch in tuning: heavy cavalry at even numbers still beats fresh average line infantry.

### A8. Battle state serialization ✓
The contract between Python, TypeScript and the game site: `battle.to_json()` / `Battle.from_json(text)`
(`battles/state.py`). **Resolving the next round of a reloaded battle gives exactly the result it would have had
without saving** (tested mid-battle, including `finish()`).

- `format: "imperial-generals-battle"`, `version: 1`. Loading any other format or version raises.
- `meta`: free-form battle details (name, date, location, notes), round-tripped untouched.
- `seed` (informational) and `rng_state` (the 4 generator words: what actually matters).
- `params`: the **full** parameter set, not just overrides, so a later config change can't alter a saved battle.
- `time`, `round`, `finished`, `prisoners` and `guns_captured` per side.
- `units` (in unit order, which breaks ties): id, **name** (defaults to the id), side, type/subtype, size and
  initial size, stats and initial stats, front size, guns, raw morale, combat mode, position, live morale
  (resolve, shock, lost, broken), losses, inflicted, captured, guns lost, and free-form **meta** (player, army
  ids, ...).
- `history`: every round's report, now including the **orders given**, engagements, per-unit results, prisoners,
  guns and (if recorded) events.

Units are built with names and meta via the dict form:
`Battle({'reg_001': {'side': 0, 'regiment': ..., 'name': '1st Minnesota', 'meta': {...}}}, meta={...})`.
Reference file: `src/engine/fixtures/battle_state_v2.json` (formerly `test_cases/`) (version 2 since A13: contacts, charges, charge params). A test
checks it round-trips unchanged, so format changes are
deliberate; it's also the starting fixture for the TypeScript parity tests (B2). Positions are stored but don't
affect combat until range/terrain effects return.

### A9. Setup file + step API + CLI ✓
*Removed with the Python engine on 2026-11-14; kept as a record of what was built.*
**Setup file** (`battles/setup.py`, `Battle.from_setup`): how a new battle is described by hand. The A8 state file
is for saving and resuming; it holds RNG words and live morale that nobody should write by hand.
- **YAML or JSON** (`load_setup_file`; JSON if the name ends in `.json`). YAML is easier to write by hand, and its
  dates stay as text so the state stays plain JSON.
- Keys: `meta` (free-form), `seed` (optional; picked at random and recorded if left out), `sides` (optional names,
  e.g. `[Union, Confederate]`; units can then use them as their side), `params` (overrides on the defaults), and
  `units`. Each unit has `id` and/or `name` (each defaults to the other), `side`, `type` (`inf` / `cav` / `art`, or
  left out for a generic unit), `subtype`, `size`, `stats` (as in the game), and optional `guns`, `front_size` and
  `meta`. Artillery without size and guns is a standard battery.
- **Validation reports every problem at once, each with where it is**, e.g.
  `Unit 3 (cs_cav): subtype 'cuirassiers' is not valid for cavalry. Must be one of: [...]`. Unknown keys are errors,
  so typos don't pass silently.
- **Scenario** = setup + `rounds` (each a `duration` and `orders`) + optional `finish: true`. It replays a whole
  battle from one file. Example: `scenarios/example_ridge.yaml`.

**Step API** (`imperial_generals/api.py`): plain functions on JSON-safe dicts, for callers that keep the battle as
data (CLI, game site, notebooks). The input state is never modified, and chained steps give exactly the results of
one `Battle`.
`new_battle(setup, seed=)`, `step(state, duration, orders, record_events=) → (state, report)`,
`preview(state, orders) → engagements`, `finish(state, field_held_by=) → (state, result)`,
`run_scenario(scenario, seed=) → (state, reports, result)`. For fast rollouts (tuning, RL), use `Battle` directly
and skip the (de)serialisation.

**CLI** (`python -m imperial_generals`): `new`, `preview`, `resolve`, `finish`, `show`, `run`. `resolve` and
`finish` update the state file in place unless `-o` is given. `--json` prints machine-readable output instead of
tables. Problems exit with code 2 and a readable message. Batch runs across seeds are A10.

**Reports**: `run` prints an **order of battle** (per side: units, men by type, guns, men-weighted average
experience and morale), each round's table, the final per-unit table (columns reconcile:
`Final = Started - Killed - Wounded - Prisoners + Returned`, wounded taken prisoner counted once, as prisoners),
and a **side summary**: casualties, wounded returned, share lost for good, hits taken and inflicted, exchange ratio
(enemy men hit per own man hit), prisoners and guns lost and taken, and units broken. `api.order_of_battle(state)`
and `api.side_summary(state)` return the same as dicts for the site.

**Scripted orders meet random breaks**: in a scenario run, an order for a unit that has broken or been wiped out,
or aimed at a wiped-out target, is skipped and listed in the round's `skipped_orders`, instead of failing the run
on some seeds. `finish` takes `true` / `auto`, `none`, `0` / `1` or a side name. The interactive `step` / `resolve`
stay strict.

**Also changed**:
- `Battle.finish()` stores its result as `battle.result`, and the state file gains a `result` key (null until
  finished). Files without the key still load.
- Orders with unknown keys (`{'aim': ...}`) now raise a clear error naming the unit.

### A10. Tuning harness ✓
*Removed with the Python engine on 2026-11-14; kept as a record of what was built.*
**Built** (`imperial_generals/tuning.py`):
- `run_batch(scenario, seeds, seed_start=, overrides=, workers=)` runs a scenario once per seed, spread over
  worker processes. Results are identical for any number of workers, since each seed is independent. Every run
  is finished: with the scenario's `finish` if it names one, else 'auto'. `batch.runs` has one row per seed
  (field holder, end time, and per side every side-summary figure plus the first break); `batch.unit_runs` has
  one row per seed per unit (hits, captured, inflicted, broken, broke at).
- `summarize(batch)`: field-holder shares; per side the spread (mean, p10 / p50 / p90) of losses and exchange
  ratio, units out, how often and when the first unit breaks, prisoners and guns taken; per unit the break rate,
  median break time, hit share and inflicted.
- `matchup_grid(spec, seeds=, workers=, overrides=)`: every unit in a grid file attacks every unit, one on one.
  Each has an `attack` order and a `defend` reply (ranged / melee / idle, or `{mode, ammo}`). Cells give attacker
  and defender win rates, **advantage** (attacker wins − defender wins), break rates, hit shares and exchange
  ratio. `plot_matchups` saves a heatmap (diverging red–gray–blue for advantage). Starter grid:
  `scenarios/matchups_basic.yaml`.
- `run_scenario` / `battle_from_setup` take `overrides=` on top of the scenario's own params, so a parameter
  search can score candidates: `summarize(run_batch(scenario, 500, overrides=candidate))`.
- CLI: `batch SCENARIO --seeds 500 [--params over.yaml] [--csv runs.csv] [--units-csv units.csv] [--json]` and
  `matchups GRID [--seeds] [--plot grid.png] [--metric ...] [--csv] [--json]`. Both use every CPU by default.

**Speed** (32 cores): 1,000 seeds of the 7-unit example in 13 s; the 8 × 8 starter grid (12,800 battles) in 21 s.

**First findings** (starter grid: 1000 infantry / 500 cavalry / standard battery, all 5/5, one 90-min round,
200 seeds; example: 1,000 seeds). These are the A13 tuning targets:
1. **Pikes win everything, even attacked by a firing line** (+100% against all infantry). A melee order is
   instant contact (no approach under fire until movement exists), and the pikes' melee reply turns any ranged
   attack into a melee they win (rating 1.2 v 0.7). Melee needs an approach cost or slower rates.
2. **Melee decides in minutes; firefights don't decide in 90 min.** Infantry v infantry never breaks within a
   round (consistent with A2's ~3–4 h firefights); every melee cell ends at ±100%.
3. **Dragoons never break anything** (0% in their row) and lose to all infantry at range.
4. **Cavalry charging infantry always loses at 500 v 1000** (by design: outnumbered cavalry loses). An
   equal-numbers grid is needed before judging the charge factor.
5. **Artillery**: a battery attacking infantry is roughly even (−2% to −24%) and hits ~3–5 men per man lost;
   battery v battery is even.
6. **Example scenario**: the Union never holds the field (A12 would change that); Battery B breaks in every
   seed (median 50 min) under counter-battery shell. 1st Minnesota breaks only 14% of the time with 31% hit,
   which may be the morale-gain pinning noted under A2.

### A13. Tuning pass ⏸ (in TypeScript)
*Parked (user, 2026-11-15): more engine changes are coming first, and the tuning will be done with outside help.*

*The work below used the Python harness (A10), since removed; the findings stand, and section names such as
`config/charge.yaml` now live under the same keys in `src/engine/defaults.json`. To start: a TS harness (batch runs
over seeds, matchup grids) and a tool to re-record the golden fixtures when results change on purpose.*

**Harness facets** (2026-10-01): `matchups` runs several grids. Each answers a different question:
- **ranged**: everyone fires. Melee-only units (stats flag `x/x/x/1`, not the subtype) inflict nothing.
- **melee**: everyone fights hand to hand. Both sides hold melee orders, so they meet head on.
- **charge**: the attacker charges while the defender stands and fires.
- **artillery**: batteries at long range, where only another battery can reply. Fire on anything else goes
  unreturned.
- **orders**: each unit's own `attack` / `defend` from the file.

The tables add the defender's hit share.

**Melee and charges (decided 2026-10-01, built)**:
- **Contact width**: melee casualties on v = `melee_kill_rate × coef × min(attacker's men facing v, v's front)
  × matchup`. Losses per hour no longer grow with unit size: before, 250 v 250 lost 8%/h and 2000 v 2000 lost 63%/h.
  A surrounded unit still takes more and deals the same total. `melee_kill_rate` 0.01564: line in contact hits
  2.5× its firing rate (~19%/h each in full contact).
- **A melee order on a unit not in contact is a charge** (`config/charge.yaml`, `BattleParams.charge`):
  - **Approach**: 5 min (infantry, artillery) or 2 min (cavalry). The target fires at 3× its normal rate,
    batteries with canister, split if several units charge it. The charger can't fire. A target that is itself
    charging, locked in melee, or melee-only can't fire.
  - **Contact test**: `x = ln(men ratio) + 3 × (steadiness difference) + shock bonus`, where steadiness blends
    resolve, veterancy and shock. The defender breaks with `σ((x − 1)/0.5)` and the charge falters with
    `σ((−x − 0.5)/0.5)`; otherwise it goes home. An even fresh charge gives ~12% / 27% / 61%. Losses on the
    approach lower the charger's steadiness.
  - **Outcomes**: a faltered charger stands down for the round and loses 15% of its morale budget. A defender
    broken by the charge routs (prisoners ×2 if cavalry charged). A battery broken by a charge is overrun and
    loses every gun.
  - **Shock bonuses** add up from type and subtype entries: cavalry v infantry +0.5 (heavy +0.3 more),
    cavalry v pikes −2, cavalry v artillery +1, infantry v artillery +0.5.
  - Units charging each other **meet head on** (contact, no test). **Charging a broken unit is pursuit**:
    contact at once.
- **Contact persists** across rounds while either unit keeps a melee order on the other. It ends when a unit
  breaks. Saved as `contacts` in the state file (version 2). `RoundReport.charges` records each charge with its
  outcome and odds, and the CLI prints them.
- The **cavalry charge factor is gone**; cavalry's edge over infantry is now shock in the contact test, matching
  the user's view that cavalry v infantry is a short shock action, not hours of fighting. **Pikes'** melee
  rating went 1.2 → 1.0.

**Grids after** (8 kinds, one 90-min round, 200 seeds):
- **Melee head on**: no longer all ±100%. Line v line loses ~22% each and nobody breaks. Pikes still win v
  musket infantry (+93%), which is plausible once in contact.
- **Charge into standing fire**:
  - Line charging line +6%; charging rifles −46% (closing fire, then a faltered charger left standing under
    fire).
  - Pikes charging line +50%, charging rifles −5%.
  - Cavalry charging formed infantry fails (−31% to −68%) and never breaks pikes; it takes an unsupported
    battery every time.
- **Artillery at long range**: 90 min of unreturned shell hits a 1000-man unit 6% and never breaks it.
- **Example**: the Confederate assault fails. The 8th and 10th Alabama break in 94–96% of seeds; the Union trades
  1.6:1.

**Since then** (2026-10-01):
- **A charge that falters falls back** beyond musket range for the rest of the round: only artillery can still
  reach it.
- **Grid round lengths can differ per grid**: `rounds: {default: [90], charge: [30]}`. A charge is a short
  action. The charge grid also reports how each charge ended (went home / faltered / broke the defender).
  - Infantry charging line: 48 / 46 / 6.
  - Charging rifles: 42 / 52 / 6.
  - Cavalry charging pikes: falters 95%.
  - Infantry charging stationary cavalry at 2:1 numbers: breaks it 36%.
  - Every infantry kind charges identically: the test sees only numbers, steadiness and the type bonus.
- **Artillery at long range** (6% of a unit hit in 90 min, unreturned) and **melee pace** (~19%/h): about
  right for now, tune later.

**Morale investigation** (2026-10-01; firefights of 1000-man line, 300 seeds):
- **Firefight pace on target**: an even 5/5 firefight costs 7.1% in the first hour (target 5–10%).
- **Break points on target** for a unit losing a firefight against twice its numbers:

  | Stats | Lost at break | Target |
  |---|---|---|
  | 1/1 | 13% | 10–20% |
  | 2/3 | 16% | 10–20% |
  | 5/5 | 26% | 25–35% |
  | 8/8 | 43% | 40–60% |
  | 10/10 | 55% | 40–60% |

  These sit below the designed `f_break` because shock and the in-combat drain spend morale too.
- **The morale gain isn't pinning units.** Raising `gain_weight` from 0 to 0.5 moves the even-fight break point
  from 25% to 28% (melee 26% → 29%) and delays the break by 15–30 min. The "units stuck just above breaking"
  seen earlier was scripted battles ending shortly before those units broke.
- **Break points have almost no variance**: p10 = p50 = p90. Every unit of given stats breaks at the same share
  lost. Historically it varies widely, with tails like the 1st Minnesota's ~82%.
- **Built: break-point variance.** At battle start each unit's break point is multiplied by
  `(u / (1 − u))^0.12`, with u drawn from the battle's seed in unit order. That is a logistic draw in log space:
  heavier tails than a normal, and it needs only fdlibm `log` / `exp`. It is saved per unit in the state file
  (`morale.break_scale`) and capped at 95%; `break_point_spread: 0` turns it off. Share of starting men hit
  when the unit broke (losing a firefight against twice its numbers, 400 seeds):

  | Stats | p10 | p50 | p90 | p99 |
  |---|---|---|---|---|
  | 1/1 | 10% | 13% | 17% | 23% |
  | 5/5 | 20% | 27% | 35% | 47% |
  | 8/8 | 33% | 44% | 58% | 71% |
  | 10/10 | 44% | 57% | 71% | 72% |

  "Lost at break" means men killed or wounded, as a share of starting strength, by the moment the unit breaks.
  Rout prisoners come on top: 10% of the men left, ×2 with cavalry. Open (user, 2026-10-01): is 40–60% too
  high for elites? `break_fraction_max` (0.75) sets it.

**Next in A13**:
- Elite break target (above).
- Dragoons skirmish from horseback (decided 2026-10-01): tune them with everything else.
- Equal-numbers grids, so cavalry isn't judged at half the infantry's size.
- Day totals over many seeds: loser 25–35%, winner 12–25%.

### A11. Player-made validation scenarios ✓
*Removed with the Python engine on 2026-11-14; kept as a record of what was built.*
Players describe battles and expectations in a **spreadsheet** (decided 2026-10-01: no accounts or installs, and
familiar to them). The admin grades the engine against their expectations with one command. Admin guide and a
message for players: `players/README.md`. Blank template: `players/battle_template.xlsx`.

**Built**:
- **`expect` block** in scenarios (`imperial_generals/validation.py`): `field_held_by`, `breaks` / `holds` (unit
  ids), `casualties` bands (`25-35%`, `<10%`, `>40%`) by side or for `winner` / `loser`, plus `author`, `source`,
  `confidence` and `notes`. Casualties here are killed + wounded + prisoners, as a share of starting strength.
  Scenarios can also carry players' `feedback`.
- **`check`** runs each scenario over many seeds (200 by default) and grades every expectation by the share of
  runs that agree: agrees ≥ 60%, sometimes ≥ 30%, otherwise disagrees (`config/validation.yaml`). It also says
  what the engine typically did, e.g. "typically 23% (8 in 10 runs: 17%-31%)".
  - A run's winner is the field holder; failing that, the side with the smaller share of its men in broken units.
  - Each report carries an **engine version**: a fingerprint of the tuning, so feedback can say which version it
    was about.
  - `check *.xlsx --report results.md` writes a Markdown report to share. For players it also explains how the
    battle usually went (2026-10-01, at the user's request):
    - **by side**: casualties (typical and 8-in-10 range), units broken, prisoners, guns, field held;
    - **unit by unit**: how often each broke and when, casualties, inflicted;
    - **each scripted charge**: how often it was made and how it ended;
    - **a typical run** (the usual field holder, casualties closest to the usual) replayed round by round;
    - a "Reading this report" note.

    Batches record every charge (`batch.charge_runs`).
- **Spreadsheet** (`imperial_generals/sheets.py`, words in `config/sheets.yaml`).
  - Tabs: Start here, Battle, Units, Orders, Feedback. Dropdowns for side, type, subtype, weapon (by name),
    action (fire / charge / hold) and ammo.
  - Experience and morale are separate 1-10 columns.
  - "Should it break?" (yes / no / blank) gives `breaks` / `holds`.
  - The Feedback tab rates casualties (far too light … far too heavy), break timing (far too early … far too
    late) and whether the right side was favoured, with comments.
  - `sheet-template` writes a blank workbook, or one filled from a scenario. `sheet-import` writes a scenario
    file. Problems point to the tab and row. `check` reads workbooks directly and tallies feedback.
  - Not carried: front widths, unit meta, tuning parameters.

**Day totals** (calibration scenarios in `scenarios/calibration/`, 300 seeds; target loser 25–35%, winner 12–25%):

| Scenario | Loser | Winner |
|---|---|---|
| Even firefight, 7.5 h | 47% | 34% |
| Assault | 51% | 16% ✓ |
| Example Ridge | 23% | 19% ✓ |

- **Why the first two run high**: their scripted orders keep firing on units that have already broken. That
  adds 14% (firefight) and 20% (assault) of the loser's strength. In the assault, 19% are prisoners, mostly
  wounded captured on the held field.
- **Decided (2026-10-23)**: falling back out of range waits for positions. Instead, a broken unit is scattering, so
  it is harder to hit:
  - **Broken-target multipliers** (`config/combat.yaml`): fire (muskets, rifles, guns) on a broken unit ×0.5
    (`broken_fire_multiplier`), melee pursuit ×0.75 (`broken_melee_multiplier`). Placeholders. Firing distance
    will get its own multiplier for every unit once positions exist.
  - **`on_break` in each order**, what a unit does when its target breaks or is wiped out mid-round:
    - fire: `keep` (default) firing on the broken unit; or switch to the `strongest` / `weakest` active enemy
      unit, measured as men × share of morale budget left (ties go to the first unit). No active enemy left: keep
      firing on the broken unit (a wiped-out one: stand down). Switches are listed in `RoundReport.retargets` and
      saved in the state history. `closest` / `farthest` wait for positions.
    - melee: `fall_back` (default), leaving it; or `pursue`, staying in contact for the rest of the round. A charge
      whose target breaks before contact just ends. A melee order on an already-broken unit is pursuit, as before.
  - Engine and API only; the player sheets don't carry `on_break` (they are due to be replaced by scenarios built
    on the site).
  - **Day totals after** (`check`, 300 seeds): even firefight loser 47% → 41%, winner 34% → 33%; assault loser
    51% → 47%, winner 16%. Still high: fire keeps going on broken units, at half rate. Left for the tuning pass.
- **Field holder**: decided by votes since A12 (below).

### A12. Field holder from battle performance ✓
`finish(field_held_by='auto')` used to give the field to a side only if every enemy unit had broken or been wiped
out (7% of seeds in the A9 example); otherwise nobody held it and no wounded were captured. Battles are usually
decided before one side is entirely gone. Built 2026-10-23 from the user's idea (2026-10-01):

- A whole army broken or wiped out still decides first (`field_decided_by: 'army_out'`).
- Otherwise three tests each vote for a side that is decisively ahead (`config/aftermath.yaml`, placeholders):
  - **Casualty exchange**: inflicted ≥ 1.5× the men hit it took (`field_exchange_ratio`).
  - **Routs**: the starting strength of its broken or wiped-out units, as a share of its starting total, is
    ≥ 25 points lower than the other side's (`field_rout_gap`).
  - **Strength still standing**: ≥ 1.5× the other's men in unbroken units (`field_standing_ratio`).
- A side holds the field with **≥ 2 votes and none against** (`field_votes_needed`); otherwise nobody does
  (`'votes'`). The admin can still name a holder (`'admin'`).
- `BattleResult` records `field_decided_by` and `field_votes`; both are saved in the state file. Results finished
  before A12 load as decided by the admin, with no votes. The CLI says how the field was decided.
- **The side summary reads the field as the result**, as it was read at the time: `outcome` won / lost / drawn
  and `held_field`. A draw is fine and common: both armies still stand, which pushes the players towards a
  continuation the next day (user, 2026-10-23). Later: finer outcomes such as a Pyrrhic victory.

**Field held** (300 seeds), before → after:

| Scenario | Before | After |
|---|---|---|
| Example Ridge | nobody 97% | Union 26%, Confederate 24%, nobody 51% |
| Even firefight | nobody 100% | North 37%, South 34%, nobody 30% |
| Assault | Attack 72%, nobody 28% | Attack 90%, nobody 10% |

Casualty totals don't change (captured wounded were already counted once, as casualties).

---

## Phase B — Playable web client

### B1. TypeScript port ✓
Port the Phase A engine (RNG, params, round engine, engagements, morale, matchups, serialization) to TypeScript,
built together with B2: each piece lands with its parity fixture. The stale v0.2 `typescript/` port is deleted.

**Set up (2026-10-23)**: one Vite project in `web/`, with the engine in `src/engine/` (no DOM) and later the
client in `src/ui/` (B3). Vitest for tests, `tsc --noEmit` for types. Pinned to releases at least two weeks old
(vite 8.3.4, vitest 5.0.3, typescript 7.0.2). `web/.npmrc` sets `legacy-peer-deps`, because npm 10 crashes on
vite 8's optional devtools peers. Since 2026-11-14 the project sits at the repository root (`src/engine/`,
`src/ui/`), and the `.npmrc` is gone: a clean `npm ci` (npm 10.9.4) resolves without it.

**Ported** (each matches its parity fixture exactly):
- fdlibm `log` / `exp` (shared V8 goldens, plus 200k random inputs against V8's own `Math.log` / `Math.exp`), `Rng`.
- Engine defaults: `src/engine/defaults.json`, generated from `config/*.yaml` with the fixtures.
- Params: every section, validation, `withOverrides` / `toDict` / `fromDict`. Python's `round()` is half-to-even:
  ported as `roundHalfEven` (half-up fails 251 fixture rows).
- Morale model, units (without Python's legacy 1-v-1 helpers and distances; positions round-trip as data).
- The round engine and the state file: all 22 fixture battles replay exactly, and saving mid-battle resumes
  identically.

Conventions: field names stay snake_case (they are the state file's format), methods are camelCase; errors mirror
Python's (`ValueError`, `RuntimeError`, built-in `TypeError`).

- Order of battle and side summary (`summary.ts`).
- Coverage: 100% statements, branches, functions and lines, enforced in CI (`npm run coverage`), as in Python.

**Not ported** (decided 2026-10-23): setup files. The client builds units directly in its UI. Still to come: the
tuning batch, needed for B4's Monte Carlo player mode.

### B2. Parity fixtures ✓
*Since 2026-11-14 the fixtures are frozen golden fixtures in `src/engine/fixtures/`, checked by the TS tests alone;
CI runs `npm run check`. Below is how they were built.*
Shared JSON in `src/engine/fixtures/`, asserted in both test suites. `imperial_generals.parity` builds them from the
Python engine (`python -m imperial_generals.parity` rewrites them), and a Python test fails if a committed fixture
is stale, so CI catches drift. `fdlibm.json` is the exception: V8 reference values, not generated.
Done: `rng`, `fdlibm`, `params`, `morale`, `units`, `battles` (whole battles: the example and calibration
scenarios over three seeds, plus synthetic battles for every charge outcome, `on_break`, wipe-outs, battery overrun,
drain-only breaks and each kind of finish).

**CI** (`.github/workflows/ci.yml`): pytest with 100% coverage required, and web typecheck + Vitest with 100%
coverage, on every push and PR. **CD**: `deploy.yml` publishes the site after CI passes on `main` (see B3).

### B3. GitHub Pages client ✓
A static client-side page. No backend. Build armies, drop units on a plain field, pick round length, set engagements,
resolve, and see casualties and morale per round. Import/export state JSON.

Decided (2026-10-23):
- Units are built in the UI, not from setup files.
- Testers **download the battle state file** for analysis and tuning. Every casualty event is recorded only when
  the user turns it on (a toggle, default off), since events make files much bigger.
- In Python, `python -m imperial_generals scenario-from-state battle.json` turns a downloaded battle into a
  scenario that replays it exactly (`run`), and that `batch` / `check` can rerun over other seeds or parameters.
  State files written by JavaScript (whole-number floats without `.0`) load and resume exactly; tested on every
  fixture battle.
- Stack: Preact + `@preact/signals` (signals work like ObservableJS cells), hand-drawn SVG charts, no other runtime
  dependency. UI code is under the same 100% coverage (jsdom tests).
- **Fog of war**: done 2026-11-13 (player files since B5; across the page and on the terrain, see the unit vignette).

**Built (2026-10-23)**, `cd web && npm run dev`:
- **Armies**: two side tables (type, subtype, men, experience, morale, weapon by name, melee-only, guns), side
  names, seed; starts with the Example Ridge armies. Start battle reports problems per unit. Then the order of battle.
- **Orders**: one row per unit that can act (fire / charge / hold, target, ammo, what to do if the target breaks),
  round length, the record-every-casualty toggle (off by default), and a preview of the engagements with casualties
  per hour. Orders carry into the next round unless they can no longer be carried out.
- **Rounds**: per unit lost, taken prisoner, inflicted, men left, morale and status, charges with their odds, target
  switches; strength charts (men in the ranks and morale, one chart per side, crosshair readout).
- **Result**: finish with the field decided by the engine or named; who held it and why, the side summary,
  casualties by unit.
- **Files**: download the battle (state file), open a saved one (from the client or Python). Checked end to end: a
  battle fought in the browser replays in Python to the identical state.
- **Map** (user, 2026-10-23: "a different visual representation of the battle"): a plain 2,000 × 1,200 yd field,
  each unit a block roughly to scale (two ranks, about 2/3 yd per infantry file, 1.1 yd per cavalry file, 15 yd per
  gun), side colors, men shown; broken units faded and dashed, wiped-out units crossed out; orders as arrows (fire
  dashed, charge solid). Drag or arrow keys place units before the battle and move them between rounds. Positions
  are saved as positions on open ground (elevation 0, no cover), which Python loads; **the engine ignores them**:
  no range, cover or elevation.
- **Deploy** (2026-10-23): `.github/workflows/deploy.yml` publishes the client to
  https://syrchanan.github.io/civil_war_sim/ when CI passes on main (building the commit CI tested), or by hand from
  the Actions tab. Pages uses GitHub Actions as its source; only `main` may deploy (the `github-pages` environment).
- Player mode: B4; fog of war: B5.
- **Richer map** ✓ (2026-10-24):
  - **Facing**: `facing` on positions, compass degrees clockwise from the top of the map (towards y = 0), in
    [0, 360); null when not given (older files, Python setups), drawn as facing the other side (side 0 up, side 1
    down). Blocks turn to it, front edge marked; Q / E turn 15° (45° with Shift), or drag the handle in front of
    the block. Saved in state files and players' orders files (a move without one keeps the old facing).
  - **Per-round positions**: each round report has `positions` (placed units' positions as the round began), in
    both engines; absent in older files. The map's "Show on the map" picker replays any round as it began: places,
    men, broken units and that round's orders. Moves are off while replaying.
  - **Click-to-target**: in battle, click a unit (or select it and press Enter), then an enemy; a menu offers what
    the unit can do (fire if its ranged coefficient is above 0, charge if its melee one is) and Cancel. Confirming
    sets the order (a new target keeps the action's ammo and on-break choice). Players aim enemy units too, which
    sets what they expect of them.
  - Still display only: the engine ignores positions and facings.
- Map, later: range, cover, elevation and flanks from facing (Phase C).

### B4. Player vs admin mode ✓
Decided with the user (2026-10-23): players plan, admins resolve. Long term the whole loop could be automated;
for now players submit their plans as downloads and the admin runs the rounds.
- **Which view**: the page opens in the player view; `?mode=admin` opens the admin view. No visible switch (a
  static site can't stop anyone switching; this is about where people land).
- **Player view**: pick the side you command; give its orders; set what you expect each enemy unit to do (default:
  return fire on whoever fires at or charges it, if it can fire; else hold). Expectations drive the preview, the
  map arrows and the estimate, never the orders file. No fighting or finishing. Between rounds a player moves only
  their own units.
- **Estimate** (both views): the next round fought 200 times from the current state with fixed seeds (the same
  battle and orders give the same estimate; plans are compared on the same dice). Per unit: typical losses and men
  left (the middle run) with an 8-in-10 range, and the chance to end the round broken; per charge, how often each
  outcome happened. About 0.2 s for the calibration battles. Outcomes can be two-humped (a charge goes home or
  falters), so the ranges matter more than the typical value.
- **Orders file** (`imperial-generals-orders`, version 1): one side's orders and unit places for a battle's next
  round (seed and round checked). The admin view loads several at once; Python's `resolve` / `preview` take several
  `--orders` files (`api.merge_plans`), plans or plain mappings. `src/engine/fixtures/plan_example.json`, written by the
  client, is loaded by Python in a test.
- Fog of war: done in B5 (player files).

### B5. One side per player, admin rounds, army files ✓
Decided with the user (2026-10-24): players get the battle as their side sees it and act only for that side; the
admin reconciles both sides' orders, can override them, and applies modifiers.
- **Player files** (`imperial-generals-player`, version 1: `{side, tag, state}`): the admin downloads one per side
  ("Player file: <side>", while the battle is being fought). `state` is a battle state file where the player's own
  units are exact and enemy units keep only what could be seen: name, type and subtype, positions (now and per
  round), broken or wiped out, guns, and men roughly (nearest 10 under 100, at least 10; else nearest 50). Enemy
  stats become 5/5/0/0; their morale, losses, inflicted, meta, engagement rates, target switches and modifiers are
  removed; charge odds and casualty events are removed for everyone; the dice state is replaced. Hiding is in the
  file itself, so reading the JSON reveals nothing more. Only for unfinished battles.
- **Version 2: fog of war on the terrain** (user, 2026-11-13; `engine/sight.ts`, client only, as Python makes no
  player files). Seeing is the engine's line of sight (as for fire) from any of the side's units not wiped out, at
  any distance, checked as each round began (the saved positions) and now. An enemy unit never seen isn't in the
  file at all, nor in any record naming it (history, charges, engagements, flights, target switches, contacts). One
  seen before but not now stands where it was last seen, with its men and broken as seen then, marked
  `meta.last_seen`; its history place and orders are kept only for rounds it was seen at the start of, and its round
  reports show it as last seen. Without terrain everything is seen, as before. Version 1 files still open.
- **Player view from a player file**: locked to the file's side (no side picker, no battle download); enemy men
  shown as "about N" on the map and in the order of battle (no enemy averages); rounds and charts show only the
  player's units. **Guesses** (user, 2026-10-24): a table of the player's guesses for each enemy unit's men and
  stats, defaulting to the rough men and 5/5/0/0, used by the preview and the estimate (enemy rows marked as
  guesses); guesses never leave the page. Admins can't open player files (they need the full battle).
- **Battle tag**: the rounds fought and the dice state (`api.battle_tag` / `battleTag`, the same in both
  languages). Orders files carry the tag of the battle they were made from; a file made from an older copy is
  refused (files without a tag are accepted). It changes with every round fought.
- **Admin round view**: per side, the orders file loaded (or "no orders file yet"; loading a side again replaces
  it) and the units that would hold for want of orders; a From column (file name, "admin" once the admin changes
  it, or —). The admin can edit any order before fighting (overrides).
- **Admin modifiers** (user, 2026-10-24: effectiveness %, one round): per unit, fire / melee / morale from -100% to
  +100% and a note. Fire and melee scale the casualties the unit inflicts (closing fire counts as fire); morale
  scales what it spends from its morale budget (+10%: spends 10% less; +100%: spends nothing). Both engines
  (`resolve_round(..., modifiers=)`, `engagements(orders, modifiers)`), recorded per round in the history
  (`modifiers`), replayed by scenarios (round key `modifiers`), CLI `resolve/preview --modifiers m.yaml`; the
  `charges` parity battles use them. Players see the modifiers on their own units in past rounds.
- **Army files** (CSV, one side; user: players aren't tech-savvy): columns name, type, subtype, men, experience,
  morale, weapon, melee_only, guns, in any order; words (Infantry, rifled musket, yes/no); blank cells take the
  usual values (generic unit, usual subtype, 5/5, smoothbore, not melee only, 8 guns). Problems named by line;
  nothing loads while there are any. "Download / Load army (CSV)" per side in the army builder.
- Later (user, 2026-10-24): **prospective battles** for players, to try scenarios of how they might fare; until
  then players can still build armies and fight practice battles in the player view as before.
- The orders table offers only what a unit can do (as the map's target menu does); an order it already has stays
  listed.
- **Phones** (user, 2026-10-24: mostly desktop, but should work on a phone): below 640px, tables you edit (army
  builder, orders, modifiers, guesses) become one card per row with each field labelled; tables you read
  (estimate, rounds, preview, order of battle) scroll sideways with the unit column held in place; the map
  scrolls sideways at a readable size; 16px inputs and larger tap targets.
- Later (user, 2026-10-24): import / export army files to and from **Google Sheets**, for players on phones.

---

## Positions pass

**Decisions (user, 2026-11-13)**:
- Units move **between rounds** (players and the admin place them, as now). Within a round only broken units move,
  fleeing (P3).
- Fire falls off **smoothly** with distance (no zones).
- **Port the terrain map**. To keep both engines identical without porting the noise and geometry libraries bit
  for bit, the client generates the map once and saves it in the state file as a grid (height and terrain type per
  cell); both engines only read it (height at a point, line of sight). The same seed need not give the same map in
  Python, but every saved battle replays exactly in both.
- **Flanks** from facing are in this pass.
- Weather and cover stay held.

### P1. Range ✓
Built 2026-11-13 (`config/range.yaml`, `RangeParams`, `Battle.distance` / `Battle.reach`).
- Each small-arms weapon code and each artillery ammo has a `close` and a `max` range in yards. Reach = 1 up to
  close, `(1 − t)^falloff_exponent` past it (t from 0 at close to 1 at max), 0 beyond max. Ranged fire is
  multiplied by it. First guesses: smoothbore 80 / 250, rifled musket 150 / 500, round shot 500 / 1600, canister
  100 / 400.
- Distance is centre to centre on the flat. Units without a position (or facing an unplaced unit) fight as
  before, so older battles and Python scenarios without positions are unchanged.
- Closing fire on a charge is close by definition and isn't reduced.
- A charge's approach takes `max(approach_minutes, distance / speed)`; two units charging each other close the gap
  together (`distance / (speed + speed)`). Charge speeds (yards per minute): infantry 120, cavalry 350,
  artillery 100.
- Setup files take `position: {x, y, facing}` per unit; scenario rounds take `positions` (units moved between
  rounds), and `scenario_from_state` writes them, so downloaded battles still replay exactly.
- The client's orders table shows each firing unit's distance and effect ("612 yd, out of range"). The default
  layout opens 600 yards apart, in artillery but not musket range, as a real battle opened.
- Open for tuning: whether the default layout should open closer; long charges against short rounds (the contact
  test happens at the round's end even if the charger is still on its way).

### P2. Facing and flanks ✓
Built 2026-11-13 (`config/flanks.yaml`, `FlankParams`, `Battle.zone` / `Battle.in_arc`).
- **Zones**: where an attacker stands relative to the way a unit faces: front within `front_arc / 2` (60°) of its
  facing, rear within `rear_arc / 2` (45°) of directly behind, flank in between.
- A unit with a facing **fires only within its front arc**, closing fire on a charge included. Charges and melee
  can come from any side (units wheel to meet them).
- From the **flank / rear**: casualties taken × 1.5 / × 2 (fire, closing fire, melee), each loss costs × 1.5 / × 2
  morale, and a charge adds +1 / +2 to the contact test's pressure.
- Units without a facing or a position are unaffected.
- **Parity**: zones come from dot products with the facing (no `atan2`), and the facing's cos / sin come from
  `utils/trig.py` / `trig.ts`, built only from + − × ÷ (exact angle reduction, Taylor polynomials), so both
  engines agree bit for bit. Also: Python 3.12's `sum()` compensates float rounding, so float totals that must
  match the port are added in a plain loop.
- The client's orders table says "outside its front arc", or "on its flank" / "from its rear".

**Map layers** (user, 2026-11-13): every map option is one entry in `src/ui/mapLayers.ts` (key, label, group,
default), shown in a grouped "Map layers" panel and remembered per viewer in the browser. Now: NATO symbols, names
and men, front arcs of all units, order arrows, grid, scale bar. The selected unit (clicked or tabbed to) always
shows its front arc: a wedge out to its maximum range, darker within close range. Units carry simplified APP-6 symbols
(infantry ✕, cavalry diagonal, artillery dot; echelon III regiment, I battery), drawn upright over the to-scale
block. Terrain (P4) and line of sight (P5) will add layers here.

### P3. Flight ✓
Built 2026-11-13 (`config/flight.yaml`, `FlightParams`).
- A unit that breaks **flees directly away from the nearest standing enemy** at its type's speed (infantry 80,
  cavalry 250, artillery 40 yd/min), halving every `half_life` (15) minutes, so it never gets further than
  speed × half_life / ln 2. It keeps going round after round, until no standing enemy is within `safe_distance`
  (1000 yd) or it reaches the field's edge (2000 × 1200 yd, as the map). On the enemy's spot it falls back
  towards its own side. A rallied unit stands.
- Positions move every `step_minutes` (1) and at the round's end, using the exact distance covered (fdlibm `exp`),
  and the arrows are replanned, so **fire fades** as the unit gets away.
- **Pursuit**: a unit in contact moves with its quarry while its charge speed is at least the quarry's current
  speed; slower pursuers lose contact. A pursuit charge by a slower unit never makes contact (outcome 'escaped').
- Saved: `broke_time` per unit, `flights` per round (unit, yards, pursuers escaped). Rounds list them (client and
  CLI). Units without a position or a known break time don't flee, so older battles are unchanged.
- Simplifications: a fleeing unit keeps its facing (turning it needs `atan2`, not bit-identical across languages);
  a pursuit charge on a slow enough broken unit still makes contact at once, whatever the distance.

### P4. Terrain map ✓
Built 2026-11-13 (`battles/terrain.py`, `engine/terrain.ts`, `ui/terrainGen.ts`, `config/terrain.yaml`).
- **The grid**, saved in the state file as `terrain`: square cells (20 yd: 100 × 60 on the 2000 × 1200 field),
  `heights` in yards above the field's lowest ground (at cell centres), `ground` one letter per cell (o open,
  f forest, r rough), and free-form `meta` (preset, seed). None is an open field, as before. Setup files and
  scenarios carry it.
- **Reading** (both engines, exact parity by fixture): `height_at(x, y)` interpolates between cell centres (level
  beyond the outermost), `ground_at(x, y)` is the containing cell; off the grid, the nearest edge.
- **Generating** (client only, once per battle): the map pipeline's elevation presets from `config/map.yaml`
  (flat, hills, forest, badlands, mountains) — fractal Brownian motion, normalised, raised to the preset's exponent,
  `base + (shaped − 0.5) × range` feet, with the field converted to map units (6.67 yd each) and heights to yards —
  over seeded gradient noise (not the Python `opensimplex` library: the client is the only generator, so it needn't
  match). Woods come from a second noise field at each preset's share (10–40%); open ground steeper than 0.12 yd per
  yd is rough. The Voronoi cells and rivers of the old pipeline aren't used: water needs its own rules (later).
- **Client**: a "Ground" choice before the battle (open field or a preset, generated from the battle's seed); two map
  layers, Relief (eight height bands) and Woods and rough ground; a unit's label says its height and ground.
- The engine doesn't use the terrain yet: P5 brings elevation and line of sight; cover stays held.

### P5. Elevation and line of sight ✓
Built 2026-11-13 (`config/sight.yaml`, `SightParams`, `Battle.line_of_sight` / `Battle.elevation_bonus`).
- **Line of sight**: a straight line from `eye_height` above the firer's ground (2 yd on foot, 3 mounted) to the
  same above the target's, checked every `sample_step` (10) yards; ground, or woods `forest_height` (12) yards
  tall, rising above it blocks fire. The first and last `edge_clear` (30) yards aren't checked, so a unit at a
  wood's edge sees out and can be seen; deeper in, the trees hide it. Blocks fire, artillery included; closing fire
  on a charge and melee don't need it.
- **Elevation**: fire and closing fire × (1 + clamp(rise / `elevation_scale` (100 yd), ±`elevation_max` (15%))).
- Without terrain (an open field) neither applies. Sampling uses only + − × ÷ and floor, so both engines agree.
- Client: the orders table says "no line of sight" and the height advantage; order arrows for fire that can't
  tell (out of range, outside the front arc, no line of sight) are drawn faded.
- Not yet: charging uphill being harder (melee isn't affected by height); cover (held).
- Later (user, 2026-11-13): **mortars and other high-angle artillery ignore line of sight** (they lob shells over
  ridges and woods). Needs a way to tell them apart: a battery subtype or weapon code, keyed off stats or types, not
  a named unit (see the generic-rules rule), plus their own ranges and ammo.

## Phase E — The map

Started 2026-11-15. First planned as engine work alone; the user moved the map ahead of it (2026-11-15) because
what the ground can be decides what cover, the approach and sight have to handle: fences and walls are cover with a
direction, streams change charges, lakes can't be stood in, buildings both cover and block sight. Designing the
engine first would mean designing it twice.

**Rules for the phase:**
- **Only what the engine will use.** Each kind of ground or feature is added because Phase F gives it an effect
  (written next to it below), or it is flavour and says so.
- **No old battles to keep** (user, 2026-11-15: no game rounds have been played yet). Formats can change or be
  redesigned at will; no terrain versioning or migration. The only old files are the golden fixtures with terrain,
  which are re-recorded (the tool comes in E1).
- **Seeded.** Generation stays seeded from the battle's seed, so the same battle has the same ground every time
  until an admin edits it (E7).

**Order.** E1 settles the vocabulary and the format once, so E2–E5 each fill in a generator without changing the
format again. E2's landforms come before water, which runs over them. E6 runs alongside, a layer per feature as it lands. E7, the editor, comes last, once every kind
exists; a bare editor earlier could help test the generators (decide at E1).

### E1. What the ground is ✓
**Decided (user, 2026-11-15):**
- **Every kind is in**: woods, rough ground, streams, rivers, lakes, fences, stone walls, buildings, roads and
  railways. Their effects in Phase F:
  - woods: hide, cover; rough ground: cover, disorders charges;
  - stream: crossable, slows and disorders; river: only at a ford or bridge; lake: impassable;
  - fences and stone walls: cover from the side they face, slow a charge;
  - buildings (farms, a village): cover, block sight, maybe held by a unit;
  - roads: flavour (movement is parked), maybe a faster approach along one;
  - railways: embankments and cuts are cover and an obstacle (the unfinished railroad at Second Manassas, the
    railroad cut at Gettysburg); level stretches are flavour.
- **Rough ground is rocky ground**, from its own noise field, separate from slope. **Steepness** comes from the
  heights wherever it's needed (F3), not stored as a ground type. The generator's slope rule (`rough_slope`) goes.
- **Lines are free-form**: fences, walls, streams, rivers, roads and railways are polylines in yards, not cells or
  cell edges, so they don't look blocky. Each carries its kind and whatever its kind needs (a river's width, a
  railway's profile, crossings).
- **Admins can edit the map** (E7): start from the generator, adjust it, or draw one from scratch.

**Decided (user, 2026-11-15, second round):**
- **Areas stay on a grid**: woods, rough ground and lakes are cells, with the lines drawn over them.
- **Buildings** stand alone (a farmhouse) or in clusters (a village, town or city).
- **Crossings** come three ways: wherever water is shallow (a ford: crossable, at a movement penalty), wherever a road
  crosses a stream or river (a bridge or a ford), and by hand: the admin marks any point as a crossing (a pontoon
  bridge one side has built). So streams and rivers carry a depth along their length, shallow or deep.
- **Railway profile** (level, embankment, cut) derived from the heights and editable.
- **Old readers go**: state files before the current version, player files v1–v2, setups without a field, and any
  other "older files" branch, with their tests and the v2 reference fixture.
- **The editor** (E7) comes first only if it helps automated testing; it doesn't (see E7), so it stays last.

- **Grid sizing** (2026-11-15): **two grids**. Heights stay coarse, about a hundred cells across as now (they are
  smooth and interpolated anyway). Ground is a **fixed 20 yd cell on any field** (a 10 000 × 6 000 yd field is
  150 000 cells), stored as runs of one letter and drawn as merged shapes, not a rectangle per cell. Today the one
  grid's cell grows with the field (100 yd on a 10 000 yd field: too coarse for a wood's edge, a pond or a village).
- **Settlements** (2026-11-15): farms and villages as building footprints (a rectangle with a facing) in a named
  settlement; towns and cities as a **built-up** ground kind on the grid, with a few landmark buildings (a church,
  a seminary) rather than hundreds of footprints.

**The format (draft, 2026-11-15; to review before building):**
```
terrain: {
  heights:  { cell, columns, rows, values: number[] }   // coarse; yards above the lowest ground, at cell centres
  ground:   { cell: 20, columns, rows, runs: "o812f14o96…" } // row by row, a letter and its run length:
                                                        // o open, f forest, r rough, l lake, b built-up
  lines: [{ id, kind, points: [[x, y], …], name?,       // yards; kind: stream | river | fence | wall | road | railway | cliff
            depth?: ("shallow" | "deep")[],             // streams, rivers: one per segment; shallow is a ford (≤ 2 ft)
            width?: number,                             // rivers, yards
            profile?: ("level" | "embankment" | "cut")[], // railways: one per segment, derived from heights
            unfinished?: boolean }]                     // railways: a bed with no rails
  crossings: [{ line, at: [x, y], kind: "ford" | "bridge" | "pontoon", by: "generator" | "admin" }]
  buildings: [{ id, at: [x, y], width, depth, facing, kind, settlement?, name? }] // kind: house, barn, church, …
  settlements: [{ id, name, kind: "farm" | "village" | "town" | "city", at: [x, y] }]
  meta: { preset, seed, edited }                        // edited: changed by hand in the editor (E7)
}
```
- **Per segment** (depth, profile): a line is split into segments between its points, and each carries one value;
  the editor splits a segment to change part of it.
- **Shallow water** (user, 2026-11-15: a foot or two at most) is crossable all along it; `crossings` are the points where deep water can be crossed (a road's
  bridge or ford, a pontoon), and give the engine one place to look.
- **Reading functions** (`terrain.ts`), named now even if F uses them first: `heightAt` and `groundAt` (as now),
  `slopeAt` (from the heights), `linesCrossing(a, b)` (each line a segment crosses: where, its kind, the
  segment's depth or profile, a crossing there), `linesNear(p, r)`, `buildingAt(p)`. Exact arithmetic only (+ − × ÷,
  floor), so a battle replays the same everywhere.
- **What the engine reads today is unchanged**: sight still checks heights and forest; nothing yet reads rough
  ground, water, lines or buildings. So re-recording the golden fixtures in the new format should change no result,
  a check the tool gives for free.

**Built here:** the format, its reading functions (`terrain.ts`) and tests, the old readers removed, and the **tool to
re-record the golden fixtures** (moved from F0: the new format changes the fixtures with terrain). The generators
come in E2–E5.

**Built (2026-11-15):**
- **Old readers removed**: only the current state, player and setup file versions open (no version 2 states,
  version 1–2 player files, setups without a field or review, or states missing later fields). Orders files
  written by hand may still leave out the battle tag and a move's facing.
- **The fixture recorder**: `npm run fixtures:record` (vitest in mode `record`; skipped in every other run)
  re-records each golden battle's `final` by replaying it; the parity test and the recorder share one replay
  (`fixtures/replay.ts`). Run it only when a result changes on purpose, and say why in the commit.
- **The format** (`terrain.ts`, state **version 4**): as drafted above, with `cliff` among the line kinds,
  building kinds house, barn, church, mill, other, and the crossing finder named `crossingNear(line, p, r)`.
  Every part is validated on load. Readers: `heightAt`, `groundAt`, `slopeAt` (bilinear, level beyond the outermost
  heights-cell centres), `linesCrossing` (a path through a line's corner crosses it once; a segment lying along
  the path doesn't count), `linesNear`, `crossingNear`, `buildingAt` (the footprint turned to its facing). Runs are
  saved canonically (`encodeRuns` / `decodeRuns`). `engine/testing.ts` builds one-grid terrain for tests.
- **The proof**: the fixtures were converted to the new format and re-recorded; **no result changed** in any of the
  37 golden battles.
- **The generator** (`terrainGen.ts`): heights about `heights_across` (100) cells across; ground a fixed 20 yd cell
  on any field; woods at the preset's `forest_share`, then rough (rocky) ground from its own noise at the preset's
  `rough_share` of the field (first guesses, untuned: flat 3%, hills 8%, forest 5%, badlands 25%, mountains 15%;
  `rough_scale` 120 yd). `rough_slope` is gone. Maps carry `meta.edited: false`. Generating takes about 35 ms on the
  default field, 0.2 s on the large one, and 1.6 s on the largest custom field (20 000 × 20 000 yd): worth speeding
  up if fields that big are used.
- **The map**: each kind of ground (woods, rough, lake, built-up) is one SVG path of row runs, so a large field's
  ground stays a handful of elements; lakes and built-up ground have colours (no generator makes them yet). The
  vignette shows open ground for both until there are water and town scenes; the unit card names them.

### E2. Landforms ✓
Added 2026-11-15 (user: does elevation generation need a look in this phase? It does). Brainstormed and decided
with the user the same day.

**Decided (user, 2026-11-15):**
- **Placed landforms over gentle noise.** Each landform is a parametric shape: a ridge is a raised band along a
  line, a hill a rounded bump, a valley a lowered band; also spurs, saddles, plateaus and swells / swales (low folds
  that hide a brigade: dead ground, which line of sight already uses). A preset places a few; low noise adds texture.
  The editor (E7) places, moves and resizes the same shapes.
- **Heights that drain.** After placing, small hollows are filled so every cell drains to a field edge; large
  hollows stay as basins for lakes (E3), and water follows the valleys.
- **Landforms in the format**: `landforms: [{id, kind, name?, shape…}]`. Landforms of significance get names,
  generated in a period style ("Hall's Ridge", "Round Top", "Culp's Hill"), labelled on the map (E6).
- **The engine reads only the saved heights grid**, so a battle stays exact. The landforms list beside it is for
  labels and editing: moving one in the editor rebuilds the heights from the landforms and the seed.
- **A free brush in the editor** (E7) too, saved as a correction layer on the heights so a rebuild keeps it. The
  layer's place in the format is added with the editor.
- **Realistic heights, revisited now**: Cemetery Ridge stood about 13 yd above the ground before it, Little Round Top
  about 50 yd above Plum Run, Marye's Heights about 17 yd above the plain. (Corrected while planning: the fire bonus
  for height, rise ÷ `elevation_scale` 100 yd capped at `elevation_max` 15%, *is* reached, at 15 yd of rise, so a
  13 yd ridge gave nearly the whole bonus. Earlier notes said it was never reached; that was wrong.)
- **The height bonus is for artillery only** (user, 2026-11-15, planning E2): firing downhill gave musketry no clear
  edge (troops tended to fire high); the heights told through sight, artillery, and making the attacker charge
  uphill (F3). Results change on purpose; fixtures re-recorded.
- **No smoother interpolation.** Charging uphill (F3) compares heights along the path, which bilinear heights give
  smoothly; only the point slope jumps at cell edges, and `slopeAt` stays for the hover tooltip.
- **Presets: dials and named types.** Dials for relief (flat, rolling, hilly, broken) and cover (open, mixed,
  wooded), water later (E3); named types as starting points that set the dials ("a ridge line", "two ridges and a
  valley", "river bluffs", "rolling farmland", "the wilderness"), which the admin can then adjust.
- **Ridges lean across the field**, between the two deployment zones, as in the classic battle.
- **Who holds the heights is the admin's choice**, by **placing the deployment zones** in setup (round 0) rather
  than a "high ground to side A / B" switch. Zones are bands along each side's edge today (depth only, D4 / D8);
  they become rectangles the admin places and sizes anywhere (the plan already saves `{x, y, w, h}`).
- **Woods and rocks follow the landforms**: woods weighted to slopes and hilltops, valleys left open as farmland;
  rough ground weighted to knobs and steep ground (Devil's Den), still from their own noise.

**Also:**
- **Cliffs and bluffs as lines.** The heights grid smooths a bluff into a slope (on the large field a cell is 80 yd),
  so the sharp edge is a `cliff` line (E1's format), generated along bluffs and escarpments. **Its high side is on
  its left as drawn**, so sight and charges can tell top from bottom. A convention the generator and the editor
  keep, not validated: on the smoothed heights grid both sides of a cliff can read nearly level.
- **Tests**: seeded; every cell drains to an edge or a basin; a ridge's crest stands above its flanks and runs
  across the field; named landforms; woods and rocks follow the weights.

**Decide while planning:** the shapes' parameters and which landforms each named type makes; how names are drawn
(a list of surnames and forms); how the dials map to landform counts and heights; the new `elevation_scale` /
`elevation_max`.

**Built (2026-11-15):**
- **Height bonus for artillery only**: `sight.elevation_types` (default `["art"]`; keyed by unit type). Only the three
  `sight` golden cases changed (infantry and cavalry fire across its slope); `npm run fixtures:record` now also
  re-records `summaries.json` from the finals, and the other 34 came out identical.
- **Landforms in the format** (`terrain.ts`): `{id, kind, axis, rise, spread: [left, right], top?, name?}`; ridges,
  valleys and spurs along an axis; hills, plateaus, saddles, swells and swales around a point (equal spread);
  validated; fixtures gain `landforms: []` (no result changed). `heightOn` / `slopeOn` read any heights grid.
- **The generator** (`landforms.ts`, `terrainGen.ts`):
  - **Shapes**: `1 − smootherstep` across each side's spread, level over `top`; a spur runs out at its tip; ends
    are rounded (distance past the axis's end). Polynomials only, so a seed gives the same ground everywhere.
  - **Baking**: gentle noise (the relief's amplitude, `noise_scale` 400 yd) plus the highest raised landform at each
    point (overlapping hills don't pile up), less every lowering one.
  - **Draining**: priority flood from the field's edge; hollows smaller than `basin_min_cells` (12) or shallower
    than `basin_min_depth` (1.5 yd) are filled to their spill level, bigger ones kept as basins for lakes (E3).
  - **Types** (`terrain.types`): a ridge line (a ridge across the middle 35–65%, a knob on it, a swale before it);
    two ridges and a valley; river bluffs (a ridge with one face 15–30 yd steep, towards the low ground); rolling
    farmland (3–6 swells and swales); the wilderness (2–5 low swells, wooded); custom (the relief's counts, more on
    a bigger field, plateaus now and then). Ridges tilt up to about ±8.5° (gentle enough to stay clear of the
    default zones) with a gentle bend.
  - **Dials**: relief flat / rolling / hilly / broken (ridges rise 2–4, 5–10, 10–20, 15–30 yd; hills up to 1.5×;
    broken adds rough ground); cover open / mixed / wooded (woods 5 / 15 / 40%, rough 2 / 5 / 5%). First guesses.
  - **Names**: landforms rising at least `name_min_rise` (6 yd) that are ridges, hills, plateaus or valleys, each
    from a surname not yet used on the field and a form ("{s} Ridge", "{s}'s Hill", "{s} Knob", "{s} Heights",
    "{s} Hollow"). Not drawn on the map yet (E6).
  - **Cliffs**: along a ridge's or spur's face steeper than `cliff_slope` (0.4 rise per yard of spread), halfway
    down it, high side on the left.
  - **Woods and rocks follow the landforms**: each cell's noise gains `follow` weights for its height and slope;
    woods favour heights and slopes (measured: more than 1.5× as common on the top 40% as in the bottom 30%), rocks
    steep ground and knobs. Shares stay exact.
  - About 15–45 ms on the default field, 0.17 s on the large one.
- **Setup**: Ground is a type (or Open field), then Ground relief and Ground cover; the setup file saves the spec;
  opening a battle reads it back from the terrain's `meta`. The old presets are gone.
- **Zones placed by the admin** (setup only): rectangles moved by their label or resized by any edge on the map
  (arrow keys too, Shift for 50 yd), or set as x, y, width and depth; **Bands** resets them. They must lie on the
  field, at least 50 yd each way, and not overlap. The setup file saves `zones` (not `zone_depth`).
- **Not done here**: drawing names, contours and hill shading (E6); the editor (E7).

### E3. Water ✓
- **Lakes**: contiguous low ground (the old plan); impassable, so no unit is deployed in one (`deploymentProblems`).
- **Streams and rivers**: lines running downhill to a lake or off the field (the old plan's "rivers ending in
  them"), with a depth along their length. Shallow stretches are fords (crossable, at a movement penalty); deep
  water only at a crossing: a ford, a bridge where a road crosses (E5), or one the admin marks (E7).
- In F: crossing slows and disorders a charge (F3); water doesn't block sight or fire.
- **Decide:** how often each preset has water; how much of a stream or river is shallow.

**Decided and built (2026-11-15):**
- **A third dial, water**: dry, streams or river (user). Each type has its default: river bluffs a river, the rest
  streams. A river map has streams too.
- **Lakes** fill the basins E2 keeps (`basin_min_cells`, `basin_min_depth`), level to their spill height (user: a
  level surface): the heights are the fully filled ones, and a 20 yd ground cell is lake where the basin's depth,
  interpolated, exceeds `lake_min_depth` (0.3 yd), so the shore follows the basin, not the coarse heights cells. Dry
  maps fill every hollow.
- **The river** (`riverCourse`, `water.ts`) runs edge to edge along a valley of its own (2–4 yd deep, baked in so the
  ground falls to it): at the foot of a bluff's steep face (60–150 yd past its spread), in the valley between two
  ridges, or else across the middle where the ridges leave most room. Smoothed and cut into ~100 yd stretches, 20–50
  yd wide, **deep with 1–3 fords** (user: rivers rarely shallow).
- **Streams** (`streams`): the drainage by priority flood from the field's edge (each cell drains to the one that
  reached it, so flats and lakes need no special case); a stream wherever at least `stream_min_area` (120 000 yd²)
  drains, traced from its source to the edge (carried on to it), a lake, the river or a stream already traced (the
  longest first, so main stems are whole). Smoothed (Chaikin), cut into ~40 yd stretches, **mostly shallow** with
  deep stretches in runs, about 20% (user). Shorter than 300 yd dropped; at most 6, the biggest catchments first.
  On the default field: 1–5 streams, 260–1300 yd long.
- **Names**: the river ("{s} River", "{s} Creek") and streams at least 600 yd long ("{s} Run", "{s} Branch",
  "{s} Creek"), from the same surname pool as the landforms, so no two share a family's name.
- **Woods and rough ground** keep their shares of the whole field, drawn from the land the lakes leave.
- **Deployment** (user): `Terrain.waterAt` (a lake cell, or within half a river's width of a deep stretch; fords
  and streams are fine); round 1 stays closed while a unit stands in either, and the deploy panel lists them ("In a
  lake or river", "N in the water" per brigade). A river's width is now required in the format.
- **The map**: a Water layer (lakes; each river at its width, fords lighter; streams thin, shallow stretches dashed);
  cliffs drawn dotted with the relief. Lakes left the woods layer ("Woods, rough ground and towns").
- `crossings` stays empty: bridges come with roads (E5), pontoons with the editor (E7). Combat is unchanged
  (fixtures re-recorded, no change). Generation: 20–50 ms on the default field, 0.17 s on the large one.

### E4. Fences, walls and buildings ✓
- **Fences and walls** in field patterns and around farms; a wall is a stouter fence. In F: cover from the side
  facing the attacker (F2), and they slow and disorder a charge (F3). The old plan's first guesses: a fence at the
  target −15%, a fence crossed by the line of fire −10%.
- **Buildings** (user, 2026-11-15): alone (a farmhouse) or clustered (a village, town or city), with their fences
  and the roads between them (E5). In F: cover, block sight, maybe held by a unit.
- **Decide:** what places fences and farms; how many settlements and how big, per preset.

**Decided and built (2026-11-15):**
- **Fences from field patterns and around farmsteads** (user). **A fourth dial, settlement**: none, farms, village
  or town (user), with type defaults: a ridge line and rolling farmland a village; river bluffs a town; the rest
  farms; the wilderness with fewer farms (`farm_factor` 0.4). **Moderate fences** (user). **Units cannot occupy
  buildings for now** (user): nothing refuses a unit near one; cover and sight come in F.
- **Farmsteads** (`settlements.ts`): sites on a 40 yd lattice, scored for gentle (`site_max_slope` 0.08), dry ground
  clear of the river and cliffs, with at least a third of the ground about it open (a clearing), better the more
  open and within 250 yd of water; 3–5 per square km (6–10 on the default field, about 130 on the large one), 300 yd
  apart, kept clear of a village or town. Each: a house, a barn and 0–3 outbuildings facing the farm's way, a yard
  60–100 yd across fenced (walled on rocky or broken ground, half the time) and its woods cleared. Named "{s} Farm",
  or "Farm N" once the surnames run out (the pool is now 141).
- **Fields**: each farm's land (nearer it than any other, within 225 yd) cut into 150–300 yd fields in its own frame;
  each edge of a mostly open field fenced at `field_fenced` (0.8), never across water, cliffs or a town; edges along
  one line joined. Walls where the line runs over rocky ground, else now and then (more on broken relief).
  Default field: 23–43 fence lines (8–12 km), walls 10–25%.
- **A village**: 20–40 buildings along two crossing streets (300 yd, at a random bearing, roughly square), the
  nearest the crossroads first, facing the street; a church first; a mill by a stream within 300 yd. In the middle
  of the field. Named "{s}town", "{s}ville" or "{s}burg".
- **A town**: built-up ground from 3–5 overlapping circles (500–800 yd across, never in the river), streets through
  its middle, and 2–4 landmarks: a church, a seminary on the highest ground at its edge, a mill by the water or a
  court house, another church. On river bluffs it stands within 300 yd of the river on the bluff's side, below it (as
  at Fredericksburg). A town field over 20 km² also gets a village 1500 yd or more away.
- **Streets** are kept on the settlement (`streets`, a new optional field): where E5's roads will meet it.
- **The map**: a Buildings and fences layer; footprints turned to their facing, landmarks darker; rail fences thin
  and dashed, walls heavier.
- Generation: 25–70 ms on the default field, 0.28 s on the large one. Combat unchanged (fixtures re-recorded, no
  change).

### E5. Roads and railways ✓
- **Roads**: edge to edge and between farms and the village, crossing rivers at bridges and fords, around lakes
  (the old plan). Flavour and landmarks; maybe a faster approach along one (F3).
- **Railways** (user, 2026-11-15): straighter than roads, at a gentle grade, so they run in cuts through rises and
  on embankments across hollows (the profile from E1). In F: cuts and embankments are cover and an obstacle.
- **Decide:** how many of each per preset; whether a railway can be unfinished (a bed with no rails, Second
  Manassas), which changes nothing in F but its name.

**Decided and built (2026-12-13):**
- **A fifth dial, roads** (user: maps with no roads at all, as in dense forest or unused land, decided when the
  ground is generated and editable like the rest): none, lanes (farm lanes only), roads (through roads and lanes),
  or railway (roads and a railway). Type defaults: the wilderness lanes; river bluffs and rolling farmland a railway;
  the rest roads. With none there are no road lines at all (a village keeps its `streets`, undrawn). A setup file
  from before the dial opens with none, so its ground is exactly as it was; so does a state file's `meta`.
- **Dice and names of their own** (`roads.ts`): roads take their own random stream after everything else, so the
  other features are the same whatever the dial; and their own surname pool (a large field's ~130 farms use up the
  shared one; a road may share a surname with a farm on it, as real ones did). Named "{s} Road", "{s} Pike",
  "{s} Turnpike"; railways "{s} Railroad"; lanes and plain streets unnamed.
- **Routing**: least cost over a 40 yd grid (`road_cell`), 8 ways. A step costs its length × the ground (`o` 1,
  forest 1.6, rough 2.2, built-up 0.7) × (1 + 400 × grade²), so a 5% grade doubles it; closed to lakes (any lake in
  the cell or at its edge), cliffs and buildings; + 600 to cross deep water (a bridge), + 80 for shallow (a ford).
  **Lanes never bridge**: they ford or go round. Paths are simplified (12 yd, never cutting a lake or cliff
  corner), rounded off, and kept to a tenth of a yard.
- **Through roads**: 1–2 on the default field, × √(area ÷ default area) on larger ones (4–8 on the large field).
  With a village or town, the first ones run along its streets and on out to the edges the way each street runs;
  others cross the field through a point near its middle and join the roads already laid (each end into them).
  Streets no through road took are plain roads; a second village's streets join the rest by a named road.
- **Lanes**: from each farmhouse to the nearest road or lane already laid, or to the field's edge if that is
  cheaper; a farm already on a road needs none (`lane: true`, a new optional field: narrower and unmetalled).
- **The railway**: the best of 24 tries (`railway_tries`), each a gentle curve edge to edge through a point near the
  village or town (railroads ran to towns) or anywhere on the field, scored by earthwork (|bed − ground| summed),
  deep water crossed, and never through a lake, a cliff or a building. Its bed is the ground lightly smoothed and
  held to 1% (`railway_max_grade`) by a clamping pass each way (both orders averaged); each 50 yd segment a cut
  where the ground stands 2 yd or more above the bed, an embankment 2 yd below, else level. A quarter are
  unfinished (`railway_unfinished` 0.25): a graded bed with no rails, as at Second Manassas.
- **Crossings**: wherever a road or railway meets a stream or river, a bridge over deep water, a ford through
  shallow (a railway bridges both), `by: 'generator'`. **Fences** a road or railway crosses get an 8 yd gate each
  side (`fence_gap`), and are numbered again.
- **The map**: a Roads and railways layer (between water and buildings): roads pale between dark edges, lanes the
  same narrower (fences stay the dashed lines), the railway its rails over ties on hachured cuts and embankments,
  an unfinished one only its bed, a deck across the water at each bridge. The setup panel has the Roads dial.
- Generation: 25–70 ms on the default field, 0.3–0.5 s on the large one (roads add 30–150 ms). Combat unchanged
  (fixtures re-recorded, no change).

### E6. The map in the client (in part)
- A layer per feature on the map (water, fences and walls, buildings, roads, railways) as each lands, in style A;
  a legend.
- **Map hover tooltip** (from Phase C, user 2026-11-13): the ground, height, slope and features under the cursor.
  Cover and other effects are added to it in F5.
- **Presets** (flat, hills, forest, badlands, mountains): each one's share of water, fences, buildings, roads and
  railways.

**Built (2026-12-13), the light pass agreed before the Phase E PR and a test game:**
- **Layers**: one per feature, built with each stage (E3–E5). **Presets** became the named types and five dials (E2–E5).
- **A legend** (`spot.ts` `legendItems`, beside Map layers): an entry for each kind of feature this map has, in a
  layer that is shown, in a fixed order; each sample drawn with the map's own classes, so it can't drift from it.
- **The hover tooltip** (`describeSpot`): mouse only (a finger or a drag shows nothing), on a signal of its own so
  moving the mouse redraws only the tooltip. It says the place, height and slope; the ground and the named landform
  the spot is well up on or down in (its shape at half its rise or more); a building there; a bridge or ford within
  20 yd; each line within 15 yd (a river from its bank) as it is there (a stream's depth, a railway in a cut);
  and the farm (100 yd) or village (150), town (400) or city (800) it is in or by. Shown to players too: the ground
  is part of the battle.
- **Left for later**: landform, water and road names drawn on the map; contours and hill shading.

### E7. The map editor ○
- **A tab for admins** (user, 2026-11-15): start from the generator (pick a preset, re-roll the seed), adjust what
  it made, or start from a blank field. The map is part of setup and is saved in the state file like the rest.
- **Tools**: paint ground (woods, rough, lake); draw, move and delete lines and set their kind and details
  (a water line's depth, a railway's profile); mark crossings anywhere (pontoons); place buildings and
  settlements; undo.
- **Why last** (user, 2026-11-15: first only if it helps automated testing): it doesn't. The generators are tested
  in code (seeded, lakes contiguous, water runs downhill, lines inside the field), and F's tests build their maps
  in code too. What the editor helps is looking at a map by eye, and E6 already draws each feature as it lands.
- **Decide:** whether heights can be edited (raise / lower brush, or only re-rolled); whether the map can still
  change after deployment begins (probably not); whether players see the editor's map before deploying (they do
  today: the ground is part of the battle).

## Phase F — The ground in the engine

Planned 2026-11-15 (user: cover and charging uphill next, tuning parked until the engine settles, and planned as a
whole "so we won't be writing and re-writing the same sections"); follows Phase E, whose ground it gives effects.
Each stage lists the concerns it owns (raised in a brainstorm, 2026-11-15) and the decisions to make before
building it.

**Order.** F0 first: it changes the plumbing every later stage uses, so no later stage touches it again. F1 comes
before F2 and F3, which both read a unit's footprint. F2 and F3 are independent of each other. F4 is optional. F5
closes the phase; thanks to F0, each stage's effect already shows in the client as it lands, so F5 is presentation
and rollout, not plumbing.

**Each stage**: engine and tests (red/green), new numbers in `defaults.json` as untuned first guesses, the golden
fixtures re-recorded only when a result changes on purpose (with the reason in the commit), and its notes here.

### F0. Groundwork ○
Everything that would otherwise be reworked in every later stage.
- **Re-recording the golden fixtures**: the tool is built in E1 (the new terrain format needs it first); from here,
  run it whenever a result changes on purpose.
- **No old saves to keep** (user, 2026-11-15: no game rounds played yet). New param sections are simply part of
  the defaults; no "missing means off" rule is needed.
- **Named fire factors.** Today each arrow is a positional tuple (`Slot`: matchup, share, gun rate, reach, flank,
  height). Replace the per-effect fields with a named list of factors (range, flank, height, then cover,
  approach, …), and report that list per engagement. Then F2 and F3 each add a factor in one place, and the
  client (orders table, unit card, estimate) shows any factor generically: "−30% in woods" appears without new UI
  code. Weather (parked) would be one more factor.
- **Stacking.** Factors multiply with nothing bounding the product: height ±15%, flank, cover, side and unit
  modifiers, rally, broken. Decide once, here: a plain product, or a floor (and ceiling) on the terrain factors
  together.
- **Param conventions** for the tuning helpers who come later: every new number in `defaults.json`, keyed by unit
  type, ground or ammo (never a named unit: the generic-rules rule), marked untuned, with its intent written here
  ("woods ≈ −30% to musketry") so a tuner knows what each number is for.
- **The old position fields.** Positions still carry `cover: 0` and `terrain_type: 'open'` from the old design
  (`store.ts`). Remove them, or give them a meaning that doesn't compete with the map (for example, entrenchments;
  though with the E7 editor those are better drawn on the map as a line kind). Not both sources of truth.
- **Decide:** plain product or bounded; what the old position fields become.

### F1. Where a unit stands ○
- **A unit is a point; a regiment is 150–300 yd wide.** Cover and height read from the one 20 yd cell under the
  centre would give a line half in a wood all or nothing, and a 10 yd drag would flip it: players would learn to
  nudge by pixels. One helper reads the ground along the unit's front (it has a facing and a front width):
  the share of each ground, the features along it (a fence before it), and the height across it. Cover (F2), the
  approach (F3) and the height bonus all use it.
- **Sight and range use the new ground** (user, 2026-11-15, noted for this phase, not E): sight blocked by
  buildings and built-up ground, a unit in a railway cut or behind a bluff or embankment hidden from lower ground,
  walls and embankments that a line of fire must clear; range and fire that account for what a line crosses
  (`linesCrossing`). What blocks sight is decided here; what only reduces fire is cover (F2).
- **Line of sight from the front, too?** Sight runs centre to centre, ignoring the last `edge_clear` (30) yards at
  each end, so a unit sees out of a wood only near its edge. Moving sight to the front changes who sees whom: the
  fog of war and player files. Bigger than cover; decide whether it belongs here or stays centre to centre.
  Buildings blocking sight (E4) land here either way.
- **Decide:** centre or front; how many samples; whether sight moves too.

### F2. Cover from fire ○
- **Cover as a function of target and attacker**, not just the target's cell: woods protect from every side,
  fences and walls only from the side they face (E4), a railway cut or embankment from either side (E5).
- **By kind of fire.** Musketry surely. Artillery by ammo: round shot through trees, canister, and shell, which may
  be worse in woods (tree bursts). Closing fire on a charge: the defender's cover protects the defender; whether
  the charger's ground matters is F3's approach. Melee: no cover.
- **Woods already hide.** Deep in a wood a unit can't be seen, so it can't be shot; cover only ever applies near
  the edge. Historically right; the client should say "at the wood's edge", not imply the whole wood protects.
- **No extra morale bonus.** Morale is lost through casualties, so cover already slows breaking; a separate
  "steadier in cover" would count it twice. Only on purpose.
- **Not here, but don't preclude:** mortars and high-angle guns ignoring line of sight (P5, later) sit on the same
  "kind of fire" axis.
- First guesses from the old plan: woods −30%, rough −15%, a fence at the target −15%, a fence crossed by the line
  of fire −10%.
- **Decide:** values per kind of ground, feature, fire and ammo.

### F3. The approach ○
- **The ground between, not only the ends.** A charge crosses woods, rough ground, fences, water and slope. The
  sight sampler already walks that line; reuse it. The ground on the way can slow the approach
  (`approach_minutes` and `charge.speed` ignore it today) and disorder the charge in the contact test, cavalry
  most of all. A lake can't be crossed: a charge across one is refused (or goes around: decide).
- **The height advantage now lies here and with artillery** (E2): musketry gains nothing from height (only
  `sight.elevation_types`, artillery by default), so charging uphill is where the heights tell for infantry.
- **Uphill and downhill.** Where it acts: the contact test (`pressure` bonus), the approach time, and the closing
  fire, which already gets the defender's height bonus. A contact-test penalty on top of that is double counting
  unless meant. Measure: the rise end to end, or the steepest stretch on the way. Downhill: a bonus, symmetric
  or not.
- **Melee in woods.** No cover, but cavalry fighting in woods should fight worse.
- Rough ground stacking with slope is settled in E1.
- **Decide:** what the approach's ground changes (time, contact test, both); the uphill measure; downhill; lakes.

### F4. Flight and pursuit over the ground ○
- Since P3, fleeing and pursuit ignore the ground. Cavalry pursuing into woods, a rout slowed by rough ground or
  pinned against a river: the natural follow-on to F3, reusing its path sampling.
- **Decide (at F3):** in Phase F or parked.

### F5. Client and rollout ○
- **The factors shown.** From F0, each engagement's factors already appear in the orders table and unit card; here
  the wording and layout are polished, and charge odds show the approach's effect before the player orders.
- **Map hover tooltip** (built in E6): add cover and the other effects for the spot under the cursor.
- **The map editor** (E7): show what a feature will do as it is placed (cover, obstacle), if useful.
- **Admins told.** Admins fake cover today with modifiers; after F2 that counts it twice. A changelog entry and a
  word to the admins.
- README and changelog for the phase.

## Phase C — Later / parked

### Between-battle morale reconciliation ⏸
Parked (user, 2026-11-13): admins settle a unit's morale between battles for now, since battles won't necessarily
come one after another. Design when campaigns chain battles.

After an engagement ends, a unit's morale must be settled before its next battle. For example, recovery toward
baseline over rest days, and a "cooling-off period" so back-to-back battles are harder. Open: recovery rate, whether
winners and losers recover differently, and how this is stored in the game's unit records.

### Rally override for broken units ✓
Built 2026-11-13 (decided by the user: a player order plus a roll, once per battle). Python first, then the TS port
and the client.
- A **'rally' order** (no target) on a broken unit that isn't wiped out. One roll at the start of the round, one draw
  per rally in unit order; the unit does nothing else that round.
- **Odds** from its *starting* experience and morale and the share of men left:
  `(chance_min + (chance_max − chance_min)·w) × (men left / starting men)^men_exponent`, w blended as for break
  points. A 5/5 unit with 70% of its men: ~29%.
- **After rallying** it starts again with `resolve` (0.3) of its morale budget; for the rest of the battle what it
  inflicts × `effectiveness` (0.75) and what it takes × `exposure` (1.25). It can break and be routed again.
- `attempts` tries per battle (1), and it rallies at most once. All first guesses in `config/rally.yaml`, untuned.
- Saved per unit (`rally: {attempts, rallied}`) and per round (`rallies`: unit, rallied, chance). Scripted rallies
  that can't happen are skipped (`skipped_orders`). Player files keep only the player's own rallies.

### Admin effect modifier ✓
Per unit per round since B5. **Side modifiers** (2026-11-13): the same fire / melee / morale fractions and a note,
for every unit of a side, from setup or set between rounds (`api.set_side_modifiers`, CLI `side-modifiers`, the
admin's "Side modifiers for the whole battle" table). They last until changed, multiply with the round's unit
modifiers, and are saved in the state file and each round. Player files keep only the player's own side's.

### Finer outcomes ✓
Built 2026-11-13: the side summary's `verdict` (`api.verdicts`), from who held the field and each side's casualties
(killed + wounded + prisoners) against its starting strength. Nobody holding the field is a draw. Otherwise, in
order: **Pyrrhic victory** if the winner lost ≥ `pyrrhic_share` (25%) and at least `pyrrhic_ratio` (1×) the loser's
casualties; **decisive victory / defeat** if the loser's whole army is out, or it lost ≥ `decisive_share` (25%) and
≥ `decisive_ratio` (2×) the winner's; else victory / defeat. Thresholds in `config/aftermath.yaml`, first guesses.

### Commander rating ✓
For fun: after a battle, rate each side's commander as a historical general, the way Civilization turns a score
into a historical leader. Better performance means a better general. **Ancient world up to the American Civil
War; nobody later.**
- **Score** from the side summary: exchange ratio, share lost for good, holding the field, prisoners and guns
  taken, enemy units broken. It should be **adjusted for the odds**: holding even against a bigger or more
  veteran army (order-of-battle men, average experience and morale) scores higher than winning with the bigger
  battalions. Rating against the expected result (a Monte Carlo baseline from A10) does that.
- **Ladder** from disasters to masterpieces, e.g. Varro (Cannae), Crassus (Carrhae), Mack (Ulm), Burnside
  (Fredericksburg) at the bottom; solid commanders (Meade, Wellington, Marlborough, Scipio) in the middle;
  Hannibal, Alexander, Napoleon, Subutai, Khalid ibn al-Walid at the top. A config list, so it can be extended.
- Per battle first; a career rating (average over a player's battles) once the game site stores results.

**Built 2026-11-13** (`commanders.py` / `commanders.ts`, `config/commanders.yaml`; the user chose the order of battle
over a simulated baseline, and one general per band):
- **Power** of a unit = hit rate (casualties per minute at full strength, the engine's own formulas) × staying power
  (its designed break point), as the battle began. **Expected share** = P^k / (P^k + Q^k), k = 1.5.
- **Result share** = 0.5 × enemy casualties share (a captured gun counts as 20 men) + 0.3 × field (1 / 0.5 / 0)
  + 0.2 × enemy routs share. **Score** = result − expected, read on a ladder of 15 generals from Varro (−1) to
  Hannibal (0.52). The two sides' scores mirror each other.
- Shown in the CLI side summary and the client's result. Watch in tuning: when one side is overwhelmingly stronger
  (expected ≈ 1), even a crushing win scores slightly below expectations, so a wiped-out underdog can rate well.

### Unit vignette ✓
Built 2026-11-13 at the user's request, just for fun (`ui/Vignette.tsx`, `ui/sprites/`). Under the map, a little pixel-art
picture of the selected unit doing what it's ordered to, with a caption ("1st Minnesota: firing, in the woods").
- **Poses**: standing, firing (a rolling volley), charging, in melee (once in contact), broken and running. A battery
  has no charge or melee pose: its crew stand to the gun. Wiped-out units and hidden enemy units show nothing.
- **Figures**: infantry (three men), cavalry (two riders), artillery (a gun and two gunners); no subtypes yet.
- **Ground**: open, woods (trees behind, trunks and leaves in front) and rough (rocks), from the terrain under the unit.
- **Uniforms** (user, 2026-11-13: American Civil War): the first side Union (dark blue coat, sky-blue trousers,
  kepi), the second Confederate (cadet gray, butternut trousers). Fixed colours, not the theme's side colours.
- Drawn in code as letter grids (one letter per palette colour; 'S', 'U', 'K' the side's coat, trousers and cap),
  48 × 32 pixels, painted to one SVG path per colour. Frames are swapped by CSS alone; a still picture under reduced
  motion.
- **The unit info box** (`ui/UnitInfo.tsx`, user, 2026-11-13: only what matters) holds the vignette, the name, its
  kind and side ("Line infantry, Union"; guns for a battery), then men (of its starting strength), quality
  (experience, morale, weapon; "melee only" when so), status (steady with morale left before it breaks, rallied,
  broken, wiped out), the order in one line with target and range ("Fire on 8th Alabama, 60 yd, full effect"), and
  the ground and height when there is terrain. Replaying a round, that round's orders. After an order is given on
  the map, the unit that gave it stays selected.
- **Foes** (user, 2026-11-13): for a player in battle (and the hidden side of a player file), an enemy unit shows
  only what could be seen across the field: men roughly, steady or broken, and the order the player expects of it.
  No stats, morale left, guns or ammo. The admin sees everything.
- **Fog of war across the page** (user, 2026-11-13; `store.fogSide`: the enemy, for a player once the battle has
  begun, until it is over): enemy men roughly ("~800") on the map and in the order of battle (no averages, no guns), only the
  player's own units in the rounds tables, charts and estimate. On the terrain: units out of sight are left out
  (map, targets, the expected-orders table, the order of battle); from a player file, one lost from sight is drawn
  faded with a "?" where it was last seen ("~800, last seen round N"), with no arc, no picture and no expected
  order. Replays show only what was seen as that round began. Practising without a file, out of sight is simply
  hidden (players fight no rounds, so nothing is ever lost).
- **Orders vs guesses** (user, 2026-11-13): the map gives only the player's own orders. A click on an enemy unit
  selects it (to read its card) or picks it as the target; what the player expects of the enemy is set in its table.
- Later (user, 2026-11-13): pixel-art cutscenes between rounds and for the result; subtypes; rally and faltering.

### Weapon range + range/distance accuracy ✓
Covered by P1 (2026-11-13): each small-arms weapon code and artillery ammo has a `close` and `max` range, with fire
falling off between them (see P1). The older zone table (close / effective / beyond) is superseded.

### Terrain effects → Phase F
Elevation, line of sight (P5) and facing and flanks (P2) are built. Cover, fences and charging uphill moved to
[Phase F](#phase-f--the-ground-in-the-engine) (2026-11-15); the old plan's notes, kept for reference:
- **Cover**: a target in woods or rough ground takes less fire. First guesses from the old plan: forest −30%,
  rough −15%. The terrain grid (P4) already carries the ground per cell.
- **Fences**: need map stages 4–6; a fence at the target −15%, a fence crossed by the line of fire −10% (old plan).
- **Charging uphill** is harder: height affects fire but not charges or melee yet (noted in P5).

### Weather ⏸
Static, map-wide, randomised by season (first weights were in the former `config/weather.yaml`; see git history). Multiplies `max_range`: clear 1.0, overcast 0.9,
light rain 0.75, heavy rain 0.6, fog 0.4, storm 0.5, snow 0.65. River/lake cells amplify fog/rain (TBD).

### Map stages 4–6 → Phase E
Moved to [Phase E](#phase-e--the-map) (2026-11-15); the old plan, kept for reference:
The ground is generated in TypeScript (`src/ui/terrainGen.ts`: elevation presets, woods and rough ground on the P4
grid). The Python map pipeline (Voronoi cells, rivers) was removed on 2026-11-14 without its rivers being ported.
To add, on the terrain grid:
- **Rivers and lakes**: lakes as contiguous low-elevation clusters (impassable), rivers ending in them.
- **Roads**: edge-to-edge paths that cross and route around lakes.
- **Fences**: on edges between open and non-open ground; they feed cover.
Generation must stay seeded through `Rng`, so a battle's ground is the same every time.

### Movement ⏸
Superseded by admins placing units. Terrain speed modifiers were in the former `config/movement.yaml` (git history).

**Broken units' flight** (user, 2026-10-23), once positions exist: a broken unit moves away and can be reached by
units with the range to target it until it is out of range, and by melee pursuit fast enough to catch it. Its
flight slows down over time, round after round, so pursuit catches up later.

### Live multiplayer rooms ⏸
A player on each side and an admin in one live room, replacing the download / send / upload of player and orders
files (user, 2026-11-13). Checked as feasible, not planned yet. **Must stay free.**
- **Backend**: Firebase Realtime Database on the free Spark plan, which has no billing account, so it cannot charge.
  GitHub Pages keeps the hosting. Live listeners give real-time play, and the data persists, so async play is the
  same flow at a slower pace. Supabase was ruled out because free projects pause after about a week idle, which
  breaks slow async games.
- **The admin's browser stays the authority**: it runs the engine, as admin mode does now. The backend is only a
  mailbox: `rooms/{id}/to_side/{A|B}` (the redacted player state, the B5 format), `orders/{A|B}` (the orders-file
  format), `meta` (round, who has submitted) and `log`. No game logic on a server.
- **Identity: Google sign-in** (preferred by the user; free on Spark). The admin assigns each seat to a Google
  account, and the security rules check `auth.uid`: a player can read only their own side's state and write only
  their own orders, and only the admin reads orders. Fallback considered: claim-once secret links (random
  128-bit key, bound on first open to an anonymous-auth ID).
- **Flow**: the admin creates a room and assigns seats → players plan and **Submit orders** (they can unlock them
  until the round is resolved) → the admin sees who has submitted, reviews, applies modifiers and resolves →
  results and map replay go out to both sides → the next round opens. Downloading the state file stays as the
  backup.
- Open: "your turn" notifications for async play; resolving rounds without the admin online would need the
  engine on a server (Cloudflare Workers are free; Firebase Cloud Functions are not).

### Streamlit prototype (removed 2026-10-24)
Setup + Results pages, map layers, army builder, 1-v-1 sim plots. Removed once the web client did all of it and
more (user, 2026-10-24); it is in the git history (`streamlit/app.py`).
