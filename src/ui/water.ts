/**
 * Water (Phase E, E3): lakes in the basins the landforms leave, a river across the field along a valley of its own,
 * and streams down the drainage of the heights. Saved as lake ground cells and as stream and river lines with a depth
 * per segment (engine/terrain.ts). Shallow water (a foot or two at most) is a ford, crossable all along; deep water
 * only at a crossing (bridges come with roads, E5; pontoons with the editor, E7). Only + − × ÷ and sqrt.
 */

import type { FieldSize, LandformData, LineData, Point2, Rng } from '../engine';
import { acrossField, Heap, nameFor, type Names, nearest, neighbours, offsetLine } from './landforms';

/** Each heights cell's lake depth (the basin filled to its spill level, less its bed); 0 off the lakes. */
export function lakeDepths(drained: number[], full: number[]): number[] {
  return drained.map((v, i) => full[i] - v);
}

/**
 * How water leaves each heights cell: priority flood from the field's edge, each cell draining to the neighbour that
 * reached it (-1: off the field), which settles flats and lake surfaces without special cases. `order` is the flood's
 * order, sources last; `area` how many cells drain through each (itself included).
 */
export function flowTree(values: number[], columns: number, rows: number): { down: number[]; order: number[]; area: number[] } {
  const down = new Array<number>(values.length).fill(-1);
  const closed = new Array<boolean>(values.length).fill(false);
  const order: number[] = [];
  const heap = new Heap();
  for (let i = 0; i < values.length; i++) {
    const [c, r] = [i % columns, Math.floor(i / columns)];
    if (c === 0 || r === 0 || c === columns - 1 || r === rows - 1) {
      closed[i] = true;
      heap.push([values[i], i]);
    }
  }
  while (heap.size > 0) {
    const [, i] = heap.pop();
    order.push(i);
    for (const n of neighbours(i, columns, rows)) {
      if (closed[n]) continue;
      closed[n] = true;
      down[n] = i;
      heap.push([Math.max(values[n], values[i]), n]);
    }
  }
  const area = new Array<number>(values.length).fill(1);
  for (let k = order.length - 1; k >= 0; k--) {
    const i = order[k];
    if (down[i] >= 0) area[down[i]] += area[i];
  }
  return { down, order, area };
}

/** A line rounded off at its corners (Chaikin's cutting, `passes` times), its ends kept. */
export function smooth(points: Point2[], passes = 2): Point2[] {
  let pts = points;
  for (let p = 0; p < passes && pts.length > 2; p++) {
    const next: Point2[] = [pts[0]];
    for (let k = 0; k + 1 < pts.length; k++) {
      const [a, b] = [pts[k], pts[k + 1]];
      next.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]], [0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]);
    }
    next.push(pts[pts.length - 1]);
    pts = next;
  }
  return pts;
}

/** Points along a line every `step` yards, its ends kept (a last stretch shorter than half a step joins the one before). */
export function resample(points: Point2[], step: number): Point2[] {
  const out: Point2[] = [points[0]];
  let carried = 0; // yards walked since the last point
  for (let k = 0; k + 1 < points.length; k++) {
    const [a, b] = [points[k], points[k + 1]];
    const len = Math.sqrt((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2);
    let at = step - carried;
    while (at < len) {
      out.push([a[0] + ((b[0] - a[0]) * at) / len, a[1] + ((b[1] - a[1]) * at) / len]);
      at += step;
    }
    carried = len - (at - step);
  }
  const end = points[points.length - 1];
  if (out.length > 1 && carried < step / 2) out.pop();
  out.push(end);
  return out;
}

export const lengthOf = (points: Point2[]): number => {
  let total = 0;
  for (let k = 0; k + 1 < points.length; k++) total += Math.sqrt((points[k + 1][0] - points[k][0]) ** 2 + (points[k + 1][1] - points[k][1]) ** 2);
  return total;
};

/** A line's ends carried on, in the direction of its end segments, to the field's left and right edges (x 0 and W). */
export function toEdges(points: Point2[], field: FieldSize): Point2[] {
  const reach = (from: Point2, towards: Point2, x: number): Point2 => {
    const dx = from[0] - towards[0];
    return dx === 0 ? [x, from[1]] : [x, from[1] + ((from[1] - towards[1]) * (x - from[0])) / dx];
  };
  const [a, b] = [points[0], points[1]];
  const [y, z] = [points[points.length - 2], points[points.length - 1]];
  return [reach(a, b, 0), ...points, reach(z, y, field.width)];
}

/** Settings for the river and streams (`terrain` in defaults.json). */
export interface WaterSettings {
  river_width: [number, number];
  river_fords: [number, number];
  river_offset: [number, number];
  river_segment: number;
  stream_min_area: number;
  stream_deep_share: number;
  stream_segment: number;
  stream_min_length: number;
  stream_max: number;
}

/**
 * The river for a field: its line (deep, with a few fords, across from edge to edge) and the valley it runs in, which
 * is baked into the heights so the ground falls to it. On river bluffs it runs along the foot of the steep face; on
 * two ridges and a valley, in the valley; elsewhere across the middle, where the ridges leave most room.
 */
export function riverCourse(landforms: LandformData[], type: string, field: FieldSize, s: WaterSettings, rng: Rng):
  { line: LineData; valley: LandformData } {
  const between = (lo: number, hi: number) => lo + (hi - lo) * rng.random();
  const ridges = landforms.filter((l) => l.kind === 'ridge');
  let axis: Point2[];
  const bluff = type === 'river-bluffs' ? ridges[0] : undefined;
  const vale = type === 'two-ridges' ? landforms.find((l) => l.kind === 'valley') : undefined;
  if (bluff !== undefined) {
    const steepLeft = bluff.spread[0] < bluff.spread[1];
    const out = Math.min(...bluff.spread) + between(...s.river_offset);
    axis = offsetLine(bluff.axis, steepLeft ? out : -out);
  } else if (vale !== undefined) {
    axis = vale.axis;
  } else {
    // of three places across the middle, the one farthest from any ridge's middle
    const mids = ridges.map((r) => r.axis[1][1] / field.height);
    const room = (share: number) => Math.min(1, ...mids.map((m) => Math.abs(m - share)));
    const share = [0.4, 0.5, 0.6].reduce((best, s2) => (room(s2) > room(best) ? s2 : best), 0.5);
    axis = acrossField(share, field, rng);
  }
  const points = resample(smooth(toEdges(axis, field), 2), s.river_segment);
  const segments = points.length - 1;
  const depth: ('shallow' | 'deep')[] = new Array(segments).fill('deep');
  const fords = Math.min(segments, Math.floor(between(s.river_fords[0], s.river_fords[1] + 1)));
  for (let k = 0; k < fords; k++) {
    // a deep segment not yet a ford
    const deep = depth.map((d, i) => (d === 'deep' ? i : -1)).filter((i) => i >= 0);
    depth[deep[Math.floor(rng.random() * deep.length)]] = 'shallow';
  }
  const width = Math.round(between(...s.river_width));
  return {
    line: { id: 'river-1', kind: 'river', points, depth, width },
    valley: { id: 'river-valley', kind: 'valley', axis, rise: between(2, 4), spread: [200, 200] },
  };
}

/** Is a point within reach yards of the river (if any)? */
const nearRiver = (river: LineData | null, p: Point2, reach: number): boolean =>
  river !== null && nearest(river.points, p).d <= reach;

/**
 * Streams down the drainage: every cell draining at least `stream_min_area` square yards carries one. Each is traced
 * from its source until it leaves the field, reaches a lake or the river, or joins a stream already traced (the
 * longest first, so the main stems are whole). Rounded off, cut into segments of `stream_segment` yards, mostly
 * shallow with deep stretches in runs. The shortest are dropped, and at most `stream_max` kept, the biggest
 * catchments first.
 */
export function streams(values: number[], grid: { cell: number; columns: number; rows: number }, lake: boolean[],
  river: LineData | null, s: WaterSettings, field: FieldSize, rng: Rng): LineData[] {
  const { down, area } = flowTree(values, grid.columns, grid.rows);
  const minCells = s.stream_min_area / (grid.cell * grid.cell);
  const wet = area.map((a, i) => a >= minCells && !lake[i]);
  const centre = (i: number): Point2 => [((i % grid.columns) + 0.5) * grid.cell, (Math.floor(i / grid.columns) + 0.5) * grid.cell];
  const fedByStream = new Array<boolean>(values.length).fill(false);
  for (let i = 0; i < values.length; i++) if (wet[i] && down[i] >= 0) fedByStream[down[i]] = true;
  const reach = river === null ? 0 : river.width! / 2 + grid.cell;
  // each source's whole course, before any is cut at a junction
  const courses = [];
  for (let i = 0; i < values.length; i++) {
    if (!wet[i] || fedByStream[i]) continue;
    const cells = [i];
    let end: 'edge' | 'water' = 'edge';
    for (let k = i; ;) {
      const next = down[k];
      if (next < 0) break;
      if (lake[next] || nearRiver(river, centre(next), reach)) {
        cells.push(next);
        end = 'water';
        break;
      }
      cells.push(next);
      k = next;
    }
    courses.push({ cells, end });
  }
  courses.sort((a, b) => b.cells.length - a.cells.length || a.cells[0] - b.cells[0]);
  const taken = new Set<number>();
  const lines: { points: Point2[]; catchment: number }[] = [];
  for (const course of courses) {
    const cut = course.cells.findIndex((c) => taken.has(c));
    const cells = cut < 0 ? course.cells : course.cells.slice(0, cut + 1); // to the junction
    for (const c of cells) taken.add(c);
    let points = cells.map(centre);
    if (cut < 0 && course.end === 'edge') {
      // carried on to the field's edge it left by
      const [x, y] = points[points.length - 1];
      const edge: Point2 = [[x, 0], [x, field.height], [0, y], [field.width, y]]
        .map((p) => [p, Math.abs(p[0] - x) + Math.abs(p[1] - y)] as const).sort((a, b) => a[1] - b[1])[0][0] as Point2;
      points = [...points, edge];
    }
    if (points.length < 2 || lengthOf(points) < s.stream_min_length) continue;
    lines.push({ points: resample(smooth(points, 2), s.stream_segment), catchment: area[cells[cells.length - 1]] });
  }
  lines.sort((a, b) => b.catchment - a.catchment);
  // deep stretches in runs: a shallow stretch turns deep at `p`, a deep one shallow at `q`, deep about `share` of the way
  const q = 0.4;
  const p = (s.stream_deep_share * q) / (1 - s.stream_deep_share);
  return lines.slice(0, s.stream_max).map((l, n) => {
    let deep = false;
    const depth = l.points.slice(1).map(() => {
      deep = deep ? rng.random() >= q : rng.random() < p;
      return deep ? 'deep' as const : 'shallow' as const;
    });
    return { id: `stream-${n + 1}`, kind: 'stream', points: l.points, depth };
  });
}

/** The river named, and each stream at least `minLength` yards long, from surnames not yet used (taken from `left`). */
export function nameWater(lines: LineData[], names: Names, left: string[], minLength: number, rng: Rng): LineData[] {
  return lines.map((l) => {
    if (l.kind === 'stream' && lengthOf(l.points) < minLength) return l;
    const name = nameFor(l.kind, names, left, rng);
    return name === null ? l : { ...l, name };
  });
}
