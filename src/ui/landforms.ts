/**
 * Landforms (Phase E, E2): the ridges, hills and valleys a battle's heights are built from. Each is a shape with a
 * rise and a spread (engine/terrain.ts `LandformData`); a named type of ground places a few across the field
 * (`layout`), significant ones get names, the heights are baked from them over gentle noise (`bake`), and hollows
 * too small for a lake are filled so the ground drains (`fillHollows`). Steep faces get cliff lines (`cliffsOf`).
 * Only + − × ÷ and sqrt: a seed gives the same ground in every browser.
 *
 * On the map y grows southwards: side 0 deploys along the bottom, side 1 along the top, so ridges "across the field"
 * run mostly along x, between them. A line's left is the side to the left of someone walking it as drawn.
 */

import { LANDFORM_LINES, LOWERED, type LandformData, type LineData, type Point2, type Rng } from '../engine';
import type { FieldSize } from '../engine';

export interface Grid {
  cell: number;
  columns: number;
  rows: number;
}

/** 1 within `top`, falling smoothly (smootherstep) to 0 at t = 1 and beyond. */
export function profile(t: number, top = 0): number {
  if (t <= top) return 1;
  if (t >= 1) return 0;
  const u = (t - top) / (1 - top);
  return 1 - u * u * u * (u * (u * 6 - 15) + 10);
}

/**
 * Where p lies from a polyline: its distance, which side (1 left, -1 right, as drawn), how far along the line its
 * nearest point is, and the line's length.
 */
export function nearest(axis: Point2[], p: Point2): { d: number; side: number; along: number; length: number } {
  let best = { d: Infinity, side: 1, along: 0 };
  let length = 0;
  for (let k = 0; k + 1 < axis.length; k++) {
    const [a, b] = [axis[k], axis[k + 1]];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.sqrt(dx * dx + dy * dy);
    const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (len * len)));
    const ex = a[0] + t * dx - p[0];
    const ey = a[1] + t * dy - p[1];
    const d = Math.sqrt(ex * ex + ey * ey);
    if (d < best.d) {
      // y grows southwards: walking east, the left (north) side has a negative cross product
      const cross = dx * (p[1] - a[1]) - dy * (p[0] - a[0]);
      best = { d, side: cross <= 0 ? 1 : -1, along: length + t * len };
    }
    length += len;
  }
  return { ...best, length };
}

/** A landform's height at (x, y): its share of the rise there, negative for those that lower the ground. */
export function shapeAt(l: LandformData, x: number, y: number): number {
  let share: number;
  if ((LANDFORM_LINES as readonly string[]).includes(l.kind)) {
    const n = nearest(l.axis, [x, y]);
    share = profile(n.d / (n.side > 0 ? l.spread[0] : l.spread[1]), l.top);
    // a spur runs down from its root (the first point) to nothing at its tip
    if (l.kind === 'spur') share *= profile(n.along / n.length);
  } else {
    const dx = x - l.axis[0][0];
    const dy = y - l.axis[0][1];
    share = profile(Math.sqrt(dx * dx + dy * dy) / l.spread[0], l.top);
  }
  return (LOWERED.includes(l.kind) ? -1 : 1) * l.rise * share;
}

/**
 * The heights at each cell centre, row by row: the base (gentle noise), plus the highest of the raised landforms
 * there (so overlapping hills don't pile up), less every lowering one.
 */
export function bake(landforms: LandformData[], grid: Grid, base: (x: number, y: number) => number): number[] {
  const values: number[] = [];
  for (let r = 0; r < grid.rows; r++) {
    for (let c = 0; c < grid.columns; c++) {
      const x = (c + 0.5) * grid.cell;
      const y = (r + 0.5) * grid.cell;
      let raised = 0;
      let lowered = 0;
      for (const l of landforms) {
        const h = shapeAt(l, x, y);
        if (h > 0) raised = Math.max(raised, h);
        else lowered += h;
      }
      values.push(base(x, y) + raised + lowered);
    }
  }
  return values;
}

/** A min-heap of [height, cell], ties broken by cell, so filling is the same every time. */
export class Heap {
  private items: [number, number][] = [];

  get size(): number {
    return this.items.length;
  }

  private less(i: number, j: number): boolean {
    const [a, b] = [this.items[i], this.items[j]];
    return a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);
  }

  private swap(i: number, j: number): void {
    [this.items[i], this.items[j]] = [this.items[j], this.items[i]];
  }

  push(item: [number, number]): void {
    this.items.push(item);
    let i = this.items.length - 1;
    while (i > 0 && this.less(i, (i - 1) >> 1)) {
      this.swap(i, (i - 1) >> 1);
      i = (i - 1) >> 1;
    }
  }

  pop(): [number, number] {
    const top = this.items[0];
    const last = this.items.pop()!;
    if (this.items.length > 0) {
      this.items[0] = last;
      let i = 0;
      for (;;) {
        const [l, r] = [2 * i + 1, 2 * i + 2];
        let m = i;
        if (l < this.items.length && this.less(l, m)) m = l;
        if (r < this.items.length && this.less(r, m)) m = r;
        if (m === i) break;
        this.swap(i, m);
        i = m;
      }
    }
    return top;
  }
}

export const neighbours = (i: number, columns: number, rows: number): number[] => {
  const [c, r] = [i % columns, Math.floor(i / columns)];
  const out: number[] = [];
  if (c > 0) out.push(i - 1);
  if (c < columns - 1) out.push(i + 1);
  if (r > 0) out.push(i - columns);
  if (r < rows - 1) out.push(i + columns);
  return out;
};

/**
 * The heights with their hollows filled to the level they spill over (priority flood from the field's edge), so
 * water runs off the field; a hollow of at least `minCells` cells and `minDepth` yards deep is kept, a basin for a
 * lake (E3).
 */
export function fillHollows(values: number[], columns: number, rows: number, minCells: number, minDepth: number): number[] {
  const out = [...values];
  const closed = new Array<boolean>(values.length).fill(false);
  const heap = new Heap();
  for (let i = 0; i < values.length; i++) {
    const [c, r] = [i % columns, Math.floor(i / columns)];
    if (c === 0 || r === 0 || c === columns - 1 || r === rows - 1) {
      closed[i] = true;
      heap.push([out[i], i]);
    }
  }
  while (heap.size > 0) {
    const [level, i] = heap.pop();
    for (const n of neighbours(i, columns, rows)) {
      if (closed[n]) continue;
      closed[n] = true;
      out[n] = Math.max(out[n], level);
      heap.push([out[n], n]);
    }
  }
  // each filled hollow (cells raised, joined side by side): a big, deep one is kept as it was
  const seen = new Array<boolean>(values.length).fill(false);
  for (let i = 0; i < values.length; i++) {
    if (seen[i] || out[i] === values[i]) continue;
    const hollow: number[] = [];
    const stack = [i];
    seen[i] = true;
    while (stack.length) {
      const k = stack.pop()!;
      hollow.push(k);
      for (const n of neighbours(k, columns, rows)) {
        if (!seen[n] && out[n] !== values[n]) {
          seen[n] = true;
          stack.push(n);
        }
      }
    }
    const depth = Math.max(...hollow.map((k) => out[k] - values[k]));
    if (hollow.length >= minCells && depth >= minDepth) for (const k of hollow) out[k] = values[k];
  }
  return out;
}

/** The ranges a relief dial gives landforms (yards) and how many a custom field gets. */
export interface Relief {
  noise: number;
  ridge: [number, number];
  swell: [number, number];
  spread: [number, number];
  count: { ridges: number; hills: number; valleys: number; swells: number };
  rough_bonus: number;
}

const DEFAULT_AREA = 2000 * 1200;

/**
 * An axis across the field (mostly along x) at about `share` of its height: three points, tilted up to about ±8.5°
 * (gentle enough that a ridge across the middle stays clear of the default zones, 30% deep) and bent a little.
 */
export function acrossField(share: number, field: FieldSize, rng: Rng): Point2[] {
  const { width: W, height: H } = field;
  const between = (lo: number, hi: number) => lo + (hi - lo) * rng.random();
  const x0 = W * between(0, 0.15);
  const x2 = W * between(0.85, 1);
  const tilt = between(-0.15, 0.15);
  const y = (x: number) => H * share + (x - W / 2) * tilt;
  const xm = (x0 + x2) / 2;
  return [[x0, y(x0)], [xm, y(xm) + H * between(-0.05, 0.05)], [x2, y(x2)]];
}

/** Each point moved `offset` yards to the left (negative: right) of the line, as drawn. */
export function offsetLine(points: Point2[], offset: number): Point2[] {
  return points.map((p, k) => {
    const a = points[Math.max(0, k - 1)];
    const b = points[Math.min(points.length - 1, k + 1)];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.sqrt(dx * dx + dy * dy);
    // the left normal of (dx, dy), with y growing southwards, is (dy, -dx)
    return [p[0] + (dy / len) * offset, p[1] - (dx / len) * offset];
  });
}

/**
 * The landforms for a named type of ground (or 'custom', from the relief alone), placed across the field from the
 * seed's draws. Ridges run across the field, tilted a little and gently bent.
 */
export function layout(type: string, relief: Relief, rng: Rng, field: FieldSize): LandformData[] {
  const { width: W, height: H } = field;
  const between = (lo: number, hi: number) => lo + (hi - lo) * rng.random();
  const forms: LandformData[] = [];
  const add = (l: Omit<LandformData, 'id'>) => {
    const made = { id: `${l.kind}-${forms.length + 1}`, ...l } as LandformData;
    forms.push(made);
    return made;
  };
  const spread = () => between(...relief.spread);
  const ridgeRise = () => between(...relief.ridge);
  const across = (share: number) => acrossField(share, field, rng);
  const onAxis = (axis: Point2[], f: number): Point2 => {
    const [a, b, c] = axis;
    return f < 0.5 ? [a[0] + (b[0] - a[0]) * f * 2, a[1] + (b[1] - a[1]) * f * 2]
      : [b[0] + (c[0] - b[0]) * (f - 0.5) * 2, b[1] + (c[1] - b[1]) * (f - 0.5) * 2];
  };
  const somewhere = (): Point2 => [W * between(0.1, 0.9), H * between(0.2, 0.8)];
  const swells = (n: number) => {
    for (let k = 0; k < n; k++) {
      const s = between(150, 400);
      add({ kind: rng.random() < 0.6 ? 'swell' : 'swale', axis: [somewhere()], rise: between(...relief.swell), spread: [s, s] });
    }
  };

  if (type === 'ridge-line') {
    const rise = ridgeRise();
    const ridge = add({ kind: 'ridge', axis: across(between(0.35, 0.65)), rise, spread: [spread(), spread()] });
    const s = spread() * 0.8;
    const end = rng.random() < 0.5 ? between(0.1, 0.25) : between(0.75, 0.9);
    add({ kind: 'hill', axis: [onAxis(ridge.axis, end)], rise: rise * between(1.2, 1.5), spread: [s, s] });
    const before = rng.random() < 0.5 ? 1 : -1;
    const [mx, my] = onAxis(ridge.axis, between(0.35, 0.65));
    const sw = Math.max(...ridge.spread) * 1.5;
    add({ kind: 'swale', axis: [[mx, my + before * sw * 1.2]], rise: rise * 0.3, spread: [sw, sw] });
  } else if (type === 'two-ridges') {
    for (const share of [between(0.26, 0.34), between(0.66, 0.74)]) {
      add({ kind: 'ridge', axis: across(share), rise: ridgeRise(), spread: [spread(), spread()] });
    }
    add({ kind: 'valley', axis: across(0.5), rise: ridgeRise() * 0.4, spread: [spread(), spread()] });
  } else if (type === 'river-bluffs') {
    // the bluff's steep face looks down on the low ground where a river will run (E3)
    const north = rng.random() < 0.5;
    const axis = across(north ? between(0.3, 0.4) : between(0.6, 0.7));
    const steep = between(15, 30);
    const gentle = spread() * 1.5;
    add({ kind: 'ridge', axis, rise: ridgeRise() * 1.2, spread: north ? [gentle, steep] : [steep, gentle] });
  } else if (type === 'rolling-farmland') {
    swells(Math.floor(between(3, 7)));
  } else if (type === 'wilderness') {
    swells(Math.floor(between(2, 5)));
  } else {
    const scale = Math.max(1, Math.sqrt((W * H) / DEFAULT_AREA));
    const n = (k: number) => Math.round(k * scale);
    for (let k = 0; k < n(relief.count.ridges); k++) {
      add({ kind: 'ridge', axis: across(between(0.25, 0.75)), rise: ridgeRise(), spread: [spread(), spread()] });
    }
    for (let k = 0; k < n(relief.count.hills); k++) {
      const s = spread();
      const plateau = rng.random() < 0.2;
      add({ kind: plateau ? 'plateau' : 'hill', axis: [somewhere()], rise: ridgeRise() * between(1, 1.5), spread: [s, s],
        ...(plateau ? { top: 0.4 } : {}) });
    }
    for (let k = 0; k < n(relief.count.valleys); k++) {
      const [x, y] = somewhere();
      // any direction: dy is never 0, so the direction is never nothing
      const dx = between(-1, 1);
      const dy = between(0.3, 1) * (rng.random() < 0.5 ? -1 : 1);
      const len = Math.sqrt(dx * dx + dy * dy);
      const reach = Math.min(W, H) * 0.4;
      add({ kind: 'valley', axis: [[x - (dx / len) * reach, y - (dy / len) * reach], [x + (dx / len) * reach, y + (dy / len) * reach]],
        rise: ridgeRise() * 0.5, spread: [spread(), spread()] });
    }
    swells(n(relief.count.swells));
  }
  return forms;
}

/** How names are made: surnames and, per kind, forms with {s} for the surname. */
export interface Names {
  surnames: string[];
  forms: Record<string, string[]>;
}

/** A name for a kind from a surname not yet used (taken from `left`), or null when there are no forms or surnames. */
export function nameFor(kind: string, names: Names, left: string[], rng: Rng): string | null {
  const forms = names.forms[kind];
  if (forms === undefined || left.length === 0) return null;
  const s = left.splice(Math.floor(rng.random() * left.length), 1)[0];
  return forms[Math.floor(rng.random() * forms.length)].replace('{s}', s);
}

/**
 * Landforms of significance (rising at least `minRise` yards, of a kind with forms) named, each from a surname not
 * yet used on this field (taken from `left`, all the surnames unless given); the rest left unnamed.
 */
export function nameLandforms(landforms: LandformData[], names: Names, minRise: number, rng: Rng,
  left: string[] = [...names.surnames]): LandformData[] {
  return landforms.map((l) => {
    const name = l.rise < minRise ? null : nameFor(l.kind, names, left, rng);
    return name === null ? l : { ...l, name };
  });
}

/**
 * Cliff lines along the steep faces of ridges and spurs: where the rise over the steep side's spread is at least
 * `steepness`, a cliff runs along the face's steepest part, drawn so the high side is on its left.
 */
export function cliffsOf(landforms: LandformData[], steepness: number): LineData[] {
  const cliffs: LineData[] = [];
  for (const l of landforms) {
    if (!(l.kind === 'ridge' || l.kind === 'spur')) continue;
    const steepLeft = l.spread[0] < l.spread[1];
    const s = Math.min(...l.spread);
    if (l.rise / s < steepness) continue;
    // smootherstep falls fastest halfway down the slope
    const offset = s * ((l.top ?? 0) + (1 - (l.top ?? 0)) * 0.5);
    const points = offsetLine(l.axis, steepLeft ? offset : -offset);
    // the ridge lies on the cliff's left when the face is on the ridge's right: same direction; else reversed
    cliffs.push({ id: `cliff-${l.id}`, kind: 'cliff', points: steepLeft ? points.reverse() : points });
  }
  return cliffs;
}
