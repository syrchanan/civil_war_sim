/**
 * The client's state, as signals: like ObservableJS cells, anything that reads a signal (a component, or a
 * `computed`) updates when the signal changes.
 *
 * The engine's Battle mutates in place as rounds are fought, so `revision` is bumped after every change to it,
 * and everything derived from the battle reads it.
 */

import { computed, signal } from '@preact/signals';

import {
  ArtilleryBattery, Battle, BattleParams, battleTag, DEFAULT_FIELD, fieldOf, type FieldSize, type BattleUnit, CavalryRegiment, type Engagement, estimateRound,
  type FieldHolder, InfantryRegiment, makeOrder, type Modifier, MoraleState, ON_BREAK, parseStats, PLAYER_FORMAT,
  PLAYER_VERSION, playerFile, type Order, type OrderInput, type Org, orderOfBattle, Regiment, Rng, type RoundEstimate,
  type RoundReport, roughly, sideSummary, sightings, type SideSummary, Terrain, type UnitSpec, type Zone,
} from '../engine';
import { armyFromCsv, armyToCsv } from './armyCsv';
import { type Dispatch, dispatch } from './dispatch';
import {
  blockSize, clampToField, DEFAULT_ZONE_DEPTH, defaultFacing, defaultLayout, defaultZoneDepth, type Formation, formation,
  type Place, type Point, shiftInto, turned,
  zoneBand, zoneProblem, type ZoneRect, zonesOverlap,
} from './field';
import { type LayerKey, type Layers, loadLayers, saveLayers } from './mapLayers';
import { NEW_REVIEW, readSetup, type Review, SETUP_FORMAT, SETUP_VERSION, type Setup } from './setupFile';
import { generateTerrain, type GroundSpec, groundProblem } from './terrainGen';
import { clockText } from './format';

export type UnitType = 'inf' | 'cav' | 'art';

/** Where the battle stands: being set up, being deployed, being fought, or over. */
export type Phase = 'setup' | 'deployment' | 'battle' | 'end';
/** The sidebar's tabs. */
export type Tab = 'setup' | 'deploy' | 'unit' | 'orders' | 'recon' | 'armies' | 'dispatches' | 'result';
/** The tabs each phase shows, the one it opens on first. */
export const PHASE_TABS: Record<Phase, Tab[]> = {
  setup: ['setup', 'armies', 'unit'],
  deployment: ['deploy', 'unit', 'armies'],
  battle: ['unit', 'orders', 'recon', 'armies', 'dispatches', 'result'],
  end: ['result', 'dispatches', 'recon', 'armies', 'unit'],
};
const WIDE_KEY = 'imperial-generals:sidebar-wide';
const GROUPS_KEY = 'imperial-generals:map-groups';

/** What the map outlines: nothing (regiments only), brigades, or divisions. */
export type GroupLevel = 'brigade' | 'division';
export type MapGroups = 'regiment' | GroupLevel;

/** A brigade or division of one side, named by its org path ('Gibbon's Division' / 'Harrow's Brigade'). */
export interface GroupRef {
  side: 0 | 1;
  level: GroupLevel;
  division: string;
  brigade: string | null; // null for a division
}

/** The group a unit belongs to at a level; null if its org doesn't reach that level. */
export function groupOf(side: 0 | 1, org: Org, level: GroupLevel): GroupRef | null {
  if (org.division === undefined || (level === 'brigade' && org.brigade === undefined)) return null;
  return { side, level, division: org.division, brigade: level === 'brigade' ? org.brigade! : null };
}
export const groupKey = (g: GroupRef): string => `${g.side}|${g.division}|${g.brigade ?? ''}`;
export const groupName = (g: GroupRef): string => g.brigade ?? g.division;

/** The viewer's map grouping; regiments only when storage is blocked or holds anything else. */
export function loadGroups(): MapGroups {
  try {
    const v = localStorage.getItem(GROUPS_KEY);
    return v === 'brigade' || v === 'division' ? v : 'regiment';
  } catch {
    return 'regiment';
  }
}

/** A part of the field the map shows, in yards. */
export interface MapViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** The narrowest view, in yards across: about a brigade's front. */
export const MIN_VIEW = 400;

/** A view kept within the field: no narrower than MIN_VIEW nor wider than the field, the field's shape, inside it. */
export function fitInField(v: MapViewBox, f: FieldSize): MapViewBox {
  const w = Math.min(f.width, Math.max(Math.min(MIN_VIEW, f.width), v.w));
  const h = (w * f.height) / f.width;
  const cx = v.x + v.w / 2;
  const cy = v.y + v.h / 2;
  return {
    x: Math.min(f.width - w, Math.max(0, cx - w / 2)), y: Math.min(f.height - h, Math.max(0, cy - h / 2)), w, h,
  };
}

/** The viewer's sidebar width choice (wide or not); false when storage is blocked or holds anything else. */
export function loadWide(): boolean {
  try {
    return localStorage.getItem(WIDE_KEY) === 'true';
  } catch {
    return false;
  }
}

function saveWide(wide: boolean): void {
  try {
    localStorage.setItem(WIDE_KEY, String(wide));
  } catch {
    // blocked storage: the choice lasts for this page only
  }
}

/** A unit as typed into the army builder (checked when the battle starts). */
export interface UnitDraft {
  id: string;
  name: string;
  side: 0 | 1;
  type: UnitType | null; // null: a generic unit, fighting as default infantry
  subtype: string | null;
  size: number; // artillery: crew
  stats: string; // experience/morale/weapon/melee-only
  guns: number | null; // artillery only
  org?: Org; // corps / division / brigade names, for organising lists only
}

/** The usual subtype when a unit's type is picked. */
export const DEFAULT_SUBTYPE: Record<UnitType, string> = { inf: 'line', cav: 'light', art: 'battery' };
export const STANDARD_BATTERY = { size: 72, guns: 8 };

/** The Example Ridge armies (from the former example scenario), so a first visit can go straight to the orders. */
export const EXAMPLE_ARMIES: { sides: [string, string]; units: UnitDraft[] } = {
  sides: ['Union', 'Confederate'],
  units: [
    { id: 'us_1mn', name: '1st Minnesota', side: 0, type: 'inf', subtype: 'line', size: 900, stats: '6/6/1/0', guns: null },
    { id: 'us_15ma', name: '15th Massachusetts', side: 0, type: 'inf', subtype: 'line', size: 700, stats: '5/5/1/0', guns: null },
    { id: 'us_bat', name: 'Battery B', side: 0, type: 'art', subtype: 'battery', size: 72, stats: '5/5/0/0', guns: 8 },
    { id: 'cs_8al', name: '8th Alabama', side: 1, type: 'inf', subtype: 'line', size: 1000, stats: '5/6/0/0', guns: null },
    { id: 'cs_10al', name: '10th Alabama', side: 1, type: 'inf', subtype: 'line', size: 800, stats: '4/5/0/0', guns: null },
    { id: 'cs_11al', name: '11th Alabama', side: 1, type: 'inf', subtype: 'line', size: 600, stats: '3/4/0/0', guns: null },
    { id: 'cs_bat', name: "Ross's Battery", side: 1, type: 'art', subtype: 'battery', size: 72, stats: '5/5/0/0', guns: 8 },
  ],
};

const wholeAtLeast = (n: number | null, min: number): n is number => Number.isInteger(n) && (n as number) >= min;

function buildRegiment(u: UnitDraft): Regiment {
  if (u.type === 'inf') return new InfantryRegiment(u.size, u.stats, u.subtype!);
  if (u.type === 'cav') return new CavalryRegiment(u.size, u.stats, u.subtype!);
  if (u.type === 'art') return new ArtilleryBattery(u.size, u.stats, u.guns!, u.subtype!);
  return new Regiment(u.size, u.stats);
}

/** A unit as drawn on the map: where it stands (yards), which way it faces, how big its block is, how it fares. */
export interface MapUnit {
  uid: string;
  name: string;
  side: 0 | 1;
  type: string | null;
  men: number;
  x: number;
  y: number;
  facing: number;
  width: number;
  depth: number;
  broken: boolean;
  wiped: boolean;
  rough: boolean; // a unit seen through the fog of war (fogSide): men roughly, or the player's guess
  lastSeen: number | null; // out of sight now: the round it was last seen at the start of (where it is drawn)
}

/** Picking a target on the map: the unit aiming, the enemy clicked, and what the unit can do to it. */
export interface TargetChoice {
  from: string;
  to: string;
  actions: AttackMode[];
}

export type AttackMode = 'ranged' | 'melee';

export interface OrderArrow {
  from: string;
  to: string;
  mode: string;
  side: number;
  blocked: boolean; // fire that can't tell: out of range, outside the front arc, or no line of sight
}

const finite = (n: number | null): number => (Number.isFinite(n) ? (n as number) : 0);
const onOpenGround = (p: Place) => ({ x: p.x, y: p.y, z: 0, cover: 0, terrain_type: 'open', facing: p.facing });

/** Which way a unit in battle faces: as saved, or (none saved) towards the other side. */
const facingOf = (u: BattleUnit): number => u.regiment.position?.facing ?? defaultFacing(u.side as 0 | 1);

const IDLE: Order = { mode: 'idle', target: null, ammo: null, on_break: null };
const RALLY: Order = { mode: 'rally', target: null, ammo: null, on_break: null };
const NO_MODIFIER: Modifier = { fire: 0, melee: 0, morale: 0, note: '' };
const isEmptyModifier = (m: Modifier) => m.fire === 0 && m.melee === 0 && m.morale === 0 && m.note === '';

export type Mode = 'player' | 'admin';
export const PLAN_FORMAT = 'imperial-generals-orders';
export const PLAN_VERSION = 1;
export const ESTIMATE_RUNS = 200;

/** The view a link opens: ?mode=admin for admins; anything else is the player view. */
export function modeFromUrl(search: string): Mode {
  return new URLSearchParams(search).get('mode') === 'admin' ? 'admin' : 'player';
}

/** An order as written in an orders file: no empty fields. */
const orderForFile = (o: Order): OrderInput =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null)) as OrderInput;

/**
 * @param seed the battle's seed (random by default)
 * @param mode 'admin' fights rounds with everyone's orders; 'player' commands one side, sets what it expects of
 *   the enemy, estimates the next round and downloads its orders for the admin
 */
export function createStore(seed: number = Math.floor(Math.random() * 2 ** 32), mode: Mode = 'admin') {
  const units = signal<UnitDraft[]>(structuredClone(EXAMPLE_ARMIES.units));
  const sides = signal<[string, string]>([...EXAMPLE_ARMIES.sides]);
  const seedSignal = signal(seed);
  const battle = signal<Battle | null>(null);
  const revision = signal(0);
  const orders = signal<Record<string, Order>>({});
  const duration = signal(60);
  const recordEvents = signal(false);
  const modeSignal = signal<Mode>(mode);
  const playerSide = signal<0 | 1>(0);
  const assumptions = signal<Record<string, Order>>({}); // player mode: what the player expects of enemy units
  const estimateRun = signal<{ key: string; result: RoundEstimate } | null>(null);
  const modifiers = signal<Record<string, Modifier>>({}); // admin: this round's modifiers per unit
  const plansLoaded = signal<Partial<Record<0 | 1, string>>>({}); // admin: the orders file loaded for each side
  const orderSources = signal<Record<string, string>>({}); // admin: where each order came from (a file, or 'admin')
  // player: the side and real battle tag of the player file being planned on (null: a full battle file)
  const playerFileInfo = signal<{ side: 0 | 1; tag: string } | null>(null);
  const guesses = signal<Record<string, { size: number; stats: string }>>({}); // player: guesses about enemy units
  const groundSpec = signal<GroundSpec | null>(null); // the ground for a new battle: null (an open field) or a spec
  // the admin's plan for the day, set up before the battle
  const battleName = signal('');
  const startClock = signal<string | null>('13:00');
  const roundsPlanned = signal<number | null>(4);
  // where each side deploys, placed by the admin in setup: bands along each side's own edge to start with
  const zoneRects = signal<[ZoneRect, ZoneRect]>([zoneBand(0, DEFAULT_ZONE_DEPTH), zoneBand(1, DEFAULT_ZONE_DEPTH)]);
  const fieldSize = signal<FieldSize>(DEFAULT_FIELD); // the field for a new battle
  /** The field: the battle's own, else the one chosen in setup. */
  const field = computed<FieldSize>(() => {
    revision.value;
    return battle.value === null ? fieldSize.value : fieldOf(battle.value.plan);
  });
  /** The part of the field the map shows (yards); null: all of it. */
  const mapView = signal<MapViewBox | null>(null);
  const view = computed<MapViewBox>(() => {
    const f = field.value;
    const v = mapView.value;
    return v === null ? { x: 0, y: 0, w: f.width, h: f.height } : fitInField(v, f);
  });
  /** Zoom the map by `factor` (above 1: closer), keeping `about` (yards) where it is on screen; the centre if none. */
  function zoomMap(factor: number, about?: Point): void {
    const v = view.value;
    const at = about ?? { x: v.x + v.w / 2, y: v.y + v.h / 2 };
    const w = v.w / factor;
    const h = v.h / factor;
    mapView.value = fitInField({ x: at.x - ((at.x - v.x) * w) / v.w, y: at.y - ((at.y - v.y) * h) / v.h, w, h }, field.value);
  }
  /** Move the map's view by some yards. */
  function panMap(dx: number, dy: number): void {
    const v = view.value;
    mapView.value = fitInField({ ...v, x: v.x + dx, y: v.y + dy }, field.value);
  }
  /** Bring a point (yards) to the middle of the map, closer in if the whole field is shown. */
  function centreMap(at: Point): void {
    const f = field.value;
    const v = view.value;
    const w = v.w >= f.width ? Math.min(f.width, MIN_VIEW * 3) : v.w;
    const h = (w * f.height) / f.width;
    mapView.value = fitInField({ x: at.x - w / 2, y: at.y - h / 2, w, h }, f);
  }
  function fitMap(): void {
    mapView.value = null;
  }

  /** Admin: a new battle's field; the zones take their default depth on it. */
  function setField(size: FieldSize): void {
    fieldSize.value = size;
    zoneRects.value = [zoneBand(0, defaultZoneDepth(size), size), zoneBand(1, defaultZoneDepth(size), size)];
    positions.value = {};
    mapView.value = null;
  }
  const review = signal<[Review, Review]>([{ ...NEW_REVIEW }, { ...NEW_REVIEW }]);

  function setReview(side: 0 | 1, change: Partial<Review>): void {
    const next: [Review, Review] = [...review.value];
    next[side] = { ...next[side], ...change };
    review.value = next;
  }

  /** A change to a side's army: whatever was approved or sent back must be looked at again. */
  const changed = (side: 0 | 1) => setReview(side, { approved: false, sentBack: false });
  /** Where each side deploys, as the admin placed it (a number not given counts as 0, for drawing). */
  const zones = computed<Record<string, ZoneRect>>(() => {
    const drawn = (z: ZoneRect) => ({ x: finite(z.x), y: finite(z.y), w: finite(z.w), h: finite(z.h) });
    return { 0: drawn(zoneRects.value[0]), 1: drawn(zoneRects.value[1]) };
  });

  /** The ground on the map: the battle's own; before the battle, generated from the spec and the seed. */
  const terrain = computed<Terrain | null>(() => {
    revision.value;
    if (battle.value !== null) return battle.value.terrain;
    if (groundSpec.value === null) return null;
    return new Terrain(generateTerrain(groundSpec.value, seedSignal.value, fieldSize.value));
  });

  /** The side whose details are hidden: the enemy, when planning from a player file. */
  const hiddenSide = computed<0 | 1 | null>(() => (playerFileInfo.value === null ? null
    : (1 - playerFileInfo.value.side) as 0 | 1));

  /**
   * The side a viewer sees only from across the field (fog of war): the enemy, for a player once the battle has
   * begun, whether from a player file or practising; null for the admin, and while the armies are being drafted.
   * Its units show men roughly and no stats, morale or per-unit results until the battle is over.
   */
  const fogSide = computed<0 | 1 | null>(() => (revision.value, hiddenSide.value)
    ?? (modeSignal.value === 'player' && battle.value !== null && !battle.value.finished
      ? (1 - playerSide.value) as 0 | 1 : null));

  /** Practising (no player file): what the player's side can see of the enemy, worked out from the real battle. */
  const practiceSight = computed(() => (fogSide.value === null || hiddenSide.value !== null ? null
    : sightings(battle.value!.toDict(), playerSide.value)));

  /**
   * Can the player see this unit now? Always for their own units, and with no fog. From a player file, every enemy
   * unit in it is seen except those marked lost (meta.last_seen); practising, by line of sight.
   */
  function seenNow(uid: string): boolean {
    const u = battle.value!.units.get(uid)!;
    if (u.side !== fogSide.value) return true;
    return practiceSight.value === null ? !('last_seen' in u.meta) : practiceSight.value.get(uid)!.now;
  }

  /** From a player file: the round an enemy unit was last seen at the start of, if it is out of sight now. */
  function lastSeenRound(uid: string): number | null {
    const u = battle.value!.units.get(uid)!;
    return u.side === fogSide.value && typeof u.meta.last_seen === 'number' ? u.meta.last_seen : null;
  }

  /** Was this unit seen as round `n` began (for replays)? From a player file, its place is kept only if so. */
  function seenAt(uid: string, n: number): boolean {
    const b = battle.value!;
    const u = b.units.get(uid)!;
    if (u.side !== fogSide.value) return true;
    if (practiceSight.value !== null) return practiceSight.value.get(uid)!.seen.has(n);
    return uid in b.history[n - 1].positions || u.regiment.position === null;
  }

  const dispatchRound = signal<number | null>(null); // the round whose dispatch the dock shows

  /** A round's dispatch, as the viewer sees it (a player: their side, and only what they saw of the enemy). */
  function dispatchOf(round: number): Dispatch {
    const b = battle.value!;
    const reports = history.value;
    const report = reports[round - 1];
    return dispatch(report, round === 1 ? null : reports[round - 2], {
      side: modeSignal.value === 'player' ? playerSide.value : null,
      sides: sides.value,
      unit: (uid) => {
        const u = b.units.get(uid)!;
        return { name: u.name, side: u.side, initialMorale: u.morale.initialMorale };
      },
      clock: (minutes) => clockText(b.plan.start_clock, minutes) ?? `${Math.round(minutes)} min`,
      seenStart: (uid) => seenAt(uid, round),
      seenEnd: (uid) => (round < reports.length ? seenAt(uid, round + 1) : seenNow(uid)),
    });
  }

  const history = computed<RoundReport[]>(() => {
    revision.value;
    return battle.value === null ? [] : [...battle.value.history];
  });

  /** Each side's performance, once the battle is finished. */
  const summary = computed<SideSummary[] | null>(() => {
    revision.value;
    return battle.value?.finished ? sideSummary(battle.value.toDict()) : null;
  });

  /** Can this unit be ordered to rally now: broken, not wiped out, with a try left and not rallied before? */
  const canRally = (uid: string): boolean => battle.value!.rallyProblem(uid) === null;

  /** Units that can still be given orders: those standing, and broken ones that can still try to rally. */
  const actingUnits = computed<BattleUnit[]>(() => {
    revision.value;
    return battle.value === null ? [] : [...battle.value.units.values()].filter((u) => u.active || canRally(u.uid));
  });

  /** The side modifiers in force (whole battle): set by the admin, they last until changed. */
  const sideModifiers = computed<Record<string, Modifier>>(() => {
    revision.value;
    return battle.value === null ? {} : { ...battle.value.sideModifiers };
  });

  const isEnemy = (uid: string) =>
    modeSignal.value === 'player' && battle.value!.units.get(uid)!.side !== playerSide.value;

  /**
   * What an enemy unit is expected to do when the player hasn't said: return fire on the first of the player's
   * units firing at or charging it, if it can fire; otherwise hold.
   */
  function defaultExpectation(enemy: BattleUnit): Order {
    const attacker = actingUnits.value.find((u) => !isEnemy(u.uid) && orders.value[u.uid].target === enemy.uid
      && orders.value[u.uid].mode !== 'idle');
    const canFire = battle.value!.params.combat.unitCoef(enemy.regiment.stats, 'ranged') > 0;
    if (attacker === undefined || !canFire) return IDLE;
    const battery = enemy.regiment instanceof ArtilleryBattery;
    return {
      mode: 'ranged', target: attacker.uid,
      ammo: battery ? battle.value!.params.combat.artillery_default_ammo : null, on_break: 'keep',
    };
  }

  /** The orders the preview and the estimate use: admin, the real orders; player, theirs plus their expectations. */
  const effectiveOrders = computed<Record<string, Order>>(() => {
    revision.value;
    if (modeSignal.value === 'admin' || battle.value === null) return orders.value;
    return Object.fromEntries(Object.entries(orders.value).map(([uid, o]) => {
      if (!isEnemy(uid)) return [uid, o];
      const unit = battle.value!.units.get(uid)!;
      if (!seenNow(uid)) return [uid, IDLE]; // out of sight: nothing to expect of it
      return [uid, assumptions.value[uid] ?? (unit.active ? defaultExpectation(unit) : IDLE)];
    }));
  });

  /** The modifiers the preview, estimate and round use: the admin's; players have none. */
  const effectiveModifiers = computed(() => (modeSignal.value === 'admin' ? modifiers.value : {}));

  /** The engagements these orders would create now, with no dice rolled; or why the orders can't be carried out. */
  const preview = computed<{ arrows: Engagement[]; error: string | null }>(() => {
    revision.value;
    if (battle.value === null) return { arrows: [], error: null };
    try {
      return { arrows: battle.value.engagements(effectiveOrders.value, effectiveModifiers.value), error: null };
    } catch (error) {
      return { arrows: [], error: (error as Error).message };
    }
  });

  const orderOfBattleView = computed(() => {
    revision.value;
    if (battle.value === null) return null;
    const data = battle.value.toDict();
    // practising in the fog: only the enemy units ever seen (a player file holds no others)
    const sight = practiceSight.value;
    if (sight !== null) data.units = data.units.filter((u) => sight.get(u.id)?.last !== null);
    return orderOfBattle(data);
  });

  const positions = signal<Record<string, Place>>({}); // places given before the battle starts
  const mapRound = signal<number | null>(null); // the round the map replays as it began; null: now

  /** The rounds the map can replay. */
  const replayRounds = computed<number[]>(() => history.value.map((r) => r.round));

  /** A unit as it stood when round n began: its place then, men, guns and whether it had broken. */
  function asRoundBegan(b: Battle, u: BattleUnit, n: number) {
    const prev = n === 1 ? null : b.history[n - 2].units[u.uid];
    const men = prev === null ? u.initialSize : prev.size;
    const battery = u.regiment instanceof ArtilleryBattery ? u.regiment : null;
    const lostSince = b.history.slice(n - 1).reduce((sum, r) => sum + r.units[u.uid].guns_lost, 0);
    const at = b.history[n - 1].positions[u.uid];
    return {
      uid: u.uid, name: u.name, side: u.side as 0 | 1, type: u.regiment.unitType, men, front: men,
      guns: battery === null ? null : battery.guns + lostSince, broken: prev?.broken ?? false, wiped: men === 0,
      place: at === undefined ? undefined : { x: at.x, y: at.y, facing: at.facing ?? defaultFacing(u.side as 0 | 1) },
    };
  }

  /**
   * Every unit on the map, now or as a replayed round began; any without a place stands where the default layout
   * puts it.
   */
  const mapUnits = computed<MapUnit[]>(() => {
    revision.value;
    const b = battle.value;
    const n = mapRound.value;
    const shown = b !== null && n !== null ? [...b.units.values()].map((u) => asRoundBegan(b, u, n)) : b === null
      ? units.value.map((u) => ({
        uid: u.id, name: u.name, side: u.side, type: u.type, men: finite(u.size), front: finite(u.size),
        guns: u.guns === null ? null : finite(u.guns), broken: false, wiped: false, place: positions.value[u.id],
      }))
      : [...b.units.values()].map((u) => ({
        uid: u.uid, name: u.name, side: u.side as 0 | 1, type: u.regiment.unitType, men: u.size, front: u.front,
        guns: u.regiment instanceof ArtilleryBattery ? u.regiment.guns : null, broken: u.morale.broken,
        wiped: u.size === 0,
        place: u.regiment.position === null ? undefined
          : { x: u.regiment.position.x, y: u.regiment.position.y, facing: facingOf(u) },
      }));
    // a player file already holds the enemy's men roughly (or the player's guesses); practising, round them here
    const seen = hiddenSide.value === null && fogSide.value !== null
      ? shown.map((u) => (u.side === fogSide.value ? { ...u, men: roughly(u.men), front: roughly(u.front) } : u))
      : shown;
    const sized = seen.map((u) => ({ ...u, ...blockSize(u.type, u.men, u.front, u.guns) }));
    const layout = defaultLayout(sized.map((u) => ({ id: u.uid, side: u.side, width: u.width })),
      b === null ? zones.value : b.plan.zones, field.value);
    // fog of war: an enemy unit out of sight is left out, unless a player file shows where it was last seen
    const visible = (uid: string) => b === null || fogSide.value === null
      || (n !== null ? seenAt(uid, n) : seenNow(uid) || lastSeenRound(uid) !== null);
    return sized.filter((u) => visible(u.uid)).map(({ front: _front, guns: _guns, place, ...u }) => {
      const { x, y, facing } = place ?? { ...layout[u.uid], facing: defaultFacing(u.side) };
      const lastSeen = b === null || n !== null ? null : lastSeenRound(u.uid);
      return { ...u, x, y, facing, rough: u.side === fogSide.value, lastSeen };
    });
  });

  /**
   * The current fire and charge orders (and, for a player, what they expect of the enemy), as arrows; when
   * replaying a round, the orders given for it.
   */
  const orderArrows = computed<OrderArrow[]>(() => {
    // no arrow to or from a unit out of sight
    const shown = new Set(mapUnits.value.map((u) => u.uid));
    return allArrows.value.filter((a) => shown.has(a.from) && shown.has(a.to));
  });

  const allArrows = computed<OrderArrow[]>(() => {
    revision.value;
    if (battle.value !== null && mapRound.value !== null) {
      const b = battle.value;
      return Object.entries(b.history[mapRound.value - 1].orders)
        .filter(([, o]) => o.target !== null) // hold and rally have no target
        .map(([uid, o]) => ({ from: uid, to: o.target!, mode: o.mode, side: b.units.get(uid)!.side, blocked: false }));
    }
    if (battle.value === null || battle.value.finished) return [];
    const eff = effectiveOrders.value;
    return actingUnits.value
      .filter((u) => eff[u.uid].target !== null) // hold and rally have no target
      .map((u) => {
        const r = rangeOf(u.uid);
        const blocked = r !== null && (r.reach === 0 || !r.inArc || !r.sight);
        return { from: u.uid, to: eff[u.uid].target!, mode: eff[u.uid].mode, side: u.side, blocked };
      });
  });

  const estimateKey = computed(() => {
    revision.value;
    return JSON.stringify([effectiveOrders.value, effectiveModifiers.value, duration.value, revision.value]);
  });

  /** The last estimate, and whether it still matches the battle, orders and round length. */
  const estimate = computed(() => (estimateRun.value === null ? null
    : { result: estimateRun.value.result, current: estimateRun.value.key === estimateKey.value }));

  const touch = () => {
    revision.value += 1;
  };

  function addUnit(side: 0 | 1): void {
    const used = new Set(units.value.map((u) => u.id));
    let n = 1;
    while (used.has(`u${n}`)) n += 1;
    units.value = [...units.value, {
      id: `u${n}`, name: `Unit ${n}`, side, type: 'inf', subtype: 'line', size: 500, stats: '5/5/0/0', guns: null,
    }];
    changed(side);
  }

  function updateUnit(id: string, change: Partial<UnitDraft>): void {
    changed(units.value.find((u) => u.id === id)!.side);
    units.value = units.value.map((u) => {
      if (u.id !== id) return u;
      const next = { ...u, ...change };
      if (change.type !== undefined && change.type !== u.type) {
        // a new type: its usual subtype (unless one was given), and a standard battery for artillery
        if (change.subtype === undefined) next.subtype = change.type === null ? null : DEFAULT_SUBTYPE[change.type];
        if (change.type === 'art') Object.assign(next, STANDARD_BATTERY, change);
        else next.guns = null;
      }
      return next;
    });
  }

  function removeUnit(id: string): void {
    changed(units.value.find((u) => u.id === id)!.side);
    units.value = units.value.filter((u) => u.id !== id);
  }

  /** One side's army as a CSV file, to keep and load again. */
  function armyDownload(side: 0 | 1): { name: string; text: string } {
    return { name: `army-${sides.value[side]}.csv`, text: armyToCsv(units.value.filter((u) => u.side === side)) };
  }

  /**
   * Replace one side's units with those in an army file. Lines that can't be read are left out, and kept for the
   * review; a file with no readable unit (or a wrong header) changes nothing. Returns the problems.
   */
  function loadArmy(side: 0 | 1, text: string, file: string | null = null): string[] {
    const { units: read, problems } = armyFromCsv(text, side);
    if (read.length === 0) return problems.length ? problems : ['The file has no units.'];
    const others = units.value.filter((u) => u.side !== side);
    const used = new Set(others.map((u) => u.id));
    let n = 0;
    const fresh = read.map((u) => {
      do n += 1; while (used.has(`s${side}u${n}`));
      return { ...u, id: `s${side}u${n}` };
    });
    units.value = side === 0 ? [...fresh, ...others] : [...others, ...fresh];
    setReview(side, { ...NEW_REVIEW, file, lineProblems: problems });
    return problems;
  }

  function clearUnits(): void {
    units.value = [];
    review.value = [{ ...NEW_REVIEW }, { ...NEW_REVIEW }];
  }

  function renameSide(side: 0 | 1, name: string): void {
    const next: [string, string] = [...sides.value];
    next[side] = name;
    sides.value = next;
    changed(side);
  }

  /** Enemy units a unit can target: any not wiped out (broken ones can still be fired on or pursued). */
  function targetsFor(uid: string): BattleUnit[] {
    const units = [...battle.value!.units.values()];
    const side = battle.value!.units.get(uid)!.side;
    // only what can be seen: not an enemy unit out of sight, nor one only last seen somewhere
    return units.filter((u) => u.side !== side && u.size > 0 && seenNow(u.uid));
  }

  /** Change one unit's order; a new mode gets a target, its default on-break choice, and ammo for batteries. */
  function setOrder(uid: string, change: Partial<Order>): void {
    const current = effectiveOrders.value[uid];
    let next: Order = { ...current, ...change };
    if (change.mode !== undefined && change.mode !== current.mode) {
      if (change.mode === 'idle' || change.mode === 'rally') {
        next = change.mode === 'idle' ? IDLE : RALLY;
      } else {
        const battery = battle.value!.units.get(uid)!.regiment instanceof ArtilleryBattery;
        next = {
          mode: change.mode,
          target: change.target ?? current.target ?? targetsFor(uid)[0].uid,
          ammo: change.mode === 'ranged' && battery ? battle.value!.params.combat.artillery_default_ammo : null,
          on_break: change.on_break ?? ON_BREAK[change.mode][0],
        };
      }
    }
    if (isEnemy(uid)) assumptions.value = { ...assumptions.value, [uid]: next };
    else orders.value = { ...orders.value, [uid]: next };
    if (modeSignal.value === 'admin') orderSources.value = { ...orderSources.value, [uid]: 'admin' };
  }

  /**
   * Admin: change a unit's modifiers for the next round (fractions, -0.15 is -15%); all zero and no note drops
   * them.
   */
  function setModifier(uid: string, change: Partial<Modifier>): void {
    const next = { ...(modifiers.value[uid] ?? { fire: 0, melee: 0, morale: 0, note: '' }), ...change };
    const rest = { ...modifiers.value };
    delete rest[uid];
    const empty = next.fire === 0 && next.melee === 0 && next.morale === 0 && next.note === '';
    modifiers.value = empty ? rest : { ...rest, [uid]: next };
  }

  /**
   * Admin: change one side's whole-battle modifiers (fractions); all zero and no note clears them. Returns what is
   * wrong (the modifiers stay as they were), or null.
   */
  function setSideModifier(side: 0 | 1, change: Partial<Modifier>): string | null {
    const b = battle.value!;
    const next = { ...(b.sideModifiers[side] ?? NO_MODIFIER), ...change };
    const all: Record<string, Modifier> = { ...b.sideModifiers };
    delete all[side];
    if (!isEmptyModifier(next)) all[side] = next;
    try {
      b.setSideModifiers(all);
    } catch (error) {
      return (error as Error).message;
    }
    touch();
    return null;
  }

  /**
   * How far a firing unit's target is, how much of its fire tells there, whether the target is within its front
   * arc, and where it hits the target (front, flank or rear); null unless firing at a placed unit.
   */
  function rangeOf(uid: string): {
    distance: number; reach: number; inArc: boolean; zone: Zone | null; sight: boolean; elevation: number;
  } | null {
    revision.value;
    const o = effectiveOrders.value[uid];
    if (o.mode !== 'ranged') return null;
    const b = battle.value!;
    const distance = b.distance(uid, o.target!);
    return distance === null ? null : {
      distance, reach: b.reach(uid, o.target!, o.ammo)!, inArc: b.inArc(uid, o.target!), zone: b.zone(o.target!, uid),
      sight: b.lineOfSight(uid, o.target!), elevation: b.elevationBonus(uid, o.target!),
    };
  }

  /** Admin: standing units that have no orders yet, from a file or the admin (they would hold). */
  const withoutOrders = computed<BattleUnit[]>(() => actingUnits.value
    .filter((u) => u.active && !(u.uid in orderSources.value) && orders.value[u.uid].mode === 'idle'));

  /** Forget this round's admin work: modifiers and the players' files loaded. */
  function newRound(): void {
    modifiers.value = {};
    plansLoaded.value = {};
    orderSources.value = {};
  }

  const aiming = signal<string | null>(null); // the unit whose target is being picked on the map
  const selected = signal<string | null>(null); // the unit last clicked or tabbed to on the map
  const layers = signal<Layers>(loadLayers()); // what the map shows, remembered per viewer

  function setLayer(key: LayerKey, on: boolean): void {
    layers.value = { ...layers.value, [key]: on };
    saveLayers(layers.value);
  }

  /** The unit the map highlights: the one picking a target, else the one last selected. */
  const focusedUnit = computed<string | null>(() => aiming.value ?? selected.value);

  function selectUnit(uid: string | null): void {
    selected.value = uid;
    if (uid !== null) {
      selectedGroup.value = null;
      setTab('unit');
    }
  }

  const mapGroups = signal<MapGroups>(loadGroups());
  function setMapGroups(groups: MapGroups): void {
    mapGroups.value = groups;
    try {
      localStorage.setItem(GROUPS_KEY, groups);
    } catch {
      // blocked storage: the choice lasts for this page only
    }
  }
  const selectedGroup = signal<GroupRef | null>(null);
  /** Select a brigade or division (its card opens in the Unit tab); a regiment selected gives way to it. */
  function selectGroup(group: GroupRef | null): void {
    selectedGroup.value = group;
    if (group !== null) {
      selected.value = null;
      aiming.value = null;
      targetChoice.value = null;
      setTab('unit');
    }
  }
  /** The battle's units in a group (any, standing or not). */
  function unitsOfGroup(group: GroupRef): BattleUnit[] {
    return [...battle.value!.units.values()].filter((u) => {
      const g = groupOf(u.side as 0 | 1, u.org, group.level);
      return g !== null && groupKey(g) === groupKey(group);
    });
  }
  /** The orders the last group order gave, per unit: to tell which have since been changed by hand. */
  const groupOrdered = signal<Record<string, { mode: string; target: string | null }>>({});

  /** Enemy brigades a group could be ordered against: those with a standing regiment that can be seen. */
  function enemyBrigades(group: GroupRef): GroupRef[] {
    const found = new Map<string, GroupRef>();
    for (const u of battle.value!.units.values()) {
      if (u.side === group.side || u.size === 0 || !seenNow(u.uid)) continue;
      const g = groupOf(u.side as 0 | 1, u.org, 'brigade');
      if (g !== null) found.set(groupKey(g), g);
    }
    return [...found.values()];
  }

  /**
   * Order a whole group: each standing regiment fires on (or charges) the nearest regiment of the target brigade it
   * can reach (fire: in range, in its front arc and in sight; a charge: one it can see and get to within the round,
   * at its charging pace), or holds. A regiment that can't, holds. Returns how many were given the target, of how
   * many standing.
   */
  function orderGroup(group: GroupRef, mode: 'ranged' | 'melee' | 'idle', target: GroupRef | null): { reached: number; of: number } {
    const b = battle.value!;
    const standing = unitsOfGroup(group).filter((u) => u.active);
    const aims = target === null ? [] : unitsOfGroup(target).filter((t) => t.size > 0);
    const given: Record<string, { mode: string; target: string | null }> = { ...groupOrdered.value };
    let reached = 0;
    for (const u of standing) {
      const can = actionsFor(u.uid);
      const visible = new Set(targetsFor(u.uid).map((t) => t.uid));
      const battery = u.regiment instanceof ArtilleryBattery;
      const ammo = battery ? b.params.combat.artillery_default_ammo : null;
      // until units move, a charge from any distance would close by the round's end: one order for a whole
      // brigade shouldn't send regiments further than they could charge in the round
      const pace = b.params.charge.speed[u.key[0]];
      const fits = (t: BattleUnit) => visible.has(t.uid) && (mode === 'melee'
        ? (b.distance(u.uid, t.uid) ?? 0) <= pace * duration.value
        : (b.reach(u.uid, t.uid, ammo) ?? 1) > 0 && b.inArc(u.uid, t.uid) && b.lineOfSight(u.uid, t.uid));
      const options = mode === 'idle' || !can.includes(mode) ? [] : aims.filter(fits);
      const far = (t: BattleUnit) => b.distance(u.uid, t.uid) ?? 0;
      const best = options.sort((x, y) => far(x) - far(y))[0];
      if (best === undefined) {
        setOrder(u.uid, { mode: 'idle' });
        given[u.uid] = { mode: 'idle', target: null };
      } else {
        setOrder(u.uid, { mode, target: best.uid });
        given[u.uid] = { mode, target: best.uid };
        reached += 1;
      }
    }
    groupOrdered.value = given;
    return { reached, of: standing.length };
  }

  /** The ids of a group's units: the battle's, or before it the drafts'. */
  function groupMembers(group: GroupRef): string[] {
    const b = battle.value;
    const all = b === null ? units.value.map((u) => ({ id: u.id, side: u.side, org: u.org ?? {} }))
      : [...b.units.values()].map((u) => ({ id: u.uid, side: u.side as 0 | 1, org: u.org }));
    return all.filter((u) => {
      const g = groupOf(u.side, u.org, group.level);
      return g !== null && groupKey(g) === groupKey(group);
    }).map((u) => u.id);
  }

  /** Move a whole group by some yards, each regiment keeping its place in it and its facing. */
  function moveGroup(group: GroupRef, dx: number, dy: number): void {
    const f = field.value;
    for (const uid of groupMembers(group)) {
      const m = mapUnit(uid);
      placeUnit(uid, { ...clampToField({ x: m.x + dx, y: m.y + dy }, f), facing: m.facing });
    }
  }

  /** Draw a group up around where it stands: one line, two lines, or a column, facing the enemy (deploying: in its zone). */
  function formGroup(group: GroupRef, kind: Formation): void {
    const members = groupMembers(group).map(mapUnit);
    const centre = {
      x: members.reduce((sum, m) => sum + m.x, 0) / members.length,
      y: members.reduce((sum, m) => sum + m.y, 0) / members.length,
    };
    const formed = formation(members.map((m) => ({ id: m.uid, width: m.width, depth: m.depth })), centre, group.side, kind);
    const zone = battle.value?.plan.zones[String(group.side)];
    const places = zone === undefined ? formed : shiftInto(formed, zone);
    const f = field.value;
    for (const [uid, at] of Object.entries(places)) placeUnit(uid, { ...clampToField(at, f), facing: defaultFacing(group.side) });
  }

  /** Units of a group whose order was set by the last group order and has since been changed by hand. */
  function changedByHand(group: GroupRef): number {
    const eff = effectiveOrders.value;
    return unitsOfGroup(group).filter((u) => {
      const was = groupOrdered.value[u.uid];
      return was !== undefined && (eff[u.uid].mode !== was.mode || eff[u.uid].target !== was.target);
    }).length;
  }

  const phase = computed<Phase>(() => {
    revision.value; // the battle opens and finishes in place
    const b = battle.value;
    if (b === null) return 'setup';
    if (b.finished) return 'end';
    return b.plan.phase === 'deployment' ? 'deployment' : 'battle';
  });
  const tabPicked = signal<{ tab: Tab; phase: Phase } | null>(null);
  /** The sidebar's open tab: the one picked in this phase, else the phase's first. */
  const sidebarTab = computed<Tab>(() => {
    const p = phase.value;
    const picked = tabPicked.value;
    return picked !== null && picked.phase === p && PHASE_TABS[p].includes(picked.tab) ? picked.tab : PHASE_TABS[p][0];
  });
  function setTab(tab: Tab): void {
    tabPicked.value = { tab, phase: phase.value };
  }
  const sidebarWide = signal(loadWide());
  function setWide(wide: boolean): void {
    sidebarWide.value = wide;
    saveWide(wide);
  }

  const MELEE_REACH = 100; // yards: how far a melee-only unit's front arc is drawn

  /**
   * A unit's front arc for the map: where it stands and faces, half the front arc, and its close and maximum range
   * (artillery by its ordered ammo, else the default; melee-only units a short way out). Before the battle, from
   * the unit drafts and the default params; null when a draft's stats can't be read.
   */
  function arcOf(uid: string): { x: number; y: number; facing: number; half: number; close: number; max: number } | null {
    const m = mapUnits.value.find((u) => u.uid === uid)!;
    const b = battle.value;
    const params = b?.params ?? BattleParams.defaults();
    let stats;
    try {
      stats = b === null ? parseStats(units.value.find((u) => u.id === uid)!.stats) : b.units.get(uid)!.regiment.stats;
    } catch {
      return null;
    }
    const at = { x: m.x, y: m.y, facing: m.facing, half: params.flanks.front_arc / 2 };
    if (params.combat.unitCoef(stats, 'ranged') <= 0) return { ...at, close: 0, max: MELEE_REACH };
    const r = params.range;
    if (m.type === 'art') {
      const o = b === null ? null : effectiveOrders.value[uid];
      const band = r.artillery[(o?.mode === 'ranged' ? o.ammo : null) ?? params.combat.artillery_default_ammo];
      return { ...at, ...band };
    }
    return { ...at, ...r.small_arms[String(Math.max(-2, Math.min(2, stats[2])))] };
  }
  const targetChoice = signal<TargetChoice | null>(null); // the enemy picked, waiting for fire or charge

  /** What a unit can do to an enemy: fire if it has a ranged weapon, charge if it can fight hand to hand. */
  function actionsFor(uid: string): AttackMode[] {
    const b = battle.value!;
    const stats = b.units.get(uid)!.regiment.stats;
    return (['ranged', 'melee'] as const).filter((m) => b.params.combat.unitCoef(stats, m) > 0);
  }

  function cancelTargeting(): void {
    // clicking the target focused (and so selected) it; the unit given the order stays the one selected
    if (aiming.value !== null) selected.value = aiming.value;
    aiming.value = null;
    targetChoice.value = null;
  }

  /**
   * A unit clicked on the map, while the battle is being fought (not replaying). With a unit aiming, an enemy it
   * can target opens the choice of fire or charge; otherwise a unit that can act starts aiming (the aiming unit
   * again stops). A player aims only their own units: the map gives orders. What they expect of the enemy is set in
   * its own table, so a click on an enemy unit only selects it (or picks it as the target).
   */
  function clickUnit(uid: string): void {
    const b = battle.value;
    // deploying, there is nothing to aim at: units are only placed
    if (b === null || b.finished || b.plan.phase === 'deployment' || mapRound.value !== null) return;
    const from = aiming.value;
    if (from !== null && targetsFor(from).some((t) => t.uid === uid)) {
      targetChoice.value = { from, to: uid, actions: actionsFor(from) };
      return;
    }
    targetChoice.value = null;
    if (uid === from) aiming.value = null;
    else if (b.units.get(uid)!.active && !isEnemy(uid) && actionsFor(uid).length > 0) {
      aiming.value = uid;
      setTab('unit');
    }
  }

  /** Confirm the picked target: the aiming unit fires on or charges it. */
  function chooseAction(mode: AttackMode): void {
    const { from, to } = targetChoice.value!;
    setOrder(from, { mode, target: to });
    cancelTargeting();
  }

  /** Player mode: is this enemy unit's expected order one the player set (rather than the default)? */
  const isAssumed = (uid: string): boolean => uid in assumptions.value;

  function resetAssumption(uid: string): void {
    const rest = { ...assumptions.value };
    delete rest[uid];
    assumptions.value = rest;
  }

  /** Estimate the next round with the effective orders. */
  function runEstimate(runs = ESTIMATE_RUNS): void {
    estimateRun.value = {
      key: estimateKey.value,
      result: estimateRound(battle.value!, effectiveOrders.value, duration.value, runs, effectiveModifiers.value),
    };
  }

  function newSeed(random: () => number = Math.random): void {
    seedSignal.value = Math.floor(random() * 2 ** 32);
  }

  /** What is wrong with one unit's draft (it can't be built), or null. */
  function unitProblem(u: UnitDraft): string | null {
    if (!wholeAtLeast(u.size, 1)) return 'men must be a whole number, 1 or more.';
    if (u.type === 'art' && !wholeAtLeast(u.guns, 0)) return 'guns must be a whole number, 0 or more.';
    try {
      buildRegiment(u);
    } catch (error) {
      return (error as Error).message;
    }
    return null;
  }

  /** What is wrong with one side's drafts: units that can't be built, or no units at all. */
  function draftProblems(side: 0 | 1): string[] {
    const drafts = units.value.filter((u) => u.side === side);
    const problems = drafts.flatMap((u) => {
      const problem = unitProblem(u);
      return problem === null ? [] : [`${u.name}: ${problem}`];
    });
    if (drafts.length === 0) problems.push(`${sides.value[side]} has no units.`);
    return problems;
  }

  /** Everything the admin must settle before approving a side: lines left out of its file, and its drafts. */
  const sideProblems = (side: 0 | 1): string[] => [...review.value[side].lineProblems, ...draftProblems(side)];

  /** Admin: approve a side's army; refused (returns the problems) while it has any. */
  function approve(side: 0 | 1): string[] {
    const problems = sideProblems(side);
    if (problems.length === 0) setReview(side, { approved: true, sentBack: false });
    return problems;
  }

  /** Admin: leave out the lines of a side's file that couldn't be read (the player can send them again). */
  function dropUnreadLines(side: 0 | 1): void {
    setReview(side, { lineProblems: [] });
  }

  function setReviewNote(side: 0 | 1, note: string): void {
    setReview(side, { note });
  }

  /** Admin: send a side's army back: what to tell the player (its problems and the admin's note). */
  function sendBack(side: 0 | 1): string {
    setReview(side, { approved: false, sentBack: true });
    const r = review.value[side];
    const problems = sideProblems(side);
    return [
      `${sides.value[side]} army${r.file === null ? '' : ` (${r.file})`}: sent back.`,
      ...(problems.length ? ['', 'Problems:', ...problems.map((p) => `- ${p}`)] : []),
      ...(r.note.trim() === '' ? [] : ['', r.note.trim()]),
    ].join('\n');
  }

  /** What stops the battle being built: the armies, the seed, the day's plan. */
  function setupProblems(): string[] {
    const problems = [...draftProblems(0), ...draftProblems(1)];
    const s = seedSignal.value;
    if (!(Number.isInteger(s) && s >= 0 && s < 2 ** 32)) {
      problems.push(`The seed must be a whole number from 0 to ${2 ** 32 - 1}.`);
    }
    if (!(duration.value > 0)) problems.push('The round length must be more than 0 minutes.');
    const r = roundsPlanned.value;
    if (r !== null && !wholeAtLeast(r, 1)) problems.push('Rounds planned must be a whole number, 1 or more.');
    for (const side of [0, 1] as const) {
      const problem = zoneProblem(zoneRects.value[side], fieldSize.value);
      if (problem !== null) problems.push(`${sides.value[side]}'s deployment zone ${problem}.`);
    }
    if (zonesOverlap(zoneRects.value[0], zoneRects.value[1])) problems.push('The two deployment zones overlap.');
    return problems;
  }

  /** Build the battle from the drafts, each unit where the map shows it, in the phase given. */
  function build(phase: 'deployment' | 'battle'): string[] {
    const problems = setupProblems();
    if (problems.length) return problems;
    const specs: Record<string, UnitSpec> = {};
    for (const u of units.value) {
      specs[u.id] = { side: u.side, regiment: buildRegiment(u), name: u.name, org: u.org ?? {} };
    }
    for (const u of mapUnits.value) specs[u.uid].regiment.position = onOpenGround(u);
    const meta: Record<string, unknown> = { sides: [...sides.value] };
    if (battleName.value.trim() !== '') meta.name = battleName.value.trim();
    const plan = {
      rounds_planned: roundsPlanned.value, start_clock: startClock.value, phase,
      zones: phase === 'deployment' ? structuredClone(zones.value) : {}, field: { ...fieldSize.value },
    };
    battle.value = new Battle(specs, new Rng(seedSignal.value), undefined, meta, {}, terrain.value, plan);
    mapRound.value = null;
    selectedGroup.value = null;
    groupOrdered.value = {};
    newRound();
    orders.value = Object.fromEntries([...battle.value.units.keys()].map((uid) => [uid, IDLE]));
    touch();
    return [];
  }

  /** Build the battle and start fighting it now, each unit where the admin placed it; returns the problems. */
  function start(): string[] {
    return build('battle');
  }

  /**
   * Admin: open round 0, the deployment: each unit starts drawn up in its side's zone, and the players place their
   * own. Returns the problems (none: opened).
   */
  function openDeployment(): string[] {
    const problems = setupProblems();
    for (const side of [0, 1] as const) {
      if (!review.value[side].approved) problems.push(`${sides.value[side]}'s army has not been approved.`);
    }
    if (problems.length) return problems;
    positions.value = {}; // drawn up afresh in the zones
    return build('deployment');
  }

  /** Admin: place a side's deployment zone (yards), anywhere on the field: to give one side the heights, say. */
  function setZone(side: 0 | 1, zone: ZoneRect): void {
    const next: [ZoneRect, ZoneRect] = [...zoneRects.value];
    next[side] = { ...zone };
    zoneRects.value = next;
  }

  /** Admin: the zones back to bands along each side's own edge, at the default depth. */
  function resetZones(): void {
    const f = fieldSize.value;
    zoneRects.value = [zoneBand(0, defaultZoneDepth(f), f), zoneBand(1, defaultZoneDepth(f), f)];
  }

  /**
   * Fight the next round with the current orders; returns why it couldn't be fought, or null. Orders carry into
   * the next round, except those that can no longer be carried out (the unit broke or was wiped out, or its
   * target was wiped out).
   */
  function resolve(): string | null {
    if (modeSignal.value === 'player') return 'Rounds are fought in admin mode.';
    if (!(duration.value > 0)) return 'The round length must be more than 0 minutes.';
    const b = battle.value!;
    try {
      b.resolveRound(duration.value, orders.value, recordEvents.value, modifiers.value);
    } catch (error) {
      return (error as Error).message;
    }
    newRound();
    orders.value = Object.fromEntries(Object.entries(orders.value).map(([uid, o]) => {
      // hold and rally have no target; a rally is for one round
      const keep = o.target !== null && b.units.get(uid)!.active && b.units.get(o.target)!.size > 0;
      return [uid, keep ? o : IDLE];
    }));
    dispatchRound.value = b.round;
    touch();
    setTab('dispatches');
    return null;
  }

  /** The battle state file to download: everything needed to resume it. */
  function download(): { name: string; text: string } {
    const b = battle.value!;
    const when = b.finished ? 'finished' : `round-${b.round}`;
    return { name: `battle-${b.seed}-${when}.json`, text: b.toJson(2) };
  }

  /** Admin: the setup file, to carry on setting up later. */
  function setupDownload(): { name: string; text: string } {
    const setup: Setup & { format: string; version: number } = {
      format: SETUP_FORMAT, version: SETUP_VERSION, name: battleName.value, sides: [...sides.value],
      seed: seedSignal.value, ground: groundSpec.value === null ? null : { ...groundSpec.value }, round_length: duration.value,
      rounds_planned: roundsPlanned.value, start_clock: startClock.value, zones: structuredClone(zoneRects.value),
      field: { ...fieldSize.value },
      units: structuredClone(units.value), review: structuredClone(review.value),
    };
    const name = battleName.value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'battle';
    return { name: `setup-${name}.json`, text: JSON.stringify(setup, null, 2) };
  }

  /** Carry on setting up from a setup file (any battle open is dropped). */
  function openSetup(setup: Setup): void {
    battleName.value = setup.name;
    sides.value = setup.sides;
    seedSignal.value = setup.seed;
    groundSpec.value = setup.ground;
    duration.value = setup.round_length;
    roundsPlanned.value = setup.rounds_planned;
    startClock.value = setup.start_clock;
    fieldSize.value = setup.field;
    mapView.value = null;
    zoneRects.value = setup.zones;
    units.value = setup.units;
    review.value = setup.review;
    positions.value = {};
    playerFileInfo.value = null;
    reset();
  }

  /** Open a saved battle or a setup file; returns what is wrong with it, or null. */
  function open(text: string): string | null {
    let b: Battle;
    let file: { side: 0 | 1; tag: string } | null = null;
    try {
      const data = JSON.parse(text);
      if (data?.format === SETUP_FORMAT) {
        if (modeSignal.value === 'player') return 'This is the admin\'s setup file; open your player file instead.';
        openSetup(readSetup(data));
        return null;
      }
      if (data?.format === PLAYER_FORMAT) {
        if (modeSignal.value === 'admin') {
          return `This is the ${data.state.meta.sides[data.side]} player's file; open the full battle file instead.`;
        }
        if (data.version !== PLAYER_VERSION) {
          return `Unsupported player file version ${data.version} (expected ${PLAYER_VERSION}).`;
        }
        file = { side: data.side, tag: data.tag };
        b = Battle.fromDict(data.state);
      } else {
        b = Battle.fromDict(data);
      }
    } catch (error) {
      return error instanceof SyntaxError ? `This file is not valid JSON: ${error.message}` : (error as Error).message;
    }
    const data = b.toDict();
    const named = b.meta.sides;
    sides.value = Array.isArray(named) && named.length === 2 ? [String(named[0]), String(named[1])] : ['Side 0', 'Side 1'];
    if (b.seed !== null) seedSignal.value = b.seed;
    units.value = data.units.map((u) => ({
      id: u.id, name: u.name, side: u.side as 0 | 1, type: u.type as UnitType | null, subtype: u.subtype,
      size: u.initial_size, stats: u.initial_stats, guns: u.guns === undefined ? null : u.guns + u.guns_lost,
      org: { ...u.org }, // toDict always writes it
    }));
    battle.value = b;
    // the spec the ground was generated from, if it says so
    const m = (b.terrain?.meta ?? {}) as Partial<GroundSpec>;
    const spec = { type: m.type, relief: m.relief, cover: m.cover, water: m.water, settlement: m.settlement, roads: m.roads ?? 'none' } as GroundSpec;
    groundSpec.value = groundProblem(spec) === null ? spec : null;
    mapRound.value = null;
    newRound();
    playerFileInfo.value = file;
    mapView.value = null; // the whole of its field
    selectedGroup.value = null;
    groupOrdered.value = {};
    // a new file from the admin opens on what happened in the last round
    dispatchRound.value = b.history.length ? b.history.length : null;
    guesses.value = {};
    if (file !== null) playerSide.value = file.side;
    orders.value = Object.fromEntries([...b.units.keys()].map((uid) => [uid, IDLE]));
    touch();
    if (b.finished) atNightfall();
    else if (dispatchRound.value !== null) setTab('dispatches');
    return null;
  }

  /** The battle's end opens on its result, the sidebar widened for this page (not saved: a viewer's choice stays). */
  function atNightfall(): void {
    setTab('result');
    sidebarWide.value = true;
  }

  const deploying = () => battle.value!.plan.phase === 'deployment';
  /** The round an orders file is for: 0 while deploying (places only), else the next to be fought. */
  const nextRound = () => (deploying() ? 0 : battle.value!.round + 1);

  /**
   * Player mode: the orders file for the admin: this side's orders for the next round, and where its units stand.
   * While deploying (round 0) it holds only where they stand.
   */
  function planDownload(): { name: string; text: string } {
    const b = battle.value!;
    const side = playerSide.value;
    const own = [...b.units.values()].filter((u) => u.side === side);
    const place = (uid: string) => {
      const { x, y, facing } = mapUnits.value.find((m) => m.uid === uid)!;
      return { x, y, facing };
    };
    const plan = {
      format: PLAN_FORMAT, version: PLAN_VERSION,
      battle: {
        seed: b.seed, round: nextRound(), time: b.time, tag: playerFileInfo.value?.tag ?? battleTag(b.toDict()),
      },
      side, side_name: sides.value[side],
      orders: deploying() ? {} : Object.fromEntries(actingUnits.value.filter((u) => u.side === side)
        .map((u) => [u.uid, orderForFile(orders.value[u.uid])])),
      positions: Object.fromEntries(own.map((u) => [u.uid, place(u.uid)])),
    };
    const name = deploying() ? `deployment-${b.seed}-${sides.value[side]}.json`
      : `orders-${b.seed}-round-${b.round + 1}-${sides.value[side]}.json`;
    return { name, text: JSON.stringify(plan, null, 2) };
  }

  /** Admin: the player file for one side: the battle as that side sees it, for planning their next orders. */
  function playerFileDownload(side: 0 | 1): { name: string; text: string } {
    const b = battle.value!;
    return {
      name: `player-${b.seed}-round-${nextRound()}-${sides.value[side]}.json`,
      text: JSON.stringify(playerFile(b.toDict(), side), null, 2),
    };
  }

  /**
   * Player: guess an enemy unit's men and stats (from a player file, they are unknown). The guess replaces them in
   * the battle being planned on, so the preview and the estimate use it. Returns what is wrong, or null.
   */
  function setGuess(uid: string, change: Partial<{ size: number; stats: string }>): string | null {
    const b = battle.value!;
    const unit = b.units.get(uid)!;
    const next = { ...(guesses.value[uid] ?? { size: unit.size, stats: unit.regiment.stats.join('/') }), ...change };
    if (!wholeAtLeast(next.size, 1)) return 'Men must be a whole number, 1 or more.';
    let stats;
    try {
      stats = parseStats(next.stats);
    } catch (error) {
      return (error as Error).message;
    }
    const broken = unit.morale.broken;
    unit.regiment.updateSize(next.size);
    unit.regiment.setFrontSize(next.size);
    unit.regiment.updateStats(next.stats);
    unit.morale = new MoraleState(next.size, stats[0], stats[1], b.params.morale);
    if (broken) unit.morale.forceBreak();
    unit.regiment.rawMorale = unit.morale.morale;
    guesses.value = { ...guesses.value, [uid]: next };
    touch();
    return null;
  }

  /** What is wrong with an orders file for this battle's next round, or null. */
  function planProblem(plan: Record<string, unknown>, taken: Set<string>): string | null {
    const b = battle.value!;
    if (plan.format !== PLAN_FORMAT) return 'not an orders file.';
    if (plan.version !== PLAN_VERSION) return `unsupported orders file version ${plan.version} (expected ${PLAN_VERSION}).`;
    const meta = plan.battle as { seed: number; round: number; tag?: string };
    if (meta.seed !== b.seed) return `these orders are for another battle (seed ${meta.seed}, this one ${b.seed}).`;
    if (meta.round !== nextRound()) {
      return deploying() ? `these orders are for round ${meta.round}; the armies are still deploying (round 0).`
        : `these orders are for round ${meta.round}; the next round is ${b.round + 1}.`;
    }
    if (deploying() && Object.keys(plan.orders as object).length) return 'a deployment gives no orders, only places.';
    // a file written by hand may have no tag
    if (meta.tag !== undefined && meta.tag !== battleTag(b.toDict())) {
      return 'these orders were made from an older copy of the battle; send the player the latest.';
    }
    const named = [...Object.keys(plan.orders as object), ...Object.keys((plan.positions ?? {}) as object)];
    for (const uid of named) {
      const unit = b.units.get(uid);
      if (unit === undefined) return `the orders name an unknown unit ${uid}.`;
      if (unit.side !== plan.side) return `${uid} is not on ${sides.value[plan.side as number]}'s side.`;
    }
    const twice = Object.keys(plan.orders as object).find((uid) => taken.has(uid));
    return twice === undefined ? null : `${twice} has orders in two files.`;
  }

  /** Admin: load players' orders files; their orders merge in and their moves apply. Returns the problems. */
  function loadPlans(files: { name: string; text: string }[]): string[] {
    const problems: string[] = [];
    const taken = new Set<string>();
    const merged = { ...orders.value };
    for (const file of files) {
      let plan: Record<string, unknown>;
      try {
        plan = JSON.parse(file.text);
      } catch (error) {
        problems.push(`${file.name}: not valid JSON (${(error as Error).message}).`);
        continue;
      }
      const problem = planProblem(plan, taken);
      if (problem !== null) {
        problems.push(`${file.name}: ${problem}`);
        continue;
      }
      // a side's file replaces any loaded before for that side
      const side = plan.side as 0 | 1;
      const sources = Object.fromEntries(Object.entries(orderSources.value)
        .filter(([uid]) => battle.value!.units.get(uid)!.side !== side));
      for (const [uid, order] of Object.entries(plan.orders as Record<string, OrderInput>)) {
        merged[uid] = makeOrder(order);
        taken.add(uid);
        sources[uid] = file.name;
      }
      orderSources.value = sources;
      plansLoaded.value = { ...plansLoaded.value, [side]: file.name };
      // a move without a facing (as written by hand) keeps the unit's facing
      const moves = (plan.positions ?? {}) as Record<string, Point & { facing?: number }>;
      for (const [uid, place] of Object.entries(moves)) {
        const unit = battle.value!.units.get(uid)!;
        unit.regiment.position = onOpenGround({ ...clampToField(place, field.value), facing: place.facing ?? facingOf(unit) });
      }
    }
    orders.value = merged;
    touch();
    return problems;
  }

  /** Put a unit in a new place: before the battle, or between rounds; not once it is over, nor while replaying. */
  function placeUnit(uid: string, place: Place): void {
    const b = battle.value;
    if (mapRound.value !== null) return;
    if (b === null) {
      positions.value = { ...positions.value, [uid]: place };
    } else if (!b.finished) {
      b.units.get(uid)!.regiment.position = onOpenGround(place);
      touch();
    }
  }

  const mapUnit = (uid: string) => mapUnits.value.find((u) => u.uid === uid)!;

  /** Move a unit on the map (kept on the field), facing the same way. */
  function moveUnit(uid: string, point: Point): void {
    placeUnit(uid, { ...clampToField(point, field.value), facing: mapUnit(uid).facing });
  }

  /** Turn a unit to face a compass bearing (degrees clockwise from the top of the map), where it stands. */
  function faceUnit(uid: string, facing: number): void {
    const { x, y } = mapUnit(uid);
    placeUnit(uid, { x, y, facing: turned(facing, 0) });
  }

  /** Deploying: does this unit stand outside its side's zone? */
  function outsideZone(uid: string): boolean {
    const b = battle.value;
    return b !== null && b.plan.phase === 'deployment' && !b.inZone(uid);
  }

  /** Deploying: does this unit stand in a lake or a deep river (where it may not deploy)? */
  function inWater(uid: string): boolean {
    const b = battle.value;
    return b !== null && b.plan.phase === 'deployment' && b.waterAt(uid) !== null;
  }

  /** Admin: end the deployment and open round 1; returns what stops it (units outside their zone), or null. */
  function openBattle(): string | null {
    try {
      battle.value!.openBattle();
    } catch (error) {
      return (error as Error).message;
    }
    newRound();
    touch();
    return null;
  }

  /** End the battle: settle killed, wounded and prisoners; `holder` 'auto' lets the engine decide the field. */
  function finish(holder: FieldHolder): void {
    battle.value!.finish(holder);
    touch();
    atNightfall();
  }

  /** Back to editing the armies (the battle is dropped). */
  function reset(): void {
    battle.value = null;
    dispatchRound.value = null;
    mapRound.value = null;
    newRound();
    touch();
  }

  return {
    groupMembers, moveGroup, formGroup,
    mapGroups, setMapGroups, selectedGroup, selectGroup, unitsOfGroup, enemyBrigades, orderGroup, changedByHand,
    groupOrdered,
    field, fieldSize, setField, view, zoomMap, panMap, centreMap, fitMap,
    dispatchRound, dispatchOf, phase, sidebarTab, setTab, sidebarWide, setWide,
    battleName, startClock, roundsPlanned, zoneRects, zones, setZone, resetZones, draftProblems, setupProblems, unitProblem,
    review, sideProblems, approve, dropUnreadLines, setReviewNote, sendBack, outsideZone, inWater, openBattle,
    openDeployment, setupDownload,
    units, sides, seed: seedSignal, battle, revision, orderOfBattle: orderOfBattleView,
    orders, duration, recordEvents, actingUnits, preview, history, resolve, summary, finish, download, open,
    mapUnits, orderArrows, moveUnit, faceUnit, mapRound, replayRounds, aiming, targetChoice, actionsFor, clickUnit,
    chooseAction, cancelTargeting, mode: modeSignal, playerSide, effectiveOrders, isAssumed, resetAssumption,
    estimate, runEstimate, planDownload, loadPlans, playerFileDownload, playerFileInfo, hiddenSide, fogSide, guesses, setGuess,
    modifiers, setModifier, plansLoaded, orderSources, withoutOrders, canRally, sideModifiers, setSideModifier, rangeOf,
    layers, setLayer, focusedUnit, selectUnit, arcOf, groundSpec, terrain, seenNow, lastSeenRound,
    addUnit, updateUnit, removeUnit, clearUnits, armyDownload, loadArmy, renameSide, newSeed, start, reset, touch, targetsFor, setOrder,
  };
}

export type Store = ReturnType<typeof createStore>;
