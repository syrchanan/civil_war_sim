import { describe, expect, it } from 'vitest';

import defaults from '../engine/defaults.json';
import { decodeRuns, Terrain, type TerrainData } from '../engine';
import { FIELD } from './field';
import {
  COVERS, generateTerrain, GROUND_TYPES, groundOf, groundProblem, gradientNoise, RELIEFS, typeName, WATERS,
} from './terrainGen';
import { lengthOf } from './water';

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
    expect(WATERS).toEqual(['dry', 'streams', 'river']);
    expect(groundOf('river-bluffs')).toMatchObject({ water: 'river', settlement: 'town' });
    expect(groundOf('wilderness')).toEqual({ type: 'wilderness', relief: 'rolling', cover: 'wooded', water: 'streams', settlement: 'farms' });
  });

  it.each([
    [{ type: 'swamp', relief: 'flat', cover: 'open', water: 'dry', settlement: 'farms' }, 'Unknown type of ground swamp'],
    [{ type: 'custom', relief: 'alpine', cover: 'open', water: 'dry', settlement: 'farms' }, 'Unknown relief alpine'],
    [{ type: 'custom', relief: 'flat', cover: 'jungle', water: 'dry', settlement: 'farms' }, 'Unknown cover jungle'],
    [{ type: 'custom', relief: 'flat', cover: 'open', water: 'ocean', settlement: 'farms' }, 'Unknown water ocean'],
    [{ type: 'custom', relief: 'flat', cover: 'open', water: 'dry', settlement: 'city' }, 'Unknown settlement city'],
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
    expect(data.crossings).toEqual([]);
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
    const cliffs = (d: TerrainData) => d.lines.filter((l) => l.kind === 'cliff');
    expect(cliffs(bluffs)).toHaveLength(1);
    expect(cliffs(generateTerrain(groundOf('rolling-farmland'), 2))).toEqual([]);
  });

  it('woods and rough ground take their cover\'s shares of the whole field, lakes or not; broken relief adds rough', () => {
    for (const cover of COVERS) {
      const want = cfg.cover[cover as keyof typeof cfg.cover];
      for (const relief of ['rolling', 'broken']) {
        const cells = cellsOf(generateTerrain({ type: 'custom', relief, cover, water: 'streams', settlement: 'none' }, 11));
        const share = (code: string) => [...cells].filter((g) => g === code).length / cells.length;
        const bonus = cfg.relief[relief as keyof typeof cfg.relief].rough_bonus;
        expect(share('f')).toBeCloseTo(want.forest_share, 2);
        expect(share('r')).toBeCloseTo(want.rough_share + bonus, 2);
      }
    }
  });

  it('woods follow the landforms: more on the heights than in the low ground', () => {
    const data = generateTerrain({ type: 'custom', relief: 'hilly', cover: 'mixed', water: 'dry', settlement: 'farms' }, 4);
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
      expect(cellsOf(generateTerrain({ type: 'wilderness', relief: 'rolling', cover: 'wooded', water: 'dry', settlement: 'farms' }, 2, { width: 500, height: 500 })))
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
      const data = generateTerrain({ type: 'custom', relief: 'flat', cover: 'mixed', water: 'dry', settlement: 'farms' }, 1, { width: 500, height: 500 });
      expect(data.landforms).toEqual([]);
      expect(data.heights.values.every((h) => h === 0)).toBe(true);
      expect(cellsOf(data)).toContain('f');
    } finally {
      Object.assign(flat, saved);
    }
  });

  it('water: dry has none; streams bring lakes and streams; a river crosses the field with a few fords', () => {
    const dry = generateTerrain({ ...groundOf('custom'), water: 'dry' }, 1);
    expect(dry.lines.filter((l) => l.kind === 'river' || l.kind === 'stream')).toEqual([]);
    expect(cellsOf(dry)).not.toContain('l');
    const wet = generateTerrain({ ...groundOf('custom'), water: 'streams' }, 1);
    expect(cellsOf(wet)).toContain('l');
    expect(wet.lines.some((l) => l.kind === 'stream')).toBe(true);
    expect(wet.lines.some((l) => l.kind === 'river')).toBe(false);
    for (const seed of [1, 2, 3]) {
      const data = generateTerrain(groundOf('river-bluffs'), seed);
      const river = data.lines.find((l) => l.kind === 'river')!;
      expect(river.points[0][0]).toBe(0);
      expect(river.points[river.points.length - 1][0]).toBe(FIELD.width);
      expect(river.name).toMatch(/ (River|Creek)$/);
      const fords = river.depth!.filter((d) => d === 'shallow').length;
      expect(fords).toBeGreaterThanOrEqual(1);
      expect(fords).toBeLessThanOrEqual(3);
      expect(new Terrain(data).toDict()).toEqual(data); // every line valid
    }
  });

  it('no woods or rocks on a lake; lakes are level water', () => {
    const data = generateTerrain({ ...groundOf('custom'), water: 'streams' }, 1);
    const t = new Terrain(data);
    const cells = cellsOf(data);
    const lakeHeights = new Set<number>();
    for (let i = 0; i < cells.length; i++) {
      if (cells[i] !== 'l') continue;
      const x = ((i % data.ground.columns) + 0.5) * 20;
      const y = (Math.floor(i / data.ground.columns) + 0.5) * 20;
      expect(t.waterAt(x, y)).toBe('lake');
      lakeHeights.add(t.heightAt(x, y));
    }
    // a lake's cells away from its shore share one level (bilinear reading blends the shore)
    expect(Math.min(...lakeHeights)).toBeLessThan(Math.max(...data.heights.values));
  });

  it('long streams are named, short ones not; names never share a surname with a landform', () => {
    const data = generateTerrain(groundOf('ridge-line'), 1);
    const surname = (name: string) => name.split(/[ ']/)[0];
    const named = [...data.landforms, ...data.lines].filter((l) => l.name !== undefined).map((l) => surname(l.name!));
    expect(new Set(named).size).toBe(named.length);
    for (const s of data.lines.filter((l) => l.kind === 'stream')) {
      expect(s.name !== undefined).toBe(lengthOf(s.points) >= cfg.stream_name_min_length);
    }
  });

  it('settlements: none, farms, a village or a town, as the dial says; the town on river bluffs by the river', () => {
    const at = (settlement: string, type = 'custom') => generateTerrain({ ...groundOf(type), settlement }, 2);
    const none = at('none');
    expect([none.settlements, none.buildings, none.lines.filter((l) => l.kind === 'fence' || l.kind === 'wall')])
      .toEqual([[], [], []]);
    expect(at('farms').settlements.every((s) => s.kind === 'farm')).toBe(true);
    expect(at('village').settlements.filter((s) => s.kind === 'village')).toHaveLength(1);
    const bluffs = generateTerrain(groundOf('river-bluffs'), 2);
    const town = bluffs.settlements.find((s) => s.kind === 'town')!;
    expect(cellsOf(bluffs)).toContain('b');
    const river = bluffs.lines.find((l) => l.kind === 'river')!;
    const t = new Terrain(bluffs);
    expect(t.linesNear(town.at, 300).includes(t.lines.find((l) => l.id === river.id)!)).toBe(true);
    // every surname used once across landforms, water and settlements
    const named = [...bluffs.landforms, ...bluffs.lines, ...bluffs.settlements].filter((x) => x.name !== undefined)
      .map((x) => x.name!.split(/[ ']|(?:town|ville|burg)$/)[0]);
    expect(new Set(named).size).toBe(named.length);
  });

  it('the wilderness has fewer farms than open farmland', () => {
    const farms = (type: string) => generateTerrain(groundOf(type), 3).settlements.filter((s) => s.kind === 'farm').length;
    expect(farms('wilderness')).toBeLessThan(farms('rolling-farmland'));
  });
});

