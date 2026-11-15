/**
 * The client's terrain generator (positions pass P4, Phase E): the ground for a new battle, as the terrain saved in
 * the state file (engine/terrain.ts reads it). Generated once, here only; a saved battle carries its
 * terrain, so replays never regenerate it.
 *
 * Elevation follows the former Python map pipeline's elevation stage, with its presets (`terrain.presets` in
 * defaults.json): fractal Brownian motion over gradient noise, normalised, raised to the preset's exponent,
 * base + (shaped − 0.5) × range feet; positions are converted from yards to map units and heights from feet to
 * yards above the lowest ground. Woods come from a second noise field and rough (rocky) ground from a third, each at
 * the preset's share of the field (`terrain` in defaults.json).
 */

import defaults from '../engine/defaults.json';
import { encodeRuns, Rng, type TerrainData } from '../engine';
import type { FieldSize } from '../engine';
import { FIELD } from './field';

const cfg = defaults.terrain;
type Preset = keyof typeof cfg.presets;

export const TERRAIN_PRESETS: readonly string[] = Object.keys(cfg.presets);

const GRADIENTS: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1],
  [Math.SQRT1_2, Math.SQRT1_2], [-Math.SQRT1_2, Math.SQRT1_2], [Math.SQRT1_2, -Math.SQRT1_2], [-Math.SQRT1_2, -Math.SQRT1_2]];

const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

/** 2D gradient (Perlin) noise from a seed: smooth, about -1 to 1, 0 at whole-number points. */
export function gradientNoise(seed: number): (x: number, y: number) => number {
  const rng = new Rng(seed);
  const perm = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng.random() * (i + 1));
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  const hash = (i: number, j: number) => perm[(perm[i & 255] + j) & 255] & 7;
  const dot = (i: number, j: number, dx: number, dy: number) => {
    const [gx, gy] = GRADIENTS[hash(i, j)];
    return gx * dx + gy * dy;
  };
  return (x, y) => {
    const i = Math.floor(x);
    const j = Math.floor(y);
    const fx = x - i;
    const fy = y - j;
    const u = fade(fx);
    const v = fade(fy);
    const a = dot(i, j, fx, fy) + u * (dot(i + 1, j, fx - 1, fy) - dot(i, j, fx, fy));
    const b = dot(i, j + 1, fx, fy - 1) + u * (dot(i + 1, j + 1, fx - 1, fy - 1) - dot(i, j + 1, fx, fy - 1));
    // the largest a 2D gradient noise reaches is sqrt(1/2): scale it to about -1 to 1
    return Math.max(-1, Math.min(1, (a + v * (b - a)) * Math.SQRT2));
  };
}

interface Octaves {
  octaves: number;
  persistence: number;
  lacunarity: number;
  scale: number;
}

/** Fractal Brownian motion: octaves of noise, each finer and fainter, normalised to about -1 to 1. */
function fbm(noise: (x: number, y: number) => number, p: Octaves, x: number, y: number): number {
  let total = 0;
  let frequency = 1;
  let amplitude = 1;
  let max = 0;
  for (let k = 0; k < p.octaves; k++) {
    total += noise((x * frequency) / p.scale, (y * frequency) / p.scale) * amplitude;
    max += amplitude;
    amplitude *= p.persistence;
    frequency *= p.lacunarity;
  }
  return total / max;
}

/** The value at `share` of the way down the sorted values: that share of them is at or above it. */
export function threshold(values: number[], share: number): number {
  if (share <= 0) return Infinity;
  const sorted = [...values].sort((a, b) => b - a);
  return sorted[Math.max(0, Math.round(share * values.length) - 1)];
}

/**
 * A new battle's ground from a preset (`terrain.presets` in defaults.json) and a seed, over the battle's field.
 * Heights are a coarse grid (about `heights_across` cells across: they are smooth and interpolated anyway); the
 * ground is a fixed `cell` (20 yd) on any field, so a wood's edge or a rocky outcrop is as sharp on a large field as
 * on a small one. Woods take their share of the field, then rough (rocky) ground its share of what is left, each
 * from its own noise: rough ground no longer follows the slope, which the engine reads from the heights.
 */
export function generateTerrain(preset: string, seed: number, field: FieldSize = FIELD): TerrainData {
  if (!(preset in cfg.presets)) throw new Error(`Unknown terrain preset ${preset}; one of ${TERRAIN_PRESETS.join(', ')}.`);
  const elevation = cfg.elevation[preset as Preset];
  const { forest_share: forestShare, rough_share: roughShare } = cfg.presets[preset as Preset];

  const hCell = Math.max(cfg.cell, Math.round(field.width / cfg.heights_across));
  const hGrid = { cell: hCell, columns: Math.round(field.width / hCell), rows: Math.round(field.height / hCell) };
  const land = gradientNoise(seed);
  const feet: number[] = [];
  for (let r = 0; r < hGrid.rows; r++) {
    for (let c = 0; c < hGrid.columns; c++) {
      const n = fbm(land, elevation, ((c + 0.5) * hCell) / cfg.yards_per_unit, ((r + 0.5) * hCell) / cfg.yards_per_unit);
      const shaped = ((n + 1) / 2) ** elevation.exponent;
      feet.push(elevation.base_elevation + (shaped - 0.5) * elevation.elevation_range);
    }
  }
  const low = Math.min(...feet);
  const heights = feet.map((f) => Math.round(((f - low) / cfg.feet_per_yard) * 10) / 10);

  const gGrid = { cell: cfg.cell, columns: Math.round(field.width / cfg.cell), rows: Math.round(field.height / cfg.cell) };
  const woods = gradientNoise((seed ^ 0x5bd1e995) >>> 0); // unsigned: seeds go up to 2^32 - 1
  const rocks = gradientNoise((seed ^ 0x27d4eb2f) >>> 0);
  const patches = (scale: number) => ({ octaves: 3, persistence: 0.5, lacunarity: 2, scale });
  const woodiness: number[] = [];
  const rockiness: number[] = [];
  for (let r = 0; r < gGrid.rows; r++) {
    for (let c = 0; c < gGrid.columns; c++) {
      const x = (c + 0.5) * cfg.cell;
      const y = (r + 0.5) * cfg.cell;
      woodiness.push(fbm(woods, patches(cfg.forest_scale), x, y));
      rockiness.push(fbm(rocks, patches(cfg.rough_scale), x, y));
    }
  }
  const n = woodiness.length;
  const forestCut = threshold(woodiness, forestShare);
  const left = rockiness.filter((_, i) => woodiness[i] < forestCut);
  // rough ground is its share of the whole field, taken from what the woods left
  const roughCut = threshold(left, Math.min(1, (roughShare * n) / Math.max(1, left.length)));
  let ground = '';
  for (let i = 0; i < n; i++) ground += woodiness[i] >= forestCut ? 'f' : rockiness[i] >= roughCut ? 'r' : 'o';

  return {
    heights: { ...hGrid, values: heights }, ground: { ...gGrid, runs: encodeRuns(ground) },
    lines: [], crossings: [], buildings: [], settlements: [], landforms: [], meta: { preset, seed, edited: false },
  };
}
