/**
 * Terrain: the ground a battle is fought on, saved in the state file (Phase E, E1). Two grids, one per need:
 * - heights: yards above the lowest ground at cell centres, coarse (about a hundred cells across) and interpolated
 *   between centres;
 * - ground: one letter per cell (o open, f forest, r rough, l lake, b built-up), a fixed 20 yd cell on any field,
 *   saved as runs ("o812f14…").
 * Over them, free-form features in yards: lines (streams, rivers, fences, walls, roads, railways, cliffs), crossings
 * of deep water, buildings and settlements. Points off a grid take its nearest edge. The landforms the heights were
 * built from (ridges, hills, valleys…) are kept beside them, for their names and for editing; the engine reads only
 * the heights. Readers use only + − × ÷,
 * floor, sqrt and the engine's own trig, so a battle replays the same everywhere.
 */

import { ValueError } from './errors';
import { cosDeg, sinDeg } from './trig';

export const GROUND = { o: 'open', f: 'forest', r: 'rough', l: 'lake', b: 'built-up' } as const;
export type GroundCode = keyof typeof GROUND;
export type Ground = (typeof GROUND)[GroundCode];

/** A cliff's high side is on its left as drawn (the generator and the editor orient them so). */
export const LINE_KINDS = ['stream', 'river', 'fence', 'wall', 'road', 'railway', 'cliff'] as const;
export type LineKind = (typeof LINE_KINDS)[number];
/** Water lines: they carry a depth per segment; deep water is crossed only at a crossing. */
export const WATER: readonly LineKind[] = ['stream', 'river'];
export const DEPTHS = ['shallow', 'deep'] as const; // shallow: a foot or two at most, a ford all along
export const PROFILES = ['level', 'embankment', 'cut'] as const;
export const CROSSING_KINDS = ['ford', 'bridge', 'pontoon'] as const;
export const PLACED_BY = ['generator', 'admin'] as const;
export const BUILDING_KINDS = ['house', 'barn', 'church', 'mill', 'other'] as const;
export const SETTLEMENT_KINDS = ['farm', 'village', 'town', 'city'] as const;

/** Landforms along an axis of two or more points, and those around one point. */
export const LANDFORM_LINES = ['ridge', 'valley', 'spur'] as const;
export const LANDFORM_POINTS = ['hill', 'plateau', 'saddle', 'swell', 'swale'] as const;
export const LANDFORM_KINDS = [...LANDFORM_LINES, ...LANDFORM_POINTS] as const;
export type LandformKind = (typeof LANDFORM_KINDS)[number];
/** Landforms that lower the ground by their rise; the others raise it. */
export const LOWERED: readonly LandformKind[] = ['valley', 'saddle', 'swale'];

export type Point2 = [number, number];

export interface GridSize {
  cell: number;
  columns: number;
  rows: number;
}

export interface HeightsData extends GridSize {
  values: number[];
}

export interface GroundData extends GridSize {
  runs: string;
}

export interface LineData {
  id: string;
  kind: LineKind;
  points: Point2[];
  name?: string;
  depth?: (typeof DEPTHS)[number][]; // streams and rivers: one per segment
  width?: number; // rivers (required), yards
  profile?: (typeof PROFILES)[number][]; // railways: one per segment
  unfinished?: boolean; // railways: a bed with no rails
  lane?: boolean; // roads: a farm lane or track, narrower and unmetalled
}

export interface CrossingData {
  line: string;
  at: Point2;
  kind: (typeof CROSSING_KINDS)[number];
  by: (typeof PLACED_BY)[number];
}

export interface BuildingData {
  id: string;
  at: Point2;
  width: number; // across its front, yards
  depth: number; // front to back, yards
  facing: number; // compass degrees clockwise from map north (towards y = 0), as units face
  kind: (typeof BUILDING_KINDS)[number];
  settlement?: string;
  name?: string;
}

export interface SettlementData {
  id: string;
  name: string;
  kind: (typeof SETTLEMENT_KINDS)[number];
  at: Point2;
  streets?: Point2[][]; // a village's or town's streets, each two or more points: where roads meet it (E5)
}

export interface LandformData {
  id: string;
  kind: LandformKind;
  axis: Point2[]; // the crest or floor: a line for ridges, valleys and spurs, one point for the rest
  rise: number; // yards at the crest (or the depth of a valley, saddle or swale)
  spread: [number, number]; // yards from the axis to the foot on its left and right as drawn; equal around a point
  top?: number; // the share of the spread that is level at the crest (a plateau), in [0, 1)
  name?: string;
}

export interface TerrainData {
  heights: HeightsData;
  ground: GroundData;
  lines: LineData[];
  crossings: CrossingData[];
  buildings: BuildingData[];
  settlements: SettlementData[];
  landforms: LandformData[];
  meta: Record<string, unknown>;
}

/** Where a line crosses a straight path: the line, which of its segments, the point, and how far along the path. */
export interface LineCrossing {
  line: LineData;
  segment: number;
  at: Point2;
  distance: number;
}

const whole = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const text = (v: unknown): v is string => typeof v === 'string';
const isPoint = (v: unknown): v is Point2 => Array.isArray(v) && v.length === 2 && v.every(finite);
const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => list.includes(v as T);
const mapping = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** A row-by-row string of ground letters as runs: "ooof" is "o3f1". */
export function encodeRuns(cells: string): string {
  let runs = '';
  let i = 0;
  while (i < cells.length) {
    let j = i + 1;
    while (j < cells.length && cells[j] === cells[i]) j++;
    runs += `${cells[i]}${j - i}`;
    i = j;
  }
  return runs;
}

/** Runs back to one letter per cell; throws unless they make exactly `n` cells of known ground. */
export function decodeRuns(runs: string, n: number): string {
  if (!/^([a-z][1-9][0-9]*)*$/.test(runs)) throw new ValueError('ground runs must be letters each followed by a count.');
  let cells = '';
  for (const [, code, count] of runs.matchAll(/([a-z])([0-9]+)/g)) {
    if (!(code in GROUND)) throw new ValueError(`unknown ground ${code}: one of ${Object.keys(GROUND).join(', ')}.`);
    cells += code.repeat(Number(count));
    if (cells.length > n) break;
  }
  if (cells.length !== n) throw new ValueError(`ground runs must make ${n} cells (columns × rows).`);
  return cells;
}

function checkGrid(name: string, g: unknown): asserts g is GridSize {
  if (!mapping(g)) throw new ValueError(`${name} must be a grid {cell, columns, rows, …}.`);
  if (!(finite(g.cell) && g.cell > 0)) throw new ValueError(`${name}: cell must be a positive number of yards.`);
  for (const k of ['columns', 'rows'] as const) {
    if (!(whole(g[k]) && g[k] > 0)) throw new ValueError(`${name}: ${k} must be a positive whole number.`);
  }
}

/** [lower index, share towards the next] along one axis, between cell centres; level beyond them. */
function axis(v: number, cell: number, count: number): [number, number] {
  const f = v / cell - 0.5;
  if (count === 1 || f <= 0) return [0, 0.0];
  if (f >= count - 1) return [count - 2, 1.0];
  const i = Math.floor(f);
  return [i, f - i];
}

/** Is `v` strictly between the outermost cell centres, where the surface slopes (beyond them it is level)? */
function between(v: number, cell: number, count: number): boolean {
  const f = v / cell - 0.5;
  return count > 1 && f > 0 && f < count - 1;
}

const cross = (ax: number, ay: number, bx: number, by: number): number => ax * by - ay * bx;

/** Yards from p to the segment q–r. */
function toSegment(p: Point2, q: Point2, r: Point2): number {
  const dx = r[0] - q[0];
  const dy = r[1] - q[1];
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((p[0] - q[0]) * dx + (p[1] - q[1]) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const x = q[0] + t * dx - p[0];
  const y = q[1] + t * dy - p[1];
  return Math.sqrt(x * x + y * y);
}

function toLine(p: Point2, line: LineData): number {
  let best = Infinity;
  for (let k = 0; k + 1 < line.points.length; k++) best = Math.min(best, toSegment(p, line.points[k], line.points[k + 1]));
  return best;
}

function checkLine(l: unknown, n: number): LineData {
  if (!mapping(l) || !text(l.id)) throw new ValueError(`line ${n + 1} needs an id.`);
  const where = `line ${l.id}`;
  if (!oneOf(LINE_KINDS, l.kind)) throw new ValueError(`${where}: kind must be one of ${LINE_KINDS.join(', ')}.`);
  if (!Array.isArray(l.points) || l.points.length < 2 || !l.points.every(isPoint)) {
    throw new ValueError(`${where}: points must be at least two [x, y] in yards.`);
  }
  if (l.name !== undefined && !text(l.name)) throw new ValueError(`${where}: name must be text.`);
  const segments = l.points.length - 1;
  const perSegment = (key: 'depth' | 'profile', list: readonly string[], kinds: readonly LineKind[]) => {
    if (!kinds.includes(l.kind as LineKind)) {
      if (l[key] !== undefined) throw new ValueError(`${where}: only ${kinds.join(' and ')} lines have a ${key}.`);
      return;
    }
    const v = l[key];
    if (!Array.isArray(v) || v.length !== segments || !v.every((x) => oneOf(list, x))) {
      throw new ValueError(`${where}: ${key} must be one of ${list.join(', ')} for each of its ${segments} segments.`);
    }
  };
  perSegment('depth', DEPTHS, WATER);
  perSegment('profile', PROFILES, ['railway']);
  if ((l.kind === 'river') !== (l.width !== undefined) || (l.width !== undefined && !(finite(l.width) && l.width > 0))) {
    throw new ValueError(`${where}: a river, and only a river, has a width, a positive number of yards.`);
  }
  if (l.unfinished !== undefined && !(l.kind === 'railway' && typeof l.unfinished === 'boolean')) {
    throw new ValueError(`${where}: only a railway can be unfinished (true or false).`);
  }
  if (l.lane !== undefined && !(l.kind === 'road' && typeof l.lane === 'boolean')) {
    throw new ValueError(`${where}: only a road can be a lane (true or false).`);
  }
  return l as unknown as LineData;
}

function checkCrossing(c: unknown, n: number, lines: Map<string, LineData>): CrossingData {
  const where = `crossing ${n + 1}`;
  if (!mapping(c)) throw new ValueError(`${where} must be {line, at, kind, by}.`);
  const line = text(c.line) ? lines.get(c.line) : undefined;
  if (line === undefined || !WATER.includes(line.kind)) throw new ValueError(`${where} must be on a stream or river.`);
  if (!isPoint(c.at) || toLine(c.at, line) > 1) throw new ValueError(`${where}: at must be a point on its line.`);
  if (!oneOf(CROSSING_KINDS, c.kind)) throw new ValueError(`${where}: kind must be one of ${CROSSING_KINDS.join(', ')}.`);
  if (!oneOf(PLACED_BY, c.by)) throw new ValueError(`${where}: by must be one of ${PLACED_BY.join(', ')}.`);
  return c as unknown as CrossingData;
}

function checkSettlement(s: unknown, n: number): SettlementData {
  if (!mapping(s) || !text(s.id) || !text(s.name)) throw new ValueError(`settlement ${n + 1} needs an id and a name.`);
  if (!oneOf(SETTLEMENT_KINDS, s.kind)) {
    throw new ValueError(`settlement ${s.id}: kind must be one of ${SETTLEMENT_KINDS.join(', ')}.`);
  }
  if (!isPoint(s.at)) throw new ValueError(`settlement ${s.id}: at must be [x, y] in yards.`);
  if (s.streets !== undefined && !(Array.isArray(s.streets)
    && s.streets.every((st) => Array.isArray(st) && st.length >= 2 && st.every(isPoint)))) {
    throw new ValueError(`settlement ${s.id}: streets must be lines of two or more [x, y].`);
  }
  return s as unknown as SettlementData;
}

function checkBuilding(b: unknown, n: number, settlements: Set<string>): BuildingData {
  if (!mapping(b) || !text(b.id)) throw new ValueError(`building ${n + 1} needs an id.`);
  const where = `building ${b.id}`;
  if (!isPoint(b.at)) throw new ValueError(`${where}: at must be [x, y] in yards.`);
  if (!(finite(b.width) && b.width > 0 && finite(b.depth) && b.depth > 0)) {
    throw new ValueError(`${where}: width and depth must be positive numbers of yards.`);
  }
  if (!(finite(b.facing) && b.facing >= 0 && b.facing < 360)) throw new ValueError(`${where}: facing must be degrees in [0, 360).`);
  if (!oneOf(BUILDING_KINDS, b.kind)) throw new ValueError(`${where}: kind must be one of ${BUILDING_KINDS.join(', ')}.`);
  if (b.settlement !== undefined && !(text(b.settlement) && settlements.has(b.settlement))) {
    throw new ValueError(`${where}: no settlement ${String(b.settlement)}.`);
  }
  if (b.name !== undefined && !text(b.name)) throw new ValueError(`${where}: name must be text.`);
  return b as unknown as BuildingData;
}

function checkLandform(l: unknown, n: number): LandformData {
  if (!mapping(l) || !text(l.id)) throw new ValueError(`landform ${n + 1} needs an id.`);
  const where = `landform ${l.id}`;
  if (!oneOf(LANDFORM_KINDS, l.kind)) throw new ValueError(`${where}: kind must be one of ${LANDFORM_KINDS.join(', ')}.`);
  const line = oneOf(LANDFORM_LINES, l.kind);
  if (!Array.isArray(l.axis) || !l.axis.every(isPoint) || (line ? l.axis.length < 2 : l.axis.length !== 1)) {
    throw new ValueError(`${where}: axis must be ${line ? 'two or more [x, y]' : 'one [x, y]'} in yards.`);
  }
  if (!(finite(l.rise) && l.rise > 0)) throw new ValueError(`${where}: rise must be a positive number of yards.`);
  const s = l.spread;
  if (!Array.isArray(s) || s.length !== 2 || !s.every((v) => finite(v) && v > 0) || (!line && s[0] !== s[1])) {
    throw new ValueError(`${where}: spread must be [left, right], positive yards${line ? '' : ', equal around a point'}.`);
  }
  if (l.top !== undefined && !(finite(l.top) && l.top >= 0 && l.top < 1)) throw new ValueError(`${where}: top must be in [0, 1).`);
  if (l.name !== undefined && !text(l.name)) throw new ValueError(`${where}: name must be text.`);
  return l as unknown as LandformData;
}

function unique(name: string, items: { id: string }[]): void {
  const seen = new Set<string>();
  for (const { id } of items) {
    if (seen.has(id)) throw new ValueError(`two ${name} share the id ${id}.`);
    seen.add(id);
  }
}

const valueAt = (h: Readonly<HeightsData>, column: number, row: number): number => h.values[row * h.columns + column];

/** Yards above the lowest ground at (x, y) on a heights grid, interpolated between cell centres. */
export function heightOn(h: Readonly<HeightsData>, x: number, y: number): number {
  const [i, tx] = axis(x, h.cell, h.columns);
  const [j, ty] = axis(y, h.cell, h.rows);
  const i1 = Math.min(i + 1, h.columns - 1);
  const j1 = Math.min(j + 1, h.rows - 1);
  const a = valueAt(h, i, j) + (valueAt(h, i1, j) - valueAt(h, i, j)) * tx;
  const b = valueAt(h, i, j1) + (valueAt(h, i1, j1) - valueAt(h, i, j1)) * tx;
  return a + (b - a) * ty;
}

/** The rise per yard at (x, y) on a heights grid, in its steepest direction; 0 where the surface is level. */
export function slopeOn(h: Readonly<HeightsData>, x: number, y: number): number {
  const [i, tx] = axis(x, h.cell, h.columns);
  const [j, ty] = axis(y, h.cell, h.rows);
  const i1 = Math.min(i + 1, h.columns - 1);
  const j1 = Math.min(j + 1, h.rows - 1);
  const v = (c: number, r: number) => valueAt(h, c, r);
  const dx = between(x, h.cell, h.columns) ? ((v(i1, j) - v(i, j)) * (1 - ty) + (v(i1, j1) - v(i, j1)) * ty) / h.cell : 0;
  const dy = between(y, h.cell, h.rows) ? ((v(i, j1) - v(i, j)) * (1 - tx) + (v(i1, j1) - v(i1, j)) * tx) / h.cell : 0;
  return Math.sqrt(dx * dx + dy * dy);
}

export class Terrain {
  readonly heights: Readonly<HeightsData>;
  readonly groundGrid: Readonly<GridSize>;
  /** One ground letter per cell, row by row (the runs decoded). */
  readonly cells: string;
  readonly lines: readonly LineData[];
  readonly crossings: readonly CrossingData[];
  readonly buildings: readonly BuildingData[];
  readonly settlements: readonly SettlementData[];
  readonly landforms: readonly LandformData[];
  readonly meta: Record<string, unknown>;

  constructor(data: TerrainData) {
    if (!mapping(data)) throw new ValueError('terrain must be a mapping.');
    const h = data.heights;
    checkGrid('heights', h);
    const n = h.columns * h.rows;
    if (!Array.isArray(h.values) || h.values.length !== n || !h.values.every(finite)) {
      throw new ValueError(`heights: values must be ${n} numbers (columns × rows, row by row).`);
    }
    const g = data.ground;
    checkGrid('ground', g);
    if (!text(g.runs)) throw new ValueError('ground: runs must be text.');
    this.cells = decodeRuns(g.runs, g.columns * g.rows);
    for (const k of ['lines', 'crossings', 'buildings', 'settlements', 'landforms'] as const) {
      if (!Array.isArray(data[k])) throw new ValueError(`${k} must be a list.`);
    }
    const lines = data.lines.map(checkLine);
    unique('lines', lines);
    const byId = new Map(lines.map((l) => [l.id, l]));
    const crossings = data.crossings.map((c, i) => checkCrossing(c, i, byId));
    const settlements = data.settlements.map(checkSettlement);
    unique('settlements', settlements);
    const buildings = data.buildings.map((b, i) => checkBuilding(b, i, new Set(settlements.map((s) => s.id))));
    unique('buildings', buildings);
    const landforms = data.landforms.map(checkLandform);
    unique('landforms', landforms);
    if (!mapping(data.meta)) throw new ValueError('meta must be a mapping.');

    this.heights = { cell: h.cell, columns: h.columns, rows: h.rows, values: [...h.values] };
    this.groundGrid = { cell: g.cell, columns: g.columns, rows: g.rows };
    this.lines = structuredClone(lines);
    this.crossings = structuredClone(crossings);
    this.buildings = structuredClone(buildings);
    this.settlements = structuredClone(settlements);
    this.landforms = structuredClone(landforms);
    this.meta = structuredClone(data.meta);
    Object.freeze(this);
  }

  /** The field the ground grid covers, in yards. */
  get width(): number {
    return this.groundGrid.columns * this.groundGrid.cell;
  }

  get height(): number {
    return this.groundGrid.rows * this.groundGrid.cell;
  }

  /** Yards above the lowest ground at (x, y), interpolated between cell centres. */
  heightAt(x: number, y: number): number {
    return heightOn(this.heights, x, y);
  }

  /** The rise per yard of the ground at (x, y), in its steepest direction; 0 where the surface is level. */
  slopeAt(x: number, y: number): number {
    return slopeOn(this.heights, x, y);
  }

  /** 'open', 'forest', 'rough', 'lake' or 'built-up': the ground cell containing (x, y); off the grid, the nearest. */
  groundAt(x: number, y: number): Ground {
    const { cell, columns, rows } = this.groundGrid;
    const column = Math.min(columns - 1, Math.max(0, Math.floor(x / cell)));
    const row = Math.min(rows - 1, Math.max(0, Math.floor(y / cell)));
    return GROUND[this.cells[row * columns + column] as GroundCode];
  }

  /**
   * Water a unit can't stand in at (x, y): a lake cell, or within half a river's width of one of its deep stretches;
   * null elsewhere (streams and shallow water, fords, can be stood in).
   */
  waterAt(x: number, y: number): 'lake' | 'river' | null {
    if (this.groundAt(x, y) === 'lake') return 'lake';
    for (const line of this.lines) {
      if (line.kind !== 'river') continue;
      for (let k = 0; k + 1 < line.points.length; k++) {
        if (line.depth![k] === 'deep' && toSegment([x, y], line.points[k], line.points[k + 1]) <= line.width! / 2) {
          return 'river';
        }
      }
    }
    return null;
  }

  /**
   * Each line segment the straight path a→b crosses or touches, nearest a first (then in line and segment order). A
   * line through one of its own corners counts once there; segments lying along the path count as not crossing.
   */
  linesCrossing(a: Point2, b: Point2): LineCrossing[] {
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    const length = Math.sqrt(ex * ex + ey * ey);
    const found: LineCrossing[] = [];
    for (const line of this.lines) {
      const last = line.points.length - 2;
      for (let k = 0; k <= last; k++) {
        const [p, q] = [line.points[k], line.points[k + 1]];
        const fx = q[0] - p[0];
        const fy = q[1] - p[1];
        const d = cross(ex, ey, fx, fy);
        if (d === 0) continue;
        const t = cross(p[0] - a[0], p[1] - a[1], fx, fy) / d;
        const u = cross(p[0] - a[0], p[1] - a[1], ex, ey) / d;
        // a shared corner belongs to the segment it starts, except at the line's very end
        if (t < 0 || t > 1 || u < 0 || u > 1 || (u === 1 && k < last)) continue;
        found.push({ line, segment: k, at: [a[0] + t * ex, a[1] + t * ey], distance: t * length });
      }
    }
    return found.sort((x, y) => x.distance - y.distance);
  }

  /** The lines passing within `r` yards of p, in their order. */
  linesNear(p: Point2, r: number): LineData[] {
    return this.lines.filter((line) => toLine(p, line) <= r);
  }

  /** The crossing on `line` within `r` yards of p, nearest first; null if none. */
  crossingNear(line: string, p: Point2, r: number): CrossingData | null {
    let best: CrossingData | null = null;
    let bestD = Infinity;
    for (const c of this.crossings) {
      if (c.line !== line) continue;
      const d = Math.sqrt((c.at[0] - p[0]) ** 2 + (c.at[1] - p[1]) ** 2);
      if (d <= r && d < bestD) [best, bestD] = [c, d];
    }
    return best;
  }

  /** The building whose footprint holds p (the first, if they overlap); null if none. */
  buildingAt(p: Point2): BuildingData | null {
    for (const b of this.buildings) {
      const dx = p[0] - b.at[0];
      const dy = p[1] - b.at[1];
      // its front faces `facing`: along is towards the front, across is to its right
      const along = dx * sinDeg(b.facing) - dy * cosDeg(b.facing);
      const across = dx * cosDeg(b.facing) + dy * sinDeg(b.facing);
      if (Math.abs(across) <= b.width / 2 && Math.abs(along) <= b.depth / 2) return b;
    }
    return null;
  }

  toDict(): TerrainData {
    return {
      heights: { ...this.heights, values: [...this.heights.values] },
      ground: { ...this.groundGrid, runs: encodeRuns(this.cells) },
      lines: structuredClone(this.lines) as LineData[],
      crossings: structuredClone(this.crossings) as CrossingData[],
      buildings: structuredClone(this.buildings) as BuildingData[],
      settlements: structuredClone(this.settlements) as SettlementData[],
      landforms: structuredClone(this.landforms) as LandformData[],
      meta: structuredClone(this.meta),
    };
  }

  static fromDict(data: TerrainData): Terrain {
    return new Terrain(data);
  }
}
