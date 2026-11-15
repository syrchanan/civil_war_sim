import { describe, expect, it } from 'vitest';

import defaults from '../engine/defaults.json';
import { decodeRuns, Terrain, type TerrainData } from '../engine';
import { FIELD } from './field';
import { generateTerrain, gradientNoise, TERRAIN_PRESETS } from './terrainGen';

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

describe('generated terrain', () => {
  it('offers the presets from config, in order', () => {
    expect(TERRAIN_PRESETS).toEqual(Object.keys(cfg.presets));
    expect(TERRAIN_PRESETS).toContain('hills');
  });

  it('covers the field with both grids, heights from 0 at the lowest ground, and loads as a Terrain', () => {
    const data = generateTerrain('hills', 1863);
    const extent = (g: { cell: number; columns: number; rows: number }) => [g.columns * g.cell, g.rows * g.cell];
    expect(extent(data.heights)).toEqual([FIELD.width, FIELD.height]);
    expect(extent(data.ground)).toEqual([FIELD.width, FIELD.height]);
    expect(Math.min(...data.heights.values)).toBe(0);
    expect(data.meta).toEqual({ preset: 'hills', seed: 1863, edited: false });
    expect([data.lines, data.crossings, data.buildings, data.settlements]).toEqual([[], [], [], []]);
    expect(new Terrain(data).toDict()).toEqual(data);
    expect(data.heights.values.every((h) => Math.round(h * 10) / 10 === h)).toBe(true);       // a tenth of a yard
  });

  it('heights stay about a hundred cells across; the ground stays 20 yd on any field', () => {
    const big = generateTerrain('hills', 7, { width: 8000, height: 4800 });
    expect([big.heights.cell, big.heights.columns, big.heights.rows]).toEqual([80, 100, 60]);
    expect([big.ground.cell, big.ground.columns, big.ground.rows]).toEqual([20, 400, 240]);
    const small = generateTerrain('hills', 7);
    expect([small.heights.cell, small.ground.cell]).toEqual([20, 20]);
  });

  it('is the same for the same preset and seed, and differs otherwise', () => {
    expect(generateTerrain('hills', 5)).toEqual(generateTerrain('hills', 5));
    expect(generateTerrain('hills', 6).heights).not.toEqual(generateTerrain('hills', 5).heights);
    expect(generateTerrain('hills', 6).ground).not.toEqual(generateTerrain('hills', 5).ground);
  });

  it('flat ground has gentle relief, mountains steep; woods and rough ground take about their shares', () => {
    const relief = (p: string) => Math.max(...generateTerrain(p, 11).heights.values);
    expect(relief('flat')).toBeLessThan(relief('hills'));
    expect(relief('hills')).toBeLessThan(relief('mountains'));
    for (const preset of TERRAIN_PRESETS) {
      const cells = cellsOf(generateTerrain(preset, 11));
      const share = (code: string) => [...cells].filter((g) => g === code).length / cells.length;
      const want = cfg.presets[preset as keyof typeof cfg.presets];
      expect(share('f')).toBeCloseTo(want.forest_share, 2);
      expect(share('r')).toBeCloseTo(want.rough_share, 2);
    }
  });

  it('rough ground is rocky, not steep: it lies on level ground as well as slopes', () => {
    const data = generateTerrain('badlands', 3);
    const t = new Terrain(data);
    const cells = cellsOf(data);
    const slopes: number[] = [];
    for (let i = 0; i < cells.length; i++) {
      if (cells[i] !== 'r') continue;
      const x = ((i % data.ground.columns) + 0.5) * data.ground.cell;
      const y = (Math.floor(i / data.ground.columns) + 0.5) * data.ground.cell;
      slopes.push(t.slopeAt(x, y));
    }
    // the old rule made only ground steeper than 0.12 yd per yd rough
    expect(slopes.some((s) => s < 0.12)).toBe(true);
  });

  it('when the woods take the whole field, nothing is left to be rough', () => {
    const presets = cfg.presets as Record<string, { forest_share: number }>;
    const share = presets.forest.forest_share;
    presets.forest.forest_share = 1;
    try {
      expect(cellsOf(generateTerrain('forest', 2, { width: 500, height: 500 }))).toBe('f'.repeat(625));
    } finally {
      presets.forest.forest_share = share;
    }
  });

  it('refuses an unknown preset', () => {
    expect(() => generateTerrain('swamp', 1)).toThrow('Unknown terrain preset swamp');
  });
});
