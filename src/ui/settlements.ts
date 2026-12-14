/**
 * Settlements (Phase E, E4): farmsteads with their fenced fields, and a village or a town. Saved as `settlements`,
 * `buildings`, `fence` and `wall` lines and built-up ground cells (engine/terrain.ts). Farms take gentle, open, dry
 * ground near water, spaced apart; a village is buildings along two crossing streets; a town is built-up ground with
 * a few landmarks; each farm's land is cut into fields, fenced on most sides, walled on rocky or broken ground.
 * Rotations use the engine's own trig, so a seed gives the same ground everywhere.
 */

import { cosDeg, sinDeg } from '../engine/trig';
import {
  type BuildingData, type FieldSize, heightOn, type HeightsData, type LineData, type Point2, type Rng, type SettlementData,
  slopeOn,
} from '../engine';
import { nameFor, type Names, nearest } from './landforms';

/** What settlements are placed on: the field, its heights, its ground cells (changed in place) and its lines. */
export interface Land {
  field: FieldSize;
  heights: HeightsData;
  cell: number;
  columns: number;
  rows: number;
  ground: string[]; // one letter per ground cell, row by row
  river: LineData | null;
  streams: LineData[];
  cliffs: LineData[];
}

/** Settings for settlements (`terrain` in defaults.json). */
export interface SettlementSettings {
  farms_per_km2: [number, number];
  farm_spacing: number;
  farm_buildings: [number, number];
  farmyard: [number, number];
  field_size: [number, number];
  field_fenced: number;
  wall_share: number;
  village_buildings: [number, number];
  village_size: number;
  town_size: [number, number];
  town_landmarks: [number, number];
  second_centre_km2: number;
  site_max_slope: number;
}

export interface Settled {
  settlements: SettlementData[];
  buildings: BuildingData[];
  fences: LineData[];
}

const SQ_YD_PER_KM2 = 1 / 0.83612736e-6;
const MARGIN = 50; // yards: nothing is built right on the field's edge

const cellOf = (land: Land, p: Point2): number => {
  const c = Math.min(land.columns - 1, Math.max(0, Math.floor(p[0] / land.cell)));
  const r = Math.min(land.rows - 1, Math.max(0, Math.floor(p[1] / land.cell)));
  return r * land.columns + c;
};

export const groundOfPoint = (land: Land, p: Point2): string => land.ground[cellOf(land, p)];

/** A point `along` yards towards `facing` (compass degrees) and `across` yards to its right, from `at`. */
export function turn(at: Point2, facing: number, along: number, across: number): Point2 {
  const [s, c] = [sinDeg(facing), cosDeg(facing)];
  return [at[0] + along * s + across * c, at[1] - along * c + across * s];
}

/** Is there water (a lake, the river), a cliff, or built-up ground at p, or is it off the field's inner margin? */
export function blocked(land: Land, p: Point2): boolean {
  const { width, height } = land.field;
  if (p[0] < MARGIN || p[1] < MARGIN || p[0] > width - MARGIN || p[1] > height - MARGIN) return true;
  const g = groundOfPoint(land, p);
  if (g === 'l' || g === 'b') return true;
  if (land.river !== null && nearest(land.river.points, p).d <= land.river.width! / 2 + 30) return true;
  return land.cliffs.some((c) => nearest(c.points, p).d <= 30);
}

/**
 * How good a place p is to build (null: no good at all): gentle, dry, clear of cliffs, with some open ground about it;
 * better the more open ground and the nearer a stream or the river (water for the farm).
 */
export function siteScore(land: Land, p: Point2, maxSlope: number): number | null {
  if (blocked(land, p) || slopeOn(land.heights, p[0], p[1]) > maxSlope) return null;
  if (land.streams.some((s) => nearest(s.points, p).d <= 20)) return null;
  let open = 0;
  for (const dx of [-40, 0, 40]) for (const dy of [-40, 0, 40]) if (groundOfPoint(land, [p[0] + dx, p[1] + dy]) === 'o') open += 1;
  if (open < 3) return null; // deep in the woods: a farm needs a clearing
  const water = [...land.streams, ...(land.river === null ? [] : [land.river])];
  const near = water.some((w) => nearest(w.points, p).d <= 250) ? 0.3 : 0;
  return open / 9 + near - slopeOn(land.heights, p[0], p[1]);
}

/** Candidate places on a 40 yd lattice, best first (scores lightly shuffled by the seed), with their scores. */
export function candidates(land: Land, maxSlope: number, rng: Rng): { at: Point2; score: number }[] {
  const out: { at: Point2; score: number }[] = [];
  for (let y = MARGIN; y <= land.field.height - MARGIN; y += 40) {
    for (let x = MARGIN; x <= land.field.width - MARGIN; x += 40) {
      const score = siteScore(land, [x, y], maxSlope);
      if (score !== null) out.push({ at: [x, y], score: score + rng.random() * 0.2 });
    }
  }
  // a stable sort: equal scores keep the lattice's order, so the order is the same every time
  return out.sort((a, b) => b.score - a.score);
}

const dist = (a: Point2, b: Point2): number => Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2);

/** Each ground cell within `r` yards of `at` (by its centre) that `keep` says yes to, set to `to`. */
function paint(land: Land, at: Point2, r: number, to: string, keep: (g: string) => boolean): void {
  const span = (v: number, n: number) => [Math.max(0, Math.floor((v - r) / land.cell)), Math.min(n - 1, Math.floor((v + r) / land.cell))];
  const [c0, c1] = span(at[0], land.columns);
  const [r0, r1] = span(at[1], land.rows);
  for (let row = r0; row <= r1; row++) {
    for (let col = c0; col <= c1; col++) {
      const p: Point2 = [(col + 0.5) * land.cell, (row + 0.5) * land.cell];
      const i = row * land.columns + col;
      if (dist(p, at) <= r && keep(land.ground[i])) land.ground[i] = to;
    }
  }
}

interface Ctx {
  land: Land;
  s: SettlementSettings;
  rng: Rng;
  names: Names;
  surnames: string[];
  buildings: BuildingData[];
}

const between = (rng: Rng, lo: number, hi: number) => lo + (hi - lo) * rng.random();

function building(ctx: Ctx, b: Omit<BuildingData, 'id'>): BuildingData {
  const made = { id: `b-${ctx.buildings.length + 1}`, ...b } as BuildingData;
  ctx.buildings.push(made);
  return made;
}

/** Two streets crossing at `at`, `length` yards each, at a random bearing and roughly square to each other. */
function streetsAt(at: Point2, length: number, rng: Rng): { bearing: number; line: Point2[] }[] {
  const a = Math.floor(between(rng, 0, 180));
  const b = (a + 90 + Math.floor(between(rng, -20, 20))) % 360;
  return [a, b].map((f) => ({ bearing: f, line: [turn(at, f, -length / 2, 0), turn(at, f, length / 2, 0)] }));
}

/**
 * A village: buildings along both sides of its two streets, the nearest the crossroads first, facing the street; a
 * church near the middle, a mill by a stream if one runs close.
 */
function village(ctx: Ctx, id: string, at: Point2): SettlementData {
  const { land, s, rng } = ctx;
  const streets = streetsAt(at, s.village_size, rng);
  const spots: { p: Point2; facing: number; d: number }[] = [];
  for (const { bearing } of streets) {
    for (let along = -s.village_size / 2; along <= s.village_size / 2; along += between(rng, 15, 25)) {
      if (Math.abs(along) < 15) continue; // the crossroads itself
      for (const side of [-1, 1]) {
        const p = turn(at, bearing, along, side * 15);
        // facing the street: towards it, across
        const facing = (bearing + (side > 0 ? 270 : 90)) % 360;
        if (!blocked(land, p)) spots.push({ p, facing, d: Math.abs(along) });
      }
    }
  }
  spots.sort((x, y) => x.d - y.d); // stable: equally near spots keep the order they were found in
  const count = Math.floor(between(rng, s.village_buildings[0], s.village_buildings[1] + 1));
  spots.slice(0, count).forEach((spot, k) => {
    building(ctx, { at: spot.p, width: k === 0 ? 16 : 10, depth: k === 0 ? 10 : 8, facing: Math.floor(spot.facing),
      kind: k === 0 ? 'church' : 'house', settlement: id });
  });
  const stream = land.streams.find((w) => nearest(w.points, at).d <= s.village_size);
  if (stream !== undefined) {
    const near = closestPoint(stream.points, at);
    building(ctx, { at: turn(near, 0, 15, 0), width: 12, depth: 10, facing: 0, kind: 'mill', settlement: id });
  }
  const name = nameFor('village', ctx.names, ctx.surnames, rng) ?? 'The Village';
  return { id, name, kind: 'village', at, streets: streets.map((st) => st.line) };
}

/**
 * A town: built-up ground from a few overlapping circles (on land only), its streets through the middle, and its
 * landmarks: a church, a seminary on the highest ground at its edge, a mill by the water (or a court house), another
 * church.
 */
function town(ctx: Ctx, id: string, at: Point2): SettlementData {
  const { land, s, rng } = ctx;
  const size = between(rng, ...s.town_size);
  const circles = Math.floor(between(rng, 3, 6));
  for (let k = 0; k < circles; k++) {
    const c = turn(at, Math.floor(between(rng, 0, 360)), between(rng, 0, size * 0.2), 0);
    paint(land, c, between(rng, size * 0.25, size * 0.35), 'b', (g) => g !== 'l');
  }
  // no town in the river: its cells within the river's width stay as they were (open)
  if (land.river !== null) {
    for (let i = 0; i < land.ground.length; i++) {
      const p: Point2 = [((i % land.columns) + 0.5) * land.cell, (Math.floor(i / land.columns) + 0.5) * land.cell];
      if (land.ground[i] === 'b' && nearest(land.river.points, p).d <= land.river.width! / 2 + 10) land.ground[i] = 'o';
    }
  }
  const streets = streetsAt(at, size * 1.2, rng);
  const ring = Array.from({ length: 12 }, (_, k) => turn(at, k * 30, size * 0.45, 0)).filter((p) => !blocked(land, p) || groundOfPoint(land, p) === 'b');
  const h = (p: Point2) => heightOn(land.heights, p[0], p[1]);
  const high = ring.length === 0 ? at : ring.reduce((best, p) => (h(p) > h(best) ? p : best));
  const water = [...land.streams, ...(land.river === null ? [] : [land.river])].find((w) => nearest(w.points, at).d <= size);
  const landmarks: Omit<BuildingData, 'id'>[] = [
    { at: turn(at, 45, 25, 0), width: 18, depth: 12, facing: 0, kind: 'church', settlement: id },
    { at: high, width: 30, depth: 20, facing: 0, kind: 'other', name: 'Seminary', settlement: id },
    water === undefined
      ? { at: turn(at, 225, 30, 0), width: 16, depth: 16, facing: 0, kind: 'other', name: 'Court House', settlement: id }
      : { at: closestPoint(water.points, at), width: 12, depth: 10, facing: 0, kind: 'mill', settlement: id },
    { at: turn(at, 135, size * 0.25, 0), width: 16, depth: 10, facing: 90, kind: 'church', settlement: id },
  ];
  const count = Math.floor(between(rng, s.town_landmarks[0], s.town_landmarks[1] + 1));
  for (const l of landmarks.slice(0, count)) building(ctx, l);
  const name = nameFor('town', ctx.names, ctx.surnames, rng) ?? 'The Town';
  return { id, name, kind: 'town', at, streets: streets.map((st) => st.line) };
}

const closestPoint = (points: Point2[], p: Point2): Point2 =>
  points.reduce((best, q) => (dist(q, p) < dist(best, p) ? q : best));

/** A farm's buildings in its own frame: [along its facing, across to its right, width, depth, kind]. */
const FARM_PLAN: [number, number, number, number, BuildingData['kind']][] = [
  [0, 0, 12, 8, 'house'], [-25, 12, 20, 12, 'barn'], [-8, -16, 6, 6, 'other'], [12, -14, 6, 6, 'other'],
  [-30, -14, 6, 6, 'other'],
];

/** A farmstead: its buildings around a yard, the yard fenced (walled on rocky ground), woods cleared from it. */
function farm(ctx: Ctx, id: string, at: Point2, n: number, walls: boolean): { settlement: SettlementData; yard: LineData; facing: number } {
  const { land, s, rng } = ctx;
  const facing = Math.floor(between(rng, 0, 360));
  const count = Math.floor(between(rng, s.farm_buildings[0], s.farm_buildings[1] + 1));
  for (const [along, across, width, depth, kind] of FARM_PLAN.slice(0, count)) {
    building(ctx, { at: turn(at, facing, along, across), width, depth, facing, kind, settlement: id });
  }
  const half = between(rng, ...s.farmyard) / 2;
  paint(land, at, half * 1.2, 'o', (g) => g === 'f' || g === 'r');
  const corners: Point2[] = [[half, -half], [half, half], [-half, half], [-half, -half], [half, -half]]
    .map(([a, c]) => turn(at, facing, a - 10, c));
  const name = nameFor('farm', ctx.names, ctx.surnames, rng) ?? `Farm ${n}`;
  return { settlement: { id, name, kind: 'farm', at }, yard: { id: `yard-${n}`, kind: walls ? 'wall' : 'fence', points: corners }, facing };
}

/** Does the segment a–b cross the river or a cliff, or pass over a lake or built-up ground? */
function fenceBlocked(land: Land, a: Point2, b: Point2): boolean {
  const len = dist(a, b);
  for (let t = 0; t <= len; t += 10) {
    const p: Point2 = [a[0] + ((b[0] - a[0]) * t) / len, a[1] + ((b[1] - a[1]) * t) / len];
    if (blocked(land, p)) return true;
  }
  return false;
}

/**
 * The fields of each farm: its land (nearer it than any other farm, within 3/4 of the spacing) cut into a grid of
 * fields in its own frame; the edges of mostly open fields fenced at `field_fenced`, never across water, cliffs or a
 * town; edges along one grid line joined into one fence. Walls on rocky ground, on broken relief, or now and then.
 */
function fieldFences(ctx: Ctx, farms: { at: Point2; facing: number }[], broken: boolean): LineData[] {
  const { land, s, rng } = ctx;
  const reach = s.farm_spacing * 0.75;
  const lines: LineData[] = [];
  farms.forEach((f, n) => {
    const size = between(rng, ...s.field_size);
    const k = Math.ceil(reach / size);
    const point = (i: number, j: number) => turn(f.at, f.facing, i * size, j * size);
    const mine = (p: Point2) => dist(p, f.at) <= reach && farms.every((o) => dist(p, f.at) <= dist(p, o.at));
    const open = (i: number, j: number) => {
      const c = point(i + 0.5, j + 0.5);
      if (!mine(c)) return false;
      let land2 = 0;
      for (const a of [0.2, 0.5, 0.8]) {
        for (const b of [0.2, 0.5, 0.8]) {
          const p = point(i + a, j + b);
          if (!blocked(land, p) && (groundOfPoint(land, p) === 'o' || groundOfPoint(land, p) === 'r')) land2 += 1;
        }
      }
      return land2 >= 6;
    };
    // each grid line of the farm's fields, along i (constant j) and along j (constant i), as runs of fenced edges
    for (const dir of [0, 1]) {
      for (let line = -k; line <= k + 1; line++) {
        let run: Point2[] = [];
        const flush = () => {
          if (run.length >= 2) {
            const rough = run.filter((p) => groundOfPoint(land, p) === 'r').length / run.length;
            const wall = rough >= 0.3 || rng.random() < (broken ? s.wall_share * 2 : s.wall_share * 0.6);
            lines.push({ id: `field-${n + 1}-${lines.length + 1}`, kind: wall ? 'wall' : 'fence', points: [run[0], run[run.length - 1]] });
          }
          run = [];
        };
        for (let step = -k; step <= k; step++) {
          // the edge between field (step, line - 1) and (step, line), or its transpose
          const [i, j] = dir === 0 ? [step, line] : [line, step];
          const either = dir === 0 ? open(i, j) || open(i, j - 1) : open(i, j) || open(i - 1, j);
          const a = point(i, j);
          const b = dir === 0 ? point(i + 1, j) : point(i, j + 1);
          if (either && rng.random() < s.field_fenced && !fenceBlocked(land, a, b)) {
            if (run.length === 0) run.push(a);
            run.push(b);
          } else {
            flush();
          }
        }
        flush();
      }
    }
  });
  return lines;
}

/**
 * The settlements for a field: a village or town (two towns' worth on a very large town field), farms at the best
 * places left (`farms_per_km2` of the field, times the type's `farmFactor`), and their fields' fences.
 */
export function settle(land: Land, kind: { farms: boolean; centre: string | null }, s: SettlementSettings,
  names: Names, surnames: string[], rng: Rng, opts: { farmFactor: number; broken: boolean; byRiver: number | null }): Settled {
  const ctx: Ctx = { land, s, rng, names, surnames, buildings: [] };
  const settlements: SettlementData[] = [];
  const fences: LineData[] = [];
  const km2 = (land.field.width * land.field.height) / SQ_YD_PER_KM2;
  const places = candidates(land, s.site_max_slope, rng);
  if (kind.centre !== null) {
    const { width: W, height: H } = land.field;
    const middle = (p: Point2) => p[0] > 0.2 * W && p[0] < 0.8 * W && p[1] > H / 3 && p[1] < (2 * H) / 3;
    // by the river (on river bluffs): within 300 yd of it, on the bluff's side if it can be
    const byRiver = (p: Point2) => {
      const n = nearest(land.river!.points, p);
      return n.d <= 300 && (opts.byRiver === 0 || n.side === opts.byRiver);
    };
    const fits = opts.byRiver !== null && land.river !== null ? byRiver : middle;
    const first = places.find((p) => fits(p.at));
    if (first !== undefined) {
      const id = `${kind.centre}-1`;
      settlements.push(kind.centre === 'town' ? town(ctx, id, first.at) : village(ctx, id, first.at));
      // a very large town field gets a village too, well away from the town
      const second = km2 > s.second_centre_km2 && kind.centre === 'town'
        ? places.find((p) => dist(p.at, first.at) >= 1500 && !blocked(land, p.at)) : undefined;
      if (second !== undefined) settlements.push(village(ctx, 'village-2', second.at));
    }
  }
  if (kind.farms) {
    const want = Math.round(between(rng, ...s.farms_per_km2) * km2 * opts.farmFactor);
    const farms: { at: Point2; facing: number }[] = [];
    const clear = (p: Point2) => settlements.every((o) => dist(o.at, p) >= s.farm_spacing + (o.kind === 'town' ? 400 : 150))
      && farms.every((o) => dist(o.at, p) >= s.farm_spacing);
    for (const place of places) {
      if (farms.length >= want) break;
      if (!clear(place.at) || blocked(land, place.at)) continue;
      const rocky = groundOfPoint(land, place.at) === 'r' || opts.broken;
      const made = farm(ctx, `farm-${farms.length + 1}`, place.at, farms.length + 1, rocky && rng.random() < 0.5);
      settlements.push(made.settlement);
      fences.push(made.yard);
      farms.push({ at: place.at, facing: made.facing });
    }
    fences.push(...fieldFences(ctx, farms, opts.broken));
  }
  return { settlements, buildings: ctx.buildings, fences: fences.map((f, k) => ({ ...f, id: `${f.kind}-${k + 1}` })) };
}
