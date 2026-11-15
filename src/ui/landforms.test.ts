import { describe, expect, it } from 'vitest';

import defaults from '../engine/defaults.json';
import { heightOn, type LandformData, Rng } from '../engine';
import { bake, cliffsOf, fillHollows, layout, nameLandforms, nearest, profile, type Relief, shapeAt } from './landforms';

const RELIEF = defaults.terrain.relief as unknown as Record<string, Relief>;
const FIELD = { width: 2000, height: 1200 };

describe('the profile', () => {
  it('is 1 at the crest, falls smoothly, and is 0 at the foot and beyond', () => {
    expect([profile(0), profile(0.5), profile(1), profile(2)]).toEqual([1, 0.5, 0, 0]);
    expect(profile(0.25)).toBeGreaterThan(profile(0.5));
    expect(profile(0.3, 0.4)).toBe(1);                          // within a level top
    expect(profile(0.7, 0.4)).toBeCloseTo(profile(0.5), 12);    // halfway down what is left
  });
});

describe('where a point lies from a line', () => {
  it('its distance, side (north of a line drawn east is its left), and how far along', () => {
    const axis: [number, number][] = [[0, 0], [100, 0], [100, 100]];
    expect(nearest(axis, [50, -10])).toEqual({ d: 10, side: 1, along: 50, length: 200 });
    expect(nearest(axis, [50, 10])).toEqual({ d: 10, side: -1, along: 50, length: 200 });
    expect(nearest(axis, [110, 50])).toMatchObject({ d: 10, side: 1, along: 150 }); // walking south, east is left
    expect(nearest([[5, 5], [5, 5]], [8, 9])).toMatchObject({ d: 5, along: 0, length: 0 });
  });
});

describe('a landform\'s shape', () => {
  const ridge: LandformData = { id: 'r', kind: 'ridge', axis: [[0, 500], [1000, 500]], rise: 10, spread: [100, 40] };

  it('a ridge: its rise on the crest, falling to each side over that side\'s spread, rounded off at its ends', () => {
    expect(shapeAt(ridge, 500, 500)).toBe(10);
    expect(shapeAt(ridge, 500, 450)).toBe(5);    // halfway down the gentle (left, north) side
    expect(shapeAt(ridge, 500, 520)).toBe(5);    // halfway down the steep side
    expect(shapeAt(ridge, 500, 600)).toBe(0);
    expect(shapeAt(ridge, 1050, 500)).toBe(5);   // past its end, round
  });

  it('a valley, saddle or swale lowers the ground; a spur runs out at its tip; a plateau has a level top', () => {
    expect(shapeAt({ ...ridge, kind: 'valley' }, 500, 500)).toBe(-10);
    expect(shapeAt({ id: 's', kind: 'saddle', axis: [[0, 0]], rise: 4, spread: [50, 50] }, 0, 0)).toBe(-4);
    const spur: LandformData = { ...ridge, kind: 'spur' };
    expect([shapeAt(spur, 0, 500), shapeAt(spur, 500, 500), shapeAt(spur, 1000, 500)]).toEqual([10, 5, 0]);
    const plateau: LandformData = { id: 'p', kind: 'plateau', axis: [[0, 0]], rise: 20, spread: [100, 100], top: 0.4 };
    expect([shapeAt(plateau, 30, 0), shapeAt(plateau, 40, 0)]).toEqual([20, 20]);
    expect(shapeAt(plateau, 70, 0)).toBeCloseTo(10, 12);
  });
});

describe('baking the heights', () => {
  it('the noise, plus the highest raised landform, less every lowering one', () => {
    const hill = (id: string, x: number, rise: number): LandformData =>
      ({ id, kind: 'hill', axis: [[x, 5]], rise, spread: [100, 100] });
    const swale: LandformData = { id: 's', kind: 'swale', axis: [[5, 5]], rise: 2, spread: [100, 100] };
    const values = bake([hill('a', 5, 10), hill('b', 5, 6), swale], { cell: 10, columns: 2, rows: 1 }, () => 1);
    expect(values[0]).toBe(1 + 10 - 2);           // not 10 + 6
    expect(values[1]).toBeLessThan(values[0]);
  });
});

describe('filling hollows', () => {
  // a 7 × 7 bowl: the rim at 10, a one-cell pit and a wide, deep basin inside
  const grid = (inner: (c: number, r: number) => number) => {
    const v: number[] = [];
    for (let r = 0; r < 7; r++) for (let c = 0; c < 7; c++) v.push(c === 0 || r === 0 || c === 6 || r === 6 ? 10 : inner(c, r));
    return v;
  };

  it('fills a small hollow to where it spills; keeps a big, deep one as a basin', () => {
    const pit = grid((c, r) => (c === 3 && r === 3 ? 2 : 12));
    expect(fillHollows(pit, 7, 7, 4, 1)[3 * 7 + 3]).toBe(12);
    const basin = grid(() => 3);                 // 25 cells, 7 deep
    expect(fillHollows(basin, 7, 7, 4, 1)).toEqual(basin);
    expect(fillHollows(basin, 7, 7, 30, 1)[3 * 7 + 3]).toBe(10); // too few cells to keep
    expect(fillHollows(basin, 7, 7, 4, 8)[3 * 7 + 3]).toBe(10);  // too shallow to keep
  });

  it('then every cell drains to the edge, or lies in a kept basin, along a path that never rises', () => {
    const rng = new Rng(5);
    const values = Array.from({ length: 30 * 20 }, () => rng.random() * 10);
    const filled = fillHollows(values, 30, 20, 1e9, 0);
    expect(drainsAll(filled, 30, 20)).toBe(true);
    expect(drainsAll(values, 30, 20)).toBe(false);
  });
});

/** Can water leave every cell, over the field's edge, by steps that never go up? */
function drainsAll(v: number[], columns: number, rows: number): boolean {
  const out = new Array<boolean>(v.length).fill(false);
  const queue: number[] = [];
  for (let i = 0; i < v.length; i++) {
    const [c, r] = [i % columns, Math.floor(i / columns)];
    if (c === 0 || r === 0 || c === columns - 1 || r === rows - 1) {
      out[i] = true;
      queue.push(i);
    }
  }
  while (queue.length) {
    const i = queue.shift()!;
    const [c, r] = [i % columns, Math.floor(i / columns)];
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const [nc, nr] = [c + dc, r + dr];
      if (nc < 0 || nr < 0 || nc >= columns || nr >= rows) continue;
      const n = nr * columns + nc;
      if (!out[n] && v[n] >= v[i]) {
        out[n] = true;
        queue.push(n);
      }
    }
  }
  return out.every(Boolean);
}

describe('laying out a type of ground', () => {
  const ridges = (forms: LandformData[]) => forms.filter((l) => l.kind === 'ridge');
  /** Mostly along x: runs at least twice as far east–west as north–south, end to end. */
  const across = (l: LandformData) => {
    const [a, b] = [l.axis[0], l.axis[l.axis.length - 1]];
    return Math.abs(b[0] - a[0]) >= 2 * Math.abs(b[1] - a[1]);
  };

  it.each([1, 2, 3, 4, 5])('a ridge line: one ridge across the middle, a knob on it, a swale before it (seed %s)', (seed) => {
    const forms = layout('ridge-line', RELIEF.hilly, new Rng(seed), FIELD);
    expect(forms.map((l) => l.kind)).toEqual(['ridge', 'hill', 'swale']);
    expect(across(forms[0])).toBe(true);
    const ys = forms[0].axis.map((p) => p[1]);
    expect(Math.min(...ys)).toBeGreaterThan(0.2 * FIELD.height);
    expect(Math.max(...ys)).toBeLessThan(0.8 * FIELD.height);
    expect(forms[1].rise).toBeGreaterThan(forms[0].rise);
    expect(new Set(forms.map((l) => l.id)).size).toBe(3);
  });

  it.each([1, 2, 3])('two ridges and a valley, north and south of the middle (seed %s)', (seed) => {
    const forms = layout('two-ridges', RELIEF.hilly, new Rng(seed), FIELD);
    expect(forms.map((l) => l.kind)).toEqual(['ridge', 'ridge', 'valley']);
    expect(ridges(forms).every(across)).toBe(true);
    expect(forms[0].axis[1][1]).toBeLessThan(forms[1].axis[1][1]);
  });

  it.each([1, 2, 3, 4])('river bluffs: one steep face, towards the low ground (seed %s)', (seed) => {
    const [bluff] = layout('river-bluffs', RELIEF.hilly, new Rng(seed), FIELD);
    expect(Math.min(...bluff.spread)).toBeLessThanOrEqual(30);
    expect(Math.max(...bluff.spread)).toBeGreaterThanOrEqual(180);
    const north = bluff.axis[1][1] < FIELD.height / 2;
    expect(bluff.spread[1] < bluff.spread[0]).toBe(north); // a bluff in the north faces south, its right
  });

  it('rolling farmland and the wilderness: only swells and swales', () => {
    for (const type of ['rolling-farmland', 'wilderness']) {
      const forms = layout(type, RELIEF.rolling, new Rng(9), FIELD);
      expect(forms.length).toBeGreaterThanOrEqual(2);
      expect(forms.every((l) => l.kind === 'swell' || l.kind === 'swale')).toBe(true);
    }
  });

  it('custom: the relief\'s counts, more on a bigger field; plateaus now and then', () => {
    const count = (relief: Relief, field = FIELD) => layout('custom', relief, new Rng(4), field).length;
    const c = RELIEF.broken.count;
    expect(count(RELIEF.broken)).toBe(c.ridges + c.hills + c.valleys + c.swells);
    expect(count(RELIEF.broken, { width: 8000, height: 4800 })).toBeGreaterThan(count(RELIEF.broken));
    const kinds = new Set(Array.from({ length: 20 }, (_, s) => layout('custom', RELIEF.broken, new Rng(s), FIELD))
      .flat().map((l) => l.kind));
    expect([...kinds].sort()).toEqual(['hill', 'plateau', 'ridge', 'swale', 'swell', 'valley']);
    expect(layout('custom', RELIEF.broken, new Rng(4), FIELD).filter((l) => l.kind === 'ridge').every(across)).toBe(true);
  });

  it('the same seed lays out the same ground', () => {
    expect(layout('custom', RELIEF.hilly, new Rng(8), FIELD)).toEqual(layout('custom', RELIEF.hilly, new Rng(8), FIELD));
  });
});

describe('naming', () => {
  const names = { surnames: ['Hall', 'Rose'], forms: { ridge: ['{s} Ridge'], hill: ['{s}\'s Hill'] } };
  const form = (kind: LandformData['kind'], rise: number): LandformData =>
    ({ id: `${kind}${rise}`, kind, axis: [[0, 0], [1, 1]], rise, spread: [10, 10] });

  it('names only landforms of significance, each from a surname not yet used', () => {
    const named = nameLandforms([form('ridge', 12), form('hill', 3), form('swell', 20), form('hill', 9), form('ridge', 7)],
      names, 6, new Rng(1));
    expect(named.map((l) => l.name ?? null)).toEqual([
      expect.stringMatching(/^(Hall|Rose) Ridge$/), null, null, expect.stringMatching(/^(Hall|Rose)'s Hill$/), null,
    ]);
    expect(named[0].name!.split(' ')[0]).not.toBe(named[3].name!.split('\'')[0]); // two surnames, then none left
  });
});

describe('cliffs', () => {
  it('along a steep face, with the high ground on the cliff\'s left; none on a gentle one', () => {
    const steep: LandformData = { id: 'b', kind: 'ridge', axis: [[0, 500], [500, 520], [1000, 500]], rise: 15, spread: [200, 20] };
    const [cliff] = cliffsOf([steep], 0.4);
    expect(cliff).toMatchObject({ id: 'cliff-b', kind: 'cliff' });
    const steepLeft = { ...steep, spread: [20, 200] as [number, number] };
    const [other] = cliffsOf([steepLeft], 0.4);
    expect(cliffsOf([{ ...steep, spread: [200, 100] }], 0.4)).toEqual([]);
    expect(cliffsOf([{ id: 'h', kind: 'hill', axis: [[0, 0]], rise: 50, spread: [10, 10] }], 0.4)).toEqual([]);
    // the high side, on the heights the landform makes, is on the left of each segment's middle
    for (const [l, line] of [[steep, cliff], [steepLeft, other]] as const) {
      const h = (x: number, y: number) => shapeAt(l, x, y);
      for (let k = 0; k + 1 < line.points.length; k++) {
        const [a, b] = [line.points[k], line.points[k + 1]];
        const [mx, my] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const [lx, ly] = [(b[1] - a[1]) / len, -(b[0] - a[0]) / len];
        expect(h(mx + lx * 5, my + ly * 5)).toBeGreaterThan(h(mx - lx * 5, my - ly * 5));
      }
    }
  });

  it('a spur\'s face too, with a level top pushing the cliff out', () => {
    const spur: LandformData = { id: 's', kind: 'spur', axis: [[0, 0], [400, 0]], rise: 20, spread: [30, 300], top: 0.5 };
    const [cliff] = cliffsOf([spur], 0.4);
    expect(cliff.points[0][1]).toBeCloseTo(-30 * 0.75, 9); // 3/4 of the steep spread, north (left) of the axis
  });

  it('read on a baked grid, the cliff still has the higher ground on its left', () => {
    const bluff: LandformData = { id: 'b', kind: 'ridge', axis: [[0, 300], [600, 300]], rise: 15, spread: [200, 20] };
    const grid = { cell: 10, columns: 60, rows: 60 };
    const heights = { ...grid, values: bake([bluff], grid, () => 0) };
    const [cliff] = cliffsOf([bluff], 0.4);
    const [a, b] = cliff.points;
    expect(heightOn(heights, (a[0] + b[0]) / 2, a[1] - 20)).toBeGreaterThan(heightOn(heights, (a[0] + b[0]) / 2, a[1] + 20));
  });
});
