/**
 * Roads and railways (Phase E, E5). Saved as `road` and `railway` lines, with `crossings` where they meet water
 * (engine/terrain.ts). Roads are routed over the ground at least cost (a gentle grade, open ground, no lakes, cliffs
 * or buildings; deep water only at a bridge), through roads from edge to edge along a village's or town's streets,
 * and farm lanes from each farm to the nearest road or the field's edge (fording, never bridging). A railway is the
 * straightest, least-dug line across the field: its bed never steeper than `railway_max_grade`, so it runs in cuts
 * through rises and on embankments across hollows. Fences a road or railway crosses get a gate.
 * Only + − × ÷ and sqrt: a seed gives the same ground in every browser.
 */

import {
  type BuildingData, cosDeg, type CrossingData, heightOn, type LineData, type Point2, PROFILES, type Rng, type SettlementData,
  sinDeg,
} from '../engine';
import { Heap, nameFor, type Names, nearest } from './landforms';
import { groundOfPoint, type Land } from './settlements';
import { resample, smooth } from './water';

/** Settings for roads and railways (`terrain` in defaults.json). */
export interface RoadSettings {
  road_cell: number;
  road_ground_cost: Record<string, number>;
  road_grade_cost: number;
  bridge_cost: number;
  ford_cost: number;
  road_simplify: number;
  road_area: number;
  railway_segment: number;
  railway_max_grade: number;
  railway_profile_min: number;
  railway_smooth: number;
  railway_tries: number;
  railway_bridge_cost: number;
  railway_unfinished: number;
  fence_gap: number;
}

/** A setting of the roads dial: farm lanes or not, how many through roads (on the default field), a railway or not. */
export interface RoadKind {
  lanes: boolean;
  through: [number, number];
  railway: boolean;
}

type Profile = (typeof PROFILES)[number];

const dist = (a: Point2, b: Point2): number => Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2);
const between = (rng: Rng, lo: number, hi: number) => lo + (hi - lo) * rng.random();
/** To a tenth of a yard: as fine as the map needs, and a smaller state file. */
const tenth = (p: Point2): Point2 => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10];

/**
 * A railway's bed along samples of the ground `spacing` yards apart: close to the ground (lightly smoothed) but never
 * rising more than `maxGrade` per yard, and each segment's profile: a cut where the ground stands `minDiff` yards or
 * more above the bed, an embankment where it lies that far below, else level.
 */
export function bedProfile(ground: number[], spacing: number, maxGrade: number, minDiff: number, half = 0):
  { bed: number[]; profile: Profile[] } {
  const n = ground.length;
  const smoothed = ground.map((_, i) => {
    const from = Math.max(0, i - half);
    const to = Math.min(n - 1, i + half);
    let sum = 0;
    for (let j = from; j <= to; j++) sum += ground[j];
    return sum / (to - from + 1);
  });
  const step = maxGrade * spacing;
  const clamp = (v: number, to: number) => Math.max(to - step, Math.min(to + step, v));
  // a pass each way leaves no step steeper than the grade; both orders averaged, so neither end leads
  const pass = (forwardFirst: boolean) => {
    const b = [...smoothed];
    const order = (fwd: boolean) => {
      if (fwd) for (let i = 1; i < n; i++) b[i] = clamp(b[i], b[i - 1]);
      else for (let i = n - 2; i >= 0; i--) b[i] = clamp(b[i], b[i + 1]);
    };
    order(forwardFirst);
    order(!forwardFirst);
    return b;
  };
  const [f, r] = [pass(true), pass(false)];
  const bed = f.map((v, i) => (v + r[i]) / 2);
  const profile: Profile[] = [];
  for (let k = 0; k + 1 < n; k++) {
    const d = (bed[k] + bed[k + 1]) / 2 - (ground[k] + ground[k + 1]) / 2;
    profile.push(d >= minDiff ? 'embankment' : d <= -minDiff ? 'cut' : 'level');
  }
  return { bed, profile };
}

/** The nearest point to p on the segment a–b. */
function onSegment(p: Point2, a: Point2, b: Point2): Point2 {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return [a[0] + t * dx, a[1] + t * dy];
}

/** Yards from p to the segment a–b. */
const toSegment = (p: Point2, a: Point2, b: Point2): number => dist(p, onSegment(p, a, b));

/**
 * A line with the points it can do without dropped (Douglas–Peucker): those within `tolerance` yards of the straight
 * way between the points kept, when that way is `clear`.
 */
export function simplify(points: Point2[], tolerance: number, clear: (a: Point2, b: Point2) => boolean): Point2[] {
  const keep = new Array<boolean>(points.length).fill(false);
  keep[0] = true;
  keep[points.length - 1] = true;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [i, j] = stack.pop()!;
    if (j - i < 2) continue;
    let far = -1;
    let worst = -1;
    for (let k = i + 1; k < j; k++) {
      const d = toSegment(points[k], points[i], points[j]);
      if (d > worst) [far, worst] = [k, d];
    }
    if (worst <= tolerance && clear(points[i], points[j])) continue;
    keep[far] = true;
    stack.push([i, far], [far, j]);
  }
  return points.filter((_, k) => keep[k]);
}

/**
 * The field as a coarse grid (`road_cell` yards) for routing: each cell's cost to cross (by its ground and how far
 * it climbs), its water (none, shallow, deep), and whether it is closed (a lake, a cliff, a building).
 */
export class RoadGrid {
  readonly cell: number;
  readonly columns: number;
  readonly rows: number;
  private readonly factor: number[] = [];
  private readonly height: number[] = [];
  /** 0 dry, 1 shallow water, 2 deep. */
  readonly water: number[] = [];
  /** A lake or a cliff: no road, no railway. */
  readonly closed: boolean[] = [];
  private readonly built: boolean[] = [];

  constructor(private readonly land: Land, buildings: BuildingData[], private readonly s: RoadSettings) {
    this.cell = s.road_cell;
    this.columns = Math.ceil(land.field.width / this.cell);
    this.rows = Math.ceil(land.field.height / this.cell);
    const near = this.cell * 0.75; // thick enough that no diagonal step slips past a line
    for (let i = 0; i < this.columns * this.rows; i++) {
      const p = this.centre(i);
      const g = groundOfPoint(land, p);
      this.factor.push(s.road_ground_cost[g] ?? 1); // a lake's cells are closed: its cost is never used
      this.height.push(heightOn(land.heights, p[0], p[1]));
      // any lake in the cell or at its edges closes it: a road between cell centres never clips a shore
      const half = this.cell / 2;
      let lake = false;
      for (const dx of [-half, 0, half]) for (const dy of [-half, 0, half]) if (groundOfPoint(land, [p[0] + dx, p[1] + dy]) === 'l') lake = true;
      this.closed.push(lake || land.cliffs.some((c) => nearest(c.points, p).d <= near));
      this.water.push(0);
      this.built.push(false);
    }
    for (const w of [...(land.river === null ? [] : [land.river]), ...land.streams]) {
      const reach = (w.width ?? 0) / 2 + near;
      for (let k = 0; k + 1 < w.points.length; k++) {
        const code = w.depth![k] === 'deep' ? 2 : 1;
        this.cellsNear(w.points[k], w.points[k + 1], reach, (i) => { this.water[i] = Math.max(this.water[i], code); });
      }
    }
    for (const b of buildings) this.built[this.at(b.at)] = true;
  }

  /** The cell holding p (off the grid: the nearest). */
  at(p: Point2): number {
    const c = Math.min(this.columns - 1, Math.max(0, Math.floor(p[0] / this.cell)));
    const r = Math.min(this.rows - 1, Math.max(0, Math.floor(p[1] / this.cell)));
    return r * this.columns + c;
  }

  centre(i: number): Point2 {
    const { width, height } = this.land.field;
    return [Math.min(width, ((i % this.columns) + 0.5) * this.cell), Math.min(height, (Math.floor(i / this.columns) + 0.5) * this.cell)];
  }

  onEdge(i: number): boolean {
    const [c, r] = [i % this.columns, Math.floor(i / this.columns)];
    return c === 0 || r === 0 || c === this.columns - 1 || r === this.rows - 1;
  }

  /** Each cell whose centre lies within `reach` of the segment a–b. */
  cellsNear(a: Point2, b: Point2, reach: number, visit: (i: number) => void): void {
    const span = (lo: number, hi: number, n: number) =>
      [Math.max(0, Math.floor((lo - reach) / this.cell)), Math.min(n - 1, Math.floor((hi + reach) / this.cell))];
    const [c0, c1] = span(Math.min(a[0], b[0]), Math.max(a[0], b[0]), this.columns);
    const [r0, r1] = span(Math.min(a[1], b[1]), Math.max(a[1], b[1]), this.rows);
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const i = r * this.columns + c;
        if (toSegment(this.centre(i), a, b) <= reach) visit(i);
      }
    }
  }

  /** Is the straight way a–b clear of lakes and cliffs (looked at every 10 yd)? */
  clear(a: Point2, b: Point2): boolean {
    const len = dist(a, b);
    for (let t = 0; t <= len; t += 10) {
      if (this.closed[this.at([a[0] + ((b[0] - a[0]) * t) / len, a[1] + ((b[1] - a[1]) * t) / len])]) return false;
    }
    return true;
  }

  /**
   * The cheapest way from `from` to a target cell (one cell, or any `target` says yes to): `from`, then the centres of
   * the cells on the way; null when none can be reached. A lane fords shallow water but never bridges deep.
   */
  route(from: Point2, target: number | ((i: number) => boolean), lane: boolean): Point2[] | null {
    const isTarget = typeof target === 'number' ? (i: number) => i === target : target;
    const start = this.at(from);
    const cost = new Array<number>(this.columns * this.rows).fill(Infinity);
    const prev = new Array<number>(this.columns * this.rows).fill(-1);
    const heap = new Heap();
    cost[start] = 0;
    heap.push([0, start]);
    let found = -1;
    while (heap.size > 0) {
      const [c, i] = heap.pop();
      if (c > cost[i]) continue;
      if (isTarget(i)) {
        found = i;
        break;
      }
      const [col, row] = [i % this.columns, Math.floor(i / this.columns)];
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const [nc, nr] = [col + dc, row + dr];
          if ((dc === 0 && dr === 0) || nc < 0 || nr < 0 || nc >= this.columns || nr >= this.rows) continue;
          const j = nr * this.columns + nc;
          if ((this.closed[j] || this.built[j]) && !isTarget(j)) continue;
          if (lane && this.water[j] === 2) continue;
          const len = dc !== 0 && dr !== 0 ? this.cell * Math.SQRT2 : this.cell;
          const grade = Math.abs(this.height[j] - this.height[i]) / len;
          const factor = (this.factor[i] + this.factor[j]) / 2;
          let step = len * factor * (1 + this.s.road_grade_cost * grade * grade);
          if (this.water[j] === 2) step += this.s.bridge_cost;
          else if (this.water[j] === 1) step += this.s.ford_cost;
          if (c + step < cost[j]) {
            cost[j] = c + step;
            prev[j] = i;
            heap.push([c + step, j]);
          }
        }
      }
    }
    if (found < 0) return null;
    const cells: number[] = [];
    for (let i = found; i !== start; i = prev[i]) cells.push(i);
    return [from, ...cells.reverse().map((i) => this.centre(i))];
  }
}

/** Where the segments a–b and p–q meet: the point (on p–q) and how far along each (0 to 1); null if they don't. */
function meet(a: Point2, b: Point2, p: Point2, q: Point2): { at: Point2; t: number; u: number } | null {
  const [ex, ey, fx, fy] = [b[0] - a[0], b[1] - a[1], q[0] - p[0], q[1] - p[1]];
  const d = ex * fy - ey * fx;
  if (d === 0) return null;
  const t = ((p[0] - a[0]) * fy - (p[1] - a[1]) * fx) / d;
  const u = ((p[0] - a[0]) * ey - (p[1] - a[1]) * ex) / d;
  // a hair's tolerance: a way that starts on a fence (a farmhouse on its field's edge) still meets it
  const EPS = 1e-6;
  if (t < -EPS || t > 1 + EPS || u < -EPS || u > 1 + EPS) return null;
  const v = Math.max(0, Math.min(1, u));
  return { at: [p[0] + v * fx, p[1] + v * fy], t, u: v };
}

/**
 * Where each road and railway meets a stream or river: a bridge over deep water, a ford through shallow (a railway
 * bridges both). In the order of the ways, then the water, then along each.
 */
export function waterCrossings(ways: LineData[], water: LineData[]): CrossingData[] {
  const out: CrossingData[] = [];
  for (const way of ways) {
    for (const w of water) {
      for (let k = 0; k + 1 < way.points.length; k++) {
        for (let m = 0; m + 1 < w.points.length; m++) {
          const hit = meet(way.points[k], way.points[k + 1], w.points[m], w.points[m + 1]);
          if (hit === null) continue;
          const bridge = w.depth![m] === 'deep' || way.kind === 'railway';
          // a way through a corner of the water meets two of its segments at one point: once is enough
          if (out.some((c) => c.line === w.id && dist(c.at, hit.at) < 1)) continue;
          out.push({ line: w.id, at: hit.at, kind: bridge ? 'bridge' : 'ford', by: 'generator' });
        }
      }
    }
  }
  return out;
}

/** The point `d` yards along a line (0 to its length). */
function pointAlong(points: Point2[], d: number): Point2 {
  let walked = 0;
  let k = 0;
  // on to the segment d falls in; the last takes whatever is left
  while (k + 2 < points.length && d > walked + dist(points[k], points[k + 1])) {
    walked += dist(points[k], points[k + 1]);
    k += 1;
  }
  const t = Math.min(1, (d - walked) / Math.max(dist(points[k], points[k + 1]), 1e-9));
  return [points[k][0] + (points[k + 1][0] - points[k][0]) * t, points[k][1] + (points[k + 1][1] - points[k][1]) * t];
}

/**
 * Fences and walls with a gate `gap` yards each side of wherever a road or railway crosses them; a piece shorter than
 * a yard is dropped. All of them numbered again in order (`fence-1`, `wall-2`…).
 */
export function gapFences(fences: LineData[], ways: LineData[], gap: number): LineData[] {
  const out: LineData[] = [];
  for (const f of fences) {
    const cuts: number[] = [];
    let walked = 0;
    for (let k = 0; k + 1 < f.points.length; k++) {
      const len = dist(f.points[k], f.points[k + 1]);
      for (const w of ways) {
        for (let m = 0; m + 1 < w.points.length; m++) {
          const hit = meet(w.points[m], w.points[m + 1], f.points[k], f.points[k + 1]);
          if (hit !== null) cuts.push(walked + hit.u * len);
        }
      }
      walked += len;
    }
    if (cuts.length === 0) {
      out.push(f);
      continue;
    }
    // what is kept: the line less [cut - gap, cut + gap] about each cut
    cuts.sort((a, b) => a - b);
    const kept: [number, number][] = [];
    let from = 0;
    for (const c of cuts) {
      if (c - gap > from) kept.push([from, c - gap]);
      from = Math.max(from, c + gap);
    }
    if (walked > from) kept.push([from, walked]);
    for (const [s, e] of kept) {
      if (e - s < 1) continue;
      const inner: Point2[] = [];
      let d = 0;
      for (let k = 1; k + 1 < f.points.length; k++) {
        d += dist(f.points[k - 1], f.points[k]);
        if (d > s && d < e) inner.push(f.points[k]);
      }
      out.push({ ...f, points: [tenth(pointAlong(f.points, s)), ...inner, tenth(pointAlong(f.points, e))] });
    }
  }
  return out.map((f, k) => ({ ...f, id: `${f.kind}-${k + 1}` }));
}

/** Where the ray from p towards bearing (dx, dy) leaves the field. */
function toBoundary(p: Point2, dx: number, dy: number, width: number, height: number): Point2 {
  let t = Infinity;
  if (dx > 0) t = Math.min(t, (width - p[0]) / dx);
  if (dx < 0) t = Math.min(t, -p[0] / dx);
  if (dy > 0) t = Math.min(t, (height - p[1]) / dy);
  if (dy < 0) t = Math.min(t, -p[1] / dy);
  const clampTo = (v: number, hi: number) => Math.max(0, Math.min(hi, v));
  // land exactly on the edge it reaches
  const x = clampTo(p[0] + t * dx, width);
  const y = clampTo(p[1] + t * dy, height);
  return [Math.abs(x - width) < 1e-9 ? width : Math.abs(x) < 1e-9 ? 0 : x, Math.abs(y - height) < 1e-9 ? height : Math.abs(y) < 1e-9 ? 0 : y];
}

/** The nearest point to p on any of the lines. */
function closestOn(lines: LineData[], p: Point2): Point2 {
  let best: Point2 = p;
  let bestD = Infinity;
  for (const l of lines) {
    for (let k = 0; k + 1 < l.points.length; k++) {
      const q = onSegment(p, l.points[k], l.points[k + 1]);
      if (dist(p, q) < bestD) [best, bestD] = [q, dist(p, q)];
    }
  }
  return best;
}

/** The nearest point to p on the field's edge. */
function toEdge(p: Point2, width: number, height: number): Point2 {
  const options: [number, Point2][] = [[p[0], [0, p[1]]], [width - p[0], [width, p[1]]], [p[1], [p[0], 0]], [height - p[1], [p[0], height]]];
  return options.reduce((a, b) => (b[0] < a[0] ? b : a))[1];
}

export interface Laid {
  ways: LineData[];
  crossings: CrossingData[];
  fences: LineData[];
}

/**
 * The roads and railway for a field, as the dial says: a village's or town's streets; through roads (`through` on
 * the default field, more on a larger one), the first ones along the centre's streets and out to the edges, others
 * across the field and into the roads already laid; a lane from each farm to the nearest road or the edge; a
 * railway. Then where they meet water, and gates in the fences they cross.
 */
export function lay(land: Land, settlements: SettlementData[], buildings: BuildingData[], fences: LineData[],
  kind: RoadKind, s: RoadSettings, names: Names, surnames: string[], rng: Rng): Laid {
  const roads = kind.lanes || kind.through[1] > 0;
  if (!roads && !kind.railway) return { ways: [], crossings: [], fences };
  const { width: W, height: H } = land.field;
  const grid = new RoadGrid(land, buildings, s);
  const ways: LineData[] = [];
  const net = new Array<boolean>(grid.columns * grid.rows).fill(false);
  const add = (points: Point2[], more: Partial<LineData> = {}) => {
    ways.push({ id: `road-${ways.length + 1}`, kind: 'road', points, ...more });
    for (let k = 0; k + 1 < points.length; k++) grid.cellsNear(points[k], points[k + 1], grid.cell * 0.75, (i) => { net[i] = true; });
  };
  const shape = (points: Point2[]) => smooth(simplify(points, s.road_simplify, (a, b) => grid.clear(a, b)), 2).map(tenth);
  /** From p to an exact end: the route to its cell, the end put in place of the cell's centre. */
  const toPoint = (p: Point2, end: Point2, lane = false): Point2[] | null => {
    const path = grid.route(p, grid.at(end), lane);
    return path === null ? null : shape([...path.slice(0, -1), end]);
  };
  const toNet = (p: Point2, lane: boolean, edgeToo: boolean): Point2[] | null => {
    const path = grid.route(p, (i) => net[i] || (edgeToo && grid.onEdge(i)), lane);
    if (path === null) return null;
    const last = grid.at(path[path.length - 1]);
    const end = net[last] ? closestOn(ways, path[path.length - 1]) : toEdge(path[path.length - 1], W, H);
    if (path.length === 1) return dist(p, end) < 1 ? null : [p, end];
    return shape([...path.slice(0, -1), end]);
  };
  const named = (kindName: string, fallback: string) => nameFor(kindName, names, surnames, rng) ?? fallback;

  if (roads) {
    const centres = settlements.filter((x) => x.streets !== undefined && x.streets.length > 0);
    const streets = centres.length === 0 ? [] : centres[0].streets!;
    const scale = Math.max(1, Math.sqrt((W * H) / s.road_area));
    const count = Math.round(between(rng, kind.through[0], kind.through[1]) * scale);
    for (let k = 0; k < count; k++) {
      const name = named('road', 'The Pike');
      if (k < streets.length) {
        // along the street and on out to the edges, the way it runs
        const [a, b] = [streets[k][0], streets[k][streets[k].length - 1]];
        const [dx, dy] = [(b[0] - a[0]) / dist(a, b), (b[1] - a[1]) / dist(a, b)];
        const out1 = toPoint(a, toBoundary(a, -dx, -dy, W, H));
        const out2 = toPoint(b, toBoundary(b, dx, dy, W, H));
        add([...(out1 === null ? [a] : [...out1].reverse()), ...streets[k].slice(1, -1), ...(out2 ?? [b])], { name });
        continue;
      }
      // across the field through a point near its middle; into the roads already laid, if there are any
      const pivot: Point2 = [between(rng, 0.3, 0.7) * W, between(rng, 0.3, 0.7) * H];
      const bearing = between(rng, 0, 180);
      const [dx, dy] = [sinDeg(bearing), -cosDeg(bearing)];
      const [A, B] = [toBoundary(pivot, -dx, -dy, W, H), toBoundary(pivot, dx, dy, W, H)];
      if (ways.length === 0) {
        const all = toPoint(A, B);
        if (all !== null) add(all, { name });
        continue;
      }
      // each end into the roads already laid (an end that can't reach them is left out)
      for (const end of [A, B]) {
        const piece = toNet(end, false, false);
        if (piece !== null) add(piece, { name });
      }
    }
    // the streets no through road took are roads of their own
    streets.slice(count).forEach((st) => add(st));
    for (const c of centres.slice(1)) {
      // joined to the roads already laid (the first centre's streets at least)
      const join = toNet(c.streets![0][0], false, false);
      c.streets!.forEach((st) => add(st));
      if (join !== null) add(join, { name: named('road', 'The Road') });
    }
    if (kind.lanes) {
      for (const farm of settlements.filter((x) => x.kind === 'farm')) {
        const lane = toNet(farm.at, true, true);
        if (lane !== null) add(lane, { lane: true });
      }
    }
  }

  if (kind.railway) {
    const centre = settlements.find((x) => x.streets !== undefined);
    let best: { points: Point2[]; profile: Profile[]; score: number } | null = null;
    for (let k = 0; k < s.railway_tries; k++) {
      const pivot: Point2 = centre !== undefined
        ? [centre.at[0] + between(rng, -300, 300), centre.at[1] + between(rng, -300, 300)]
        : [between(rng, 0.1, 0.9) * W, between(rng, 0.1, 0.9) * H];
      const bearing = between(rng, 0, 180);
      const bend = between(rng, -0.1, 0.1);
      const [dx, dy] = [sinDeg(bearing), -cosDeg(bearing)];
      const [A, B] = [toBoundary(pivot, -dx, -dy, W, H), toBoundary(pivot, dx, dy, W, H)];
      const len = dist(A, B);
      if (len < s.railway_segment * 2) continue;
      const mid: Point2 = [(A[0] + B[0]) / 2 - dy * bend * len, (A[1] + B[1]) / 2 + dx * bend * len];
      const points = resample(smooth([A, mid, B], 3), s.railway_segment).map(tenth);
      const ground = points.map((p) => heightOn(land.heights, p[0], p[1]));
      const { bed, profile } = bedProfile(ground, s.railway_segment, s.railway_max_grade, s.railway_profile_min, s.railway_smooth);
      let score = 0;
      points.forEach((p, i) => {
        score += Math.abs(bed[i] - ground[i]) * s.railway_segment;
        const g = groundOfPoint(land, p);
        if (g === 'l') score += 1e7;
        if (grid.closed[grid.at(p)]) score += 1e5;
        if (grid.water[grid.at(p)] === 2) score += s.railway_bridge_cost;
        if (buildings.some((b) => dist(b.at, p) <= 20)) score += 1e5;
      });
      if (best === null || score < best.score) best = { points, profile, score };
    }
    if (best !== null) {
      const unfinished = rng.random() < s.railway_unfinished;
      ways.push({ id: 'railway-1', kind: 'railway', points: best.points, profile: best.profile, unfinished,
        name: named('railway', 'The Railroad') });
    }
  }

  const water = [...(land.river === null ? [] : [land.river]), ...land.streams];
  return { ways, crossings: waterCrossings(ways, water), fences: gapFences(fences, ways, s.fence_gap) };
}
