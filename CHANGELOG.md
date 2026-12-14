# Changelog

All notable changes to this project are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).
Design decisions and status live in `docs/ROADMAP.md`.

## [Unreleased]

### Removed
- **Old file versions** (Phase E, E1): only the current battle state (version 4), player and setup files open. No
  game had been played, so there were no files to keep. Hand-written orders files may still leave out the tag and
  a move's facing.
- The Python engine, CLI and tuning tools (`python/`), its config (`config/*.yaml`), scenarios, the players'
  spreadsheet workflow and the Python-only test cases. The TypeScript engine is the only engine: its defaults are
  edited in `src/engine/defaults.json`, and the parity fixtures are kept as frozen golden fixtures in
  `src/engine/fixtures/`. Git history keeps everything; tools are to be rebuilt in TypeScript when needed.

### Changed
- **Roads and railways** (Phase E, E5): a fifth ground dial (none, farm lanes, roads, roads and a railway). Through
  roads follow the easiest ground from edge to edge, along a village's or town's streets; lanes join each farm to
  the nearest road; a railway holds a gentle grade, so it runs in cuts and on embankments, and is sometimes
  unfinished. Bridges and fords where they meet water; gates where they cross fences. A Roads and railways layer
  draws them. Setups from before the dial open with no roads, their ground as it was.
- **Farms, fences, villages and towns** (Phase E, E4): a fourth ground dial (none, farms, village, town). Farmsteads
  on open ground near water with fenced fields around them, stone walls on rocky or broken ground; a village along
  two crossing streets; a town of built-up ground with a church, a seminary and a mill or court house (on river
  bluffs, by the river below the bluff). A Buildings and fences layer draws them.
- **Water** (Phase E, E3): a third ground dial (dry, streams, river). Lakes fill the land's basins, level; a river
  crosses the field (at a bluff's foot, in a valley) with a few fords; streams follow the drainage, mostly shallow.
  The river and long streams are named. A Water layer draws them. Deployment won't open round 1 while a unit stands
  in a lake or a deep river.
- **The ground is a type and two dials** (Phase E, E2): a ridge line, two ridges and a valley, river bluffs, rolling
  farmland, the wilderness or custom, with relief (flat to broken) and cover (open to wooded). The old presets are
  gone. Heights are placed, named landforms (ridges, hills, valleys…) at realistic heights over gentle noise, and the
  ground drains; steep faces get cliffs; woods and rocks follow the landforms.
- **Deployment zones are placed by the admin** anywhere on the field in setup (drag a zone's label or edges, or type
  its place); Bands puts them back along each side's edge.
- **The height bonus applies to artillery only** (`sight.elevation_types`); musketry fired downhill gains nothing.
- **The terrain format** (Phase E, E1; state version 4): heights and ground on separate grids (heights about a
  hundred cells across, ground a fixed 20 yd cell saved as runs), new ground kinds (lake, built-up), and room for
  lines (streams, rivers, fences, walls, roads, railways, cliffs), crossings, buildings and settlements. No battle
  result changed.
- **Rough ground is rocky ground** from its own noise at each preset's share, no longer the steep ground; slope comes
  from the heights.
- **The client's new look and game flow** (Phase D, branch `ui-overhaul`): style A, a "period map table" (parchment
  and ink, IM Fell English SC over Source Serif 4, bundled), the field on the left at the window's height and one
  tabbed sidebar on the right whose tabs follow the battle's phase (setup, deployment, battle, nightfall).
- The project is TypeScript only and lives at the repository root (formerly `web/`). `npm run check` runs the
  typecheck and the tests with coverage, for CI and the pre-push hook alike; the Node version is in `.nvmrc`.

### Added
- **A map legend and a ground tooltip** (Phase E, E6): the legend lists each kind of feature the map has, with a
  sample; hovering the field with a mouse shows the spot's height and slope, its ground and landform, and the
  water, roads, buildings and settlement there.
- `npm run fixtures:record`: re-records the golden battles when a result changes on purpose.
- Range (positions pass P1): fire falls off with distance from each weapon's and ammo's close range to its maximum
  range (`range` in `src/engine/defaults.json`); a charge's approach takes as long as the distance needs. The
  orders table shows each firing unit's distance and effect.
- Facing and flanks (positions pass P2): a unit fires only within its front arc; fire, melee and charges from a
  unit's flank or rear hit harder and shake it more (`flanks` in the defaults). The orders table says so.
- Map layers: one grouped panel for what the map shows (NATO symbols, names and men, all front arcs, order arrows,
  grid, scale bar), remembered per viewer; the selected unit's front arc is drawn out to its range. Units are shown
  with NATO symbols.
- Flight (positions pass P3): broken units flee from the nearest enemy, slowing round after round, until safe or at
  the field's edge; fire fades as they get away, and slower pursuers lose them (`flight` in the defaults).
- Terrain (positions pass P4): a battle can be fought on generated ground (flat, hills, forest, badlands,
  mountains; `terrain` in the defaults), saved in the state file as a height and ground grid; drawn as
  relief and woods layers on the map.
- Elevation and line of sight (positions pass P5): on terrain, fire needs a clear line (ridges and woods block it;
  units at a wood's edge see out) and fire from higher ground tells more, up to ±15% (`sight` in the defaults). The
  orders table says so, and fire that can't tell is drawn faded on the map.

- The game flow (Phase D): file formats v3 (each unit's corps, division and brigade; the battle's plan: rounds
  planned, first round's time, phase and deployment zones); a setup file; army files reviewed by the admin
  (approved or sent back with a note); round 0, deployment, in each side's zone.
- Orders given in the unit card on the map; a round strip for the day; the round told as a dispatch (headline,
  summary, regiments, charges, what was seen of the enemy), every round's kept in the Dispatches tab.
- Large battles: the field's size per battle (Small, Medium, Large or custom, suggested from the armies); map zoom
  and pan; rosters by corps, division and brigade; Reconnaissance (all that is known of both armies, searchable);
  brigades and divisions outlined on the map, ordered as one and drawn up and placed as one while deploying;
  map labels that would overlap give way.
- The battle's end: the verdict, the butcher's bill, the general each commander fought like (with the odds and
  the ladder) and the regiments ranked; the former tables kept as the full ledger.
- Phones: the tabs along the bottom, the file actions behind Files, pinch to zoom the map. A deployment zone's
  edge is dragged on the map in setup.

### Fixed
- Replaying a round with a rally order on the map no longer fails.

## [0.1.0-alpha] - 2026-11-13

The first public site: everything up to it.

### Added
- Phase A, the Python engine:
  - Seeded RNG (xoshiro128\*\*) and fdlibm `log` / `exp`, bit-identical to JavaScript.
  - Morale budget model with break points from experience and morale; game time in minutes.
  - Round engine for any number of units per side: per-unit orders (ranged / melee / idle), melee contact,
    charges with closing fire and a contact test, rout prisoners, captured guns, and casualty settlement
    (killed, wounded, walking wounded, captured, returned).
  - Unit-type matchups (infantry, cavalry, artillery and subtypes), per-gun artillery with ammo choice.
  - Battle state file (JSON) with exact resume; setup and scenario files; step API (`imperial_generals.api`)
    and CLI (`python -m imperial_generals`).
  - Tuning harness: seed batches, matchup grids and plots, calibration scenarios.
  - Player validation scenarios: an `expect` block, `check` grading and reports, player spreadsheets.
- Broken units are harder to hit: fire ×0.5 and melee pursuit ×0.75 (placeholders).
- `on_break` in orders: fire keeps on a broken target or switches to the strongest / weakest enemy; melee
  falls back or pursues. Switches are reported as `retargets`.
- The field holder is decided by three votes (casualty exchange, routs, strength standing) when both armies
  still stand; the side summary reads it as won / lost / drawn, and the result records how it was decided.
- Phase B, the TypeScript port in `web/` (Vite + Vitest): RNG, fdlibm, params, morale, units, the round engine
  and the state file, matching the Python engine exactly on shared parity fixtures (`test_cases/parity/`,
  generated by `python -m imperial_generals.parity`).
- The browser client (`web/`, Preact): build armies, give orders with a live preview, fight rounds, strength charts,
  finish with the field votes, download and open battles; a map of the field (units as blocks, orders as arrows,
  drag to place or move units; display only).
- Order of battle and side summary in the TypeScript port.
- `scenario-from-state` (CLI and `api.scenario_from_state`): a saved battle, e.g. downloaded from the site, becomes
  a scenario that replays it exactly and can be rerun over other seeds or parameters.
- Player mode: the site opens in a player view (`?mode=admin` for admins); players command one side, estimate the
  next round over 200 runs (typical outcome and an 8-in-10 range), and download an orders file for the admin, who
  loads players' files (as does Python's `resolve --orders`).
- The richer map: units face a way (rotated blocks, front edge marked; Q / E or a handle to turn them; `facing` on
  positions, compass degrees, saved in state and orders files); every round records where units stood as it began
  (`positions` in the round history, both engines), so any round can be replayed on the map; click a unit, then an
  enemy, and confirm fire or charge (only what the unit can do) to give it that target.
- Player files: the admin downloads the battle as each side sees it (enemy men rough, enemy stats, morale and
  numbers removed from the file itself); a player opening one is locked to that side and plans with their own
  guesses about the enemy. Orders files carry a battle tag, and files made from an older copy are refused.
- Admin round view: which side's orders file is loaded, units without orders, where each order came from (file or
  admin override).
- Admin modifiers: per unit, one round, fire / melee / morale ±% with a note, in both engines, the round history,
  scenarios and the CLI (`--modifiers`).
- Army files: save and load one side's units as CSV from the army builder.
- Side modifiers: whole-battle fire / melee / morale ±% per side (commander, supply, events), set at setup or
  between rounds (CLI `side-modifiers`, the admin's side modifiers table), stacking with the unit modifiers.
- Rally: players can order a broken unit to rally; a roll from its experience, morale and men left decides, and a
  rallied unit fights on with a small morale budget, less effective and more exposed (`config/rally.yaml`).
- Verdicts: decisive / Pyrrhic / plain victory, defeat or draw for each side in the summary.
- Commander rating: each side's commander as a historical general, from the result against the odds the armies'
  strength gave (`config/commanders.yaml`), in the CLI and the client's result.
- Phone layout: editable tables become cards, read-only tables keep their unit column in view, the map scrolls
  sideways at a readable size.
- A pre-push git hook (`.githooks/pre-push`, enabled with `git config core.hooksPath .githooks`) runs the same
  checks as CI; CI itself now runs only on `main` and on pull requests into `main`.
- Deploys to GitHub Pages (https://syrchanan.github.io/civil_war_sim/) after CI passes on main.
- `CHANGELOG.md`, `python/requirements.txt`, CI (Python and TypeScript tests, both with 100% coverage, and a web
  typecheck).

### Removed
- The Streamlit prototype (`streamlit/`); the web client replaces it.
- The stale v0.2 TypeScript port (`typescript/`) and `run_tests.py`; the new port lives in `web/`.
