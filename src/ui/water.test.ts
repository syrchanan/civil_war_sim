import { describe, expect, it } from 'vitest';

import defaults from '../engine/defaults.json';
import { type LandformData, type LineData, type Point2, Rng } from '../engine';
import { flowTree, lakeDepths, lengthOf, nameWater, resample, riverCourse, smooth, streams, toEdges, type WaterSettings } from './water';

const S = defaults.terrain as unknown as WaterSettings;
const FIELD = { width: 2000, height: 1200 };

describe('lakes', () => {
  it('a basin\'s depth is its filled level less its bed; none elsewhere', () => {
    expect(lakeDepths([5, 2, 3, 5], [5, 4, 4, 5])).toEqual([0, 2, 1, 0]);
  });
});

describe('the flow of water', () => {
  it('each cell drains to the neighbour that reached it, off the edge in the end; area sums what drains through', () => {
    // 3 x 3, the edge low on the left: the middle drains left
    const values = [1, 5, 5, 0, 4, 5, 1, 5, 5];
    const { down, order, area } = flowTree(values, 3, 3);
    expect(down[4]).toBe(3);
    expect([0, 1, 2, 3, 5, 6, 7, 8].every((i) => down[i] === -1)).toBe(true);
    expect(order[0]).toBe(3);
    expect(order).toHaveLength(9);
    expect(area[3]).toBe(2);
    expect(area.reduce((a, b) => a + b, 0)).toBe(10);
  });

  it('flats and pits still drain, through the lowest way out', () => {
    // 4 x 3: a two-cell pit inside, the way out on the right
    const values = [9, 9, 9, 9, 9, 0, 0, 2, 9, 9, 9, 9];
    const { down } = flowTree(values, 4, 3);
    expect(down[6]).toBe(7);
    expect(down[5]).toBe(6);
  });
});

describe('lines', () => {
  it('smoothing rounds the corners and keeps the ends; two points are left alone', () => {
    const pts: Point2[] = [[0, 0], [100, 0], [100, 100]];
    const once = smooth(pts, 1);
    expect(once).toEqual([[0, 0], [25, 0], [75, 0], [100, 25], [100, 75], [100, 100]]);
    expect(smooth([[0, 0], [1, 1]], 3)).toEqual([[0, 0], [1, 1]]);
  });

  it('resampling puts a point every step, keeps the ends, and folds in a short last stretch', () => {
    expect(resample([[0, 0], [100, 0]], 40)).toEqual([[0, 0], [40, 0], [80, 0], [100, 0]]);
    expect(resample([[0, 0], [90, 0]], 40)).toEqual([[0, 0], [40, 0], [90, 0]]);   // 10 yd left: folded in
    expect(resample([[0, 0], [30, 0], [30, 0], [30, 50]], 40)).toEqual([[0, 0], [30, 10], [30, 50]]);
    expect(resample([[0, 0], [10, 0]], 40)).toEqual([[0, 0], [10, 0]]);
    expect(lengthOf([[0, 0], [30, 40], [30, 50]])).toBe(60);
  });

  it('carried on to the field\'s left and right edges, along the end segments', () => {
    expect(toEdges([[100, 500], [200, 510], [1900, 600]], FIELD)).toEqual([
      [0, 490], [100, 500], [200, 510], [1900, 600], [2000, expect.closeTo(605.29, 2)],
    ]);
    expect(toEdges([[100, 500], [100, 600]], FIELD)).toEqual([[0, 500], [100, 500], [100, 600], [2000, 600]]);
  });
});

describe('the river', () => {
  const ridge = (y: number, spread: [number, number]): LandformData =>
    ({ id: `r${y}`, kind: 'ridge', axis: [[100, y], [1000, y], [1900, y]], rise: 15, spread });

  it('at the foot of a bluff\'s steep face, past its spread, either side', () => {
    for (const [spread, side] of [[[300, 20], -1], [[20, 300], 1]] as const) {
      const { line, valley } = riverCourse([ridge(500, [...spread])], 'river-bluffs', FIELD, S, new Rng(3));
      const off = valley.axis[1][1] - 500; // y grows southwards: the right of a line drawn east is south
      expect(Math.sign(off)).toBe(-side);
      expect(Math.abs(off)).toBeGreaterThanOrEqual(20 + S.river_offset[0]);
      expect(Math.abs(off)).toBeLessThanOrEqual(20 + S.river_offset[1]);
      expect([line.points[0][0], line.points[line.points.length - 1][0]]).toEqual([0, 2000]);
      expect(line.width).toBeGreaterThanOrEqual(S.river_width[0]);
      expect(line.depth).toHaveLength(line.points.length - 1);
    }
  });

  it('in the valley between two ridges, or across the middle where the ridges leave most room', () => {
    const vale: LandformData = { id: 'v', kind: 'valley', axis: [[0, 600], [1000, 620], [2000, 600]], rise: 5, spread: [100, 100] };
    expect(riverCourse([ridge(300, [100, 100]), vale], 'two-ridges', FIELD, S, new Rng(1)).valley.axis).toEqual(vale.axis);
    const mid = (forms: LandformData[]) => riverCourse(forms, 'ridge-line', FIELD, S, new Rng(2)).valley.axis[1][1] / 1200;
    expect(mid([ridge(600, [100, 100])])).not.toBeCloseTo(0.5, 1);    // a ridge in the middle: off to one side
    expect(Math.abs(mid([]) - 0.5)).toBeLessThan(0.1);                // none: the middle
  });

  it('deep, with one to three fords, never more fords than stretches', () => {
    const counts = new Set<number>();
    for (let seed = 0; seed < 30; seed++) {
      const { line } = riverCourse([], 'custom', FIELD, S, new Rng(seed));
      const fords = line.depth!.filter((d) => d === 'shallow').length;
      counts.add(fords);
      expect(line.depth!.length - fords).toBeGreaterThan(0);
    }
    expect([...counts].sort()).toEqual([1, 2, 3]);
    const short = riverCourse([], 'custom', { width: 500, height: 500 }, { ...S, river_segment: 1000, river_fords: [3, 3] }, new Rng(1));
    expect(short.line.depth).toEqual(short.line.depth!.map(() => 'shallow')); // as many fords as stretches, no more
  });
});

describe('streams', () => {
  // 20 x 10 cells of 20 yd: a valley floor along row 5 falling east, the sides rising to it from the north and south
  const grid = { cell: 20, columns: 20, rows: 10 };
  const vee = Array.from({ length: 200 }, (_, i) => {
    const [c, r] = [i % 20, Math.floor(i / 20)];
    return Math.abs(r - 5) * 3 + (19 - c) * 0.5;
  });
  const dry = new Array<boolean>(200).fill(false);
  const settings = { ...S, stream_min_area: 20 * 400, stream_min_length: 100, stream_max: 10, stream_segment: 40 };

  it('down the valley floor, off the field\'s edge, mostly shallow, one depth a stretch', () => {
    const lines = streams(vee, grid, dry, null, settings, { width: 400, height: 200 }, new Rng(1));
    expect(lines.length).toBeGreaterThan(0);
    const [main] = lines;
    expect(main).toMatchObject({ id: 'stream-1', kind: 'stream' });
    expect(main.points[main.points.length - 1][0]).toBe(400);     // carried to the east edge
    expect(main.depth).toHaveLength(main.points.length - 1);
    const ys = main.points.map((p) => p[1]);
    expect(Math.max(...ys.slice(-3)) - Math.min(...ys.slice(-3))).toBeLessThan(25); // along the floor at the end
  });

  it('stops at a lake or the river; drops the short; keeps the biggest catchments first', () => {
    const lake = dry.map((_, i) => i % 20 === 15 && Math.floor(i / 20) === 5);
    const [toLake] = streams(vee, grid, lake, null, settings, { width: 400, height: 200 }, new Rng(1));
    expect(Math.max(...toLake.points.map((p) => p[0]))).toBeLessThanOrEqual(15 * 20 + 10);
    const river: LineData = { id: 'river-1', kind: 'river', points: [[200, 0], [200, 200]], depth: ['deep'], width: 20 };
    const [toRiver] = streams(vee, grid, dry, river, settings, { width: 400, height: 200 }, new Rng(1));
    expect(Math.max(...toRiver.points.map((p) => p[0]))).toBeLessThanOrEqual(200 + 10 + 20 + 10);
    expect(streams(vee, grid, dry, null, { ...settings, stream_min_length: 1e6 }, { width: 400, height: 200 }, new Rng(1))).toEqual([]);
    const two = streams(vee, grid, dry, null, { ...settings, stream_max: 1 }, { width: 400, height: 200 }, new Rng(1));
    expect(two).toHaveLength(1);
  });

  it('streams that meet join: the second ends where it reaches the first', () => {
    // two valleys, rows 2 and 7, that meet at column 12 and run on east along row 5
    const y = Array.from({ length: 200 }, (_, i) => {
      const [c, r] = [i % 20, Math.floor(i / 20)];
      const floor = c < 12 ? Math.min(Math.abs(r - 2), Math.abs(r - 7)) : Math.abs(r - 5);
      return floor * 3 + (19 - c) * 0.5;
    });
    const lines = streams(y, grid, dry, null, settings, { width: 400, height: 200 }, new Rng(4));
    expect(lines.length).toBeGreaterThanOrEqual(2);
    const ends = lines.map((l) => l.points[l.points.length - 1]);
    expect(ends.filter((p) => p[0] === 400)).toHaveLength(1);     // one runs on to the edge, the other joins it
  });

  it('a stream leaving by the north, south or west edge is carried to that edge', () => {
    for (const [values, edge] of [
      [Array.from({ length: 200 }, (_, i) => Math.floor(i / 20) * 0.5 + Math.abs((i % 20) - 10) * 3), (p: Point2) => p[1] === 0],
      [Array.from({ length: 200 }, (_, i) => (9 - Math.floor(i / 20)) * 0.5 + Math.abs((i % 20) - 10) * 3), (p: Point2) => p[1] === 200],
      [Array.from({ length: 200 }, (_, i) => (i % 20) * 0.5 + Math.abs(Math.floor(i / 20) - 5) * 3), (p: Point2) => p[0] === 0],
    ] as const) {
      const [main] = streams([...values], grid, dry, null, settings, { width: 400, height: 200 }, new Rng(2));
      expect(edge(main.points[main.points.length - 1])).toBe(true);
    }
  });

  it('deep about the configured share of the way, in runs', () => {
    let deep = 0;
    let total = 0;
    for (let seed = 0; seed < 40; seed++) {
      for (const l of streams(vee, grid, dry, null, settings, { width: 400, height: 200 }, new Rng(seed))) {
        deep += l.depth!.filter((d) => d === 'deep').length;
        total += l.depth!.length;
      }
    }
    expect(deep / total).toBeGreaterThan(0.1);
    expect(deep / total).toBeLessThan(0.3);
  });
});

describe('naming the water', () => {
  const names = { surnames: ['Hall', 'Rose'], forms: { river: ['{s} River'], stream: ['{s} Run'] } };
  const line = (kind: 'river' | 'stream', length: number): LineData =>
    ({ id: kind + length, kind, points: [[0, 0], [length, 0]], depth: ['deep'], ...(kind === 'river' ? { width: 30 } : {}) });

  it('the river, and streams long enough, while surnames last', () => {
    const named = nameWater([line('river', 2000), line('stream', 100), line('stream', 900), line('stream', 800)], names,
      ['Hall', 'Rose'], 600, new Rng(1));
    expect(named.map((l) => l.name ?? null)).toEqual([
      expect.stringMatching(/^(Hall|Rose) River$/), null, expect.stringMatching(/^(Hall|Rose) Run$/), null,
    ]);
  });
});
