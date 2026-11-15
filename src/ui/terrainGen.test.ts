import { describe, expect, it } from 'vitest';

import defaults from '../engine/defaults.json';
import { decodeRuns, Terrain, type TerrainData } from '../engine';
import { FIELD } from './field';
import { COVERS, generateTerrain, GROUND_TYPES, groundOf, groundProblem, gradientNoise, RELIEFS, typeName } from './terrainGen';

const cfg = defaults.terrain;
const cellsOf = (t: TerrainData) => decodeRuns(t.ground.runs, t.ground.columns * t.ground.rows);

describe('gradient noise', () => {
  it('is smooth, bounded, zero on the lattice, and the same for the same seed', () => {
    const a = gradientNoise(7);
    const b = gradientNoise(7);
    const c = gradientNoise(8);
    const points = Array.from({ length: 200 }, (_, i) => [i * 0.137, i * 0.291]);
    expect(points.map(([x, y]) => a(x, y))).toEqual(points.map(([x, y]) => b(x, y)));
    expect(points.some(([x, y]) => a(x, y) !== c(x, y))).toBe(true);
    for (const [x, y] of points) expect(Math.abs(a(x, y))).toBeLessThanOrEqual(1);
    expect(a(3, 5)).toBe(0);
    expect(Math.abs(a(1.5, 2.5) - a(1.501, 2.5))).toBeLessThan(0.01);
  });
});

describe('types of ground and their dials', () => {
  it('offers the types, reliefs and covers from config, in order, each type with its own dials', () => {
    expect(GROUND_TYPES).toEqual(Object.keys(cfg.types));
    expect(RELIEFS).toEqual(['flat', 'rolling', 'hilly', 'broken']);
    expect(COVERS).toEqual(['open', 'mixed', 'wooded']);
    expect(typeName('ridge-line')).toBe('A ridge line');
    expect(groundOf('wilderness')).toEqual({ type: 'wilderness', relief: 'rolling', cover: 'wooded' });
  });

  it.each([
    [{ type: 'swamp', relief: 'flat', cover: 'open' }, 'Unknown type of ground swamp'],
    [{ type: 'custom', relief: 'alpine', cover: 'open' }, 'Unknown relief alpine'],
    [{ type: 'custom', relief: 'flat', cover: 'jungle' }, 'Unknown cover jungle'],
  ])('refuses %j', (spec, message) => {
    expect(groundProblem(spec)).toContain(message);
    expect(() => generateTerrain(spec, 1)).toThrow(message);
  });
});

describe('generated terrain', () => {
  const RIDGE = groundOf('ridge-line');

  it('covers the field with both grids, heights from 0 at the lowest ground, and loads as a Terrain', () => {
    const data = generateTerrain(RIDGE, 1863);
    const extent = (g: { cell: number; columns: number; rows: number }) => [g.columns * g.cell, g.rows * g.cell];
    expect(extent(data.heights)).toEqual([FIELD.width, FIELD.height]);
    expect(extent(data.ground)).toEqual([FIELD.width, FIELD.height]);
    expect(Math.min(...data.heights.values)).toBe(0);
    expect(data.meta).toEqual({ ...RIDGE, seed: 1863, edited: false });
    expect(data.landforms.map((l) => l.kind)).toEqual(['ridge', 'hill', 'swale']);
    expect([data.crossings, data.buildings, data.settlements]).toEqual([[], [], []]);
    expect(new Terrain(data).toDict()).toEqual(data);
    expect(data.heights.values.every((h) => Math.round(h * 10) / 10 === h)).toBe(true);       // a tenth of a yard
  });

  it('heights stay about a hundred cells across; the ground stays 20 yd on any field', () => {
    const big = generateTerrain(RIDGE, 7, { width: 8000, height: 4800 });
    expect([big.heights.cell, big.heights.columns, big.heights.rows]).toEqual([80, 100, 60]);
    expect([big.ground.cell, big.ground.columns, big.ground.rows]).toEqual([20, 400, 240]);
    const small = generateTerrain(RIDGE, 7);
    expect([small.heights.cell, small.ground.cell]).toEqual([20, 20]);
  });

  it('is the same for the same spec and seed, and differs otherwise', () => {
    expect(generateTerrain(RIDGE, 5)).toEqual(generateTerrain(RIDGE, 5));
    expect(generateTerrain(RIDGE, 6).heights).not.toEqual(generateTerrain(RIDGE, 5).heights);
    expect(generateTerrain(RIDGE, 6).ground).not.toEqual(generateTerrain(RIDGE, 5).ground);
  });

  it('realistic heights: flat ground a few yards, a ridge line tens, broken ground the most', () => {
    const top = (relief: string) => Math.max(...generateTerrain({ ...RIDGE, relief }, 11).heights.values);
    expect(top('flat')).toBeLessThan(10);
    expect(top('flat')).toBeLessThan(top('rolling'));
    expect(top('rolling')).toBeLessThan(top('hilly'));
    expect(top('hilly')).toBeGreaterThan(10);
    expect(top('hilly')).toBeLessThan(top('broken'));
    expect(top('broken')).toBeLessThan(60);
  });

  it('the ridge line\'s crest stands above the ground before and behind it', () => {
    const data = generateTerrain(RIDGE, 3);
    const t = new Terrain(data);
    const [ridge] = data.landforms;
    const [x, y] = ridge.axis[1];
    expect(t.heightAt(x, y)).toBeGreaterThan(t.heightAt(x, y - 400) + 5);
    expect(t.heightAt(x, y)).toBeGreaterThan(t.heightAt(x, y + 400) + 5);
  });

  it('significant landforms are named; river bluffs get a cliff', () => {
    expect(generateTerrain(RIDGE, 2).landforms[0].name).toMatch(/Ridge$/);
    const bluffs = generateTerrain(groundOf('river-bluffs'), 2);
    expect(bluffs.lines.map((l) => l.kind)).toEqual(['cliff']);
    expect(generateTerrain(groundOf('rolling-farmland'), 2).lines).toEqual([]);
  });

  it('woods and rough ground take their cover\'s shares; broken relief adds rough ground', () => {
    for (const cover of COVERS) {
      const want = cfg.cover[cover as keyof typeof cfg.cover];
      for (const relief of ['rolling', 'broken']) {
        const cells = cellsOf(generateTerrain({ type: 'custom', relief, cover }, 11));
        const share = (code: string) => [...cells].filter((g) => g === code).length / cells.length;
        const bonus = cfg.relief[relief as keyof typeof cfg.relief].rough_bonus;
        expect(share('f')).toBeCloseTo(want.forest_share, 2);
        expect(share('r')).toBeCloseTo(want.rough_share + bonus, 2);
      }
    }
  });

  it('woods follow the landforms: more on the heights than in the low ground', () => {
    const data = generateTerrain({ type: 'custom', relief: 'hilly', cover: 'mixed' }, 4);
    const t = new Terrain(data);
    const cells = cellsOf(data);
    const top = Math.max(...data.heights.values);
    let [high, highWoods, low, lowWoods] = [0, 0, 0, 0];
    for (let i = 0; i < cells.length; i++) {
      const h = t.heightAt(((i % data.ground.columns) + 0.5) * 20, (Math.floor(i / data.ground.columns) + 0.5) * 20) / top;
      if (h > 0.6) [high, highWoods] = [high + 1, highWoods + (cells[i] === 'f' ? 1 : 0)];
      if (h < 0.3) [low, lowWoods] = [low + 1, lowWoods + (cells[i] === 'f' ? 1 : 0)];
    }
    expect(highWoods / high).toBeGreaterThan(1.5 * (lowWoods / low));
  });

  it('when the woods take the whole field, nothing is left to be rough', () => {
    const covers = cfg.cover as Record<string, { forest_share: number }>;
    const share = covers.wooded.forest_share;
    covers.wooded.forest_share = 1;
    try {
      expect(cellsOf(generateTerrain({ type: 'wilderness', relief: 'rolling', cover: 'wooded' }, 2, { width: 500, height: 500 })))
        .toBe('f'.repeat(625));
    } finally {
      covers.wooded.forest_share = share;
    }
  });

  it('a field with no rise at all (no landforms, no noise) is level, its woods placed by noise alone', () => {
    const flat = cfg.relief.flat as { noise: number; count: Record<string, number> };
    const saved = structuredClone(flat);
    flat.noise = 0;
    flat.count = { ridges: 0, hills: 0, valleys: 0, swells: 0 };
    try {
      const data = generateTerrain({ type: 'custom', relief: 'flat', cover: 'mixed' }, 1, { width: 500, height: 500 });
      expect(data.landforms).toEqual([]);
      expect(data.heights.values.every((h) => h === 0)).toBe(true);
      expect(cellsOf(data)).toContain('f');
    } finally {
      Object.assign(flat, saved);
    }
  });
});
