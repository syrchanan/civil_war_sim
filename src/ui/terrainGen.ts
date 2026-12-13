/**
 * The client's terrain generator (positions pass P4, Phase E): the ground for a new battle, as the terrain saved in
 * the state file (engine/terrain.ts reads it). Generated once, here only; a saved battle carries its terrain, so
 * replays never regenerate it.
 *
 * The ground is chosen by a spec: a named type (`terrain.types` in defaults.json: a ridge line, river bluffs…), which
 * places the landforms (landforms.ts), and five dials: relief (how high and how many), cover (how much woods and
 * rough ground), water, settlement and roads. A type gives its own default dials, the admin's starting point.
 * Heights are the landforms over gentle noise, with hollows filled so the ground drains; woods and rough (rocky) ground come from noise fields of
 * their own, weighted to follow the landforms, each at the cover's share of the field.
 */

import defaults from '../engine/defaults.json';
import { encodeRuns, heightOn, Rng, slopeOn, type TerrainData } from '../engine';
import type { FieldSize } from '../engine';
import { FIELD } from './field';
import { bake, cliffsOf, fillHollows, layout, nameLandforms, nearest, type Relief } from './landforms';
import { type Land, settle, type SettlementSettings } from './settlements';
import { lay, type RoadKind, type RoadSettings } from './roads';
import { lakeDepths, nameWater, riverCourse, streams, type WaterSettings } from './water';

const cfg = defaults.terrain;

/** The ground for a new battle: a named type of ground and its five dials. */
export interface GroundSpec {
  type: string;
  relief: string;
  cover: string;
  water: string;
  settlement: string;
  roads: string;
}

export const GROUND_TYPES: readonly string[] = Object.keys(cfg.types);
export const RELIEFS: readonly string[] = Object.keys(cfg.relief);
export const COVERS: readonly string[] = Object.keys(cfg.cover);
export const WATERS: readonly string[] = Object.keys(cfg.water);
export const SETTLEMENTS: readonly string[] = Object.keys(cfg.settlement);
export const ROADS: readonly string[] = Object.keys(cfg.roads);

/** A type's name to show ('A ridge line'). */
export const typeName = (type: string): string => (cfg.types as Record<string, { name: string }>)[type].name;

/** A type with its own default dials. */
export function groundOf(type: string): GroundSpec {
  const t = (cfg.types as Record<string, Omit<GroundSpec, 'type'>>)[type];
  return { type, relief: t.relief, cover: t.cover, water: t.water, settlement: t.settlement, roads: t.roads };
}

/** What is wrong with a spec (an unknown type or dial), or null. */
export function groundProblem(spec: GroundSpec): string | null {
  if (!GROUND_TYPES.includes(spec.type)) return `Unknown type of ground ${spec.type}; one of ${GROUND_TYPES.join(', ')}.`;
  if (!RELIEFS.includes(spec.relief)) return `Unknown relief ${spec.relief}; one of ${RELIEFS.join(', ')}.`;
  if (!COVERS.includes(spec.cover)) return `Unknown cover ${spec.cover}; one of ${COVERS.join(', ')}.`;
  if (!WATERS.includes(spec.water)) return `Unknown water ${spec.water}; one of ${WATERS.join(', ')}.`;
  if (!SETTLEMENTS.includes(spec.settlement)) return `Unknown settlement ${spec.settlement}; one of ${SETTLEMENTS.join(', ')}.`;
  if (!ROADS.includes(spec.roads)) return `Unknown roads ${spec.roads}; one of ${ROADS.join(', ')}.`;
  return null;
}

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
 * A new battle's ground from a spec and a seed, over the battle's field. Heights are a coarse grid (about
 * `heights_across` cells across); the ground is a fixed `cell` (20 yd) on any field, so a wood's edge or a rocky
 * outcrop is as sharp on a large field as on a small one.
 */
export function generateTerrain(spec: GroundSpec, seed: number, field: FieldSize = FIELD): TerrainData {
  const problem = groundProblem(spec);
  if (problem !== null) throw new Error(problem);
  const relief = (cfg.relief as unknown as Record<string, Relief>)[spec.relief];
  const cover = (cfg.cover as Record<string, { forest_share: number; rough_share: number }>)[spec.cover];
  const water = (cfg.water as Record<string, { lakes: boolean; streams: boolean; river: boolean }>)[spec.water];
  const settings = cfg as unknown as WaterSettings;

  const shaping = new Rng((seed ^ 0x68e31da4) >>> 0);
  let placed = layout(spec.type, relief, shaping, field);
  const course = water.river ? riverCourse(placed, spec.type, field, settings, shaping) : null;
  if (course !== null) placed = [...placed, course.valley];
  const naming = new Rng((seed ^ 0x1b56c4e9) >>> 0);
  const surnames = [...cfg.names.surnames]; // one pool: a ridge and a creek never share a family's name
  const landforms = nameLandforms(placed, cfg.names, cfg.name_min_rise, naming, surnames);

  const hCell = Math.max(cfg.cell, Math.round(field.width / cfg.heights_across));
  const hGrid = { cell: hCell, columns: Math.round(field.width / hCell), rows: Math.round(field.height / hCell) };
  const land = gradientNoise(seed);
  const gentle = { octaves: 3, persistence: 0.5, lacunarity: 2, scale: cfg.noise_scale };
  const baked = bake(landforms, hGrid, (x, y) => relief.noise * fbm(land, gentle, x, y));
  // every hollow filled to where it spills; a lake's surface is that level, over the basin left as it was
  const full = fillHollows(baked, hGrid.columns, hGrid.rows, Infinity, 0);
  const drained = water.lakes ? fillHollows(baked, hGrid.columns, hGrid.rows, cfg.basin_min_cells, cfg.basin_min_depth) : full;
  const depth = { ...hGrid, values: lakeDepths(drained, full) };
  const low = Math.min(...full);
  const heights = { ...hGrid, values: full.map((v) => Math.round((v - low) * 10) / 10) };

  const gGrid = { cell: cfg.cell, columns: Math.round(field.width / cfg.cell), rows: Math.round(field.height / cfg.cell) };
  const woods = gradientNoise((seed ^ 0x5bd1e995) >>> 0); // unsigned: seeds go up to 2^32 - 1
  const rocks = gradientNoise((seed ^ 0x27d4eb2f) >>> 0);
  const patches = (scale: number) => ({ octaves: 3, persistence: 0.5, lacunarity: 2, scale });
  const top = Math.max(...heights.values);
  const f = cfg.follow;
  const lake: boolean[] = [];
  const woodiness: number[] = [];
  const rockiness: number[] = [];
  for (let r = 0; r < gGrid.rows; r++) {
    for (let c = 0; c < gGrid.columns; c++) {
      const x = (c + 0.5) * cfg.cell;
      const y = (r + 0.5) * cfg.cell;
      // the shore follows the basin smoothly, not the coarse heights cells
      lake.push(heightOn(depth, x, y) > cfg.lake_min_depth);
      // woods to the slopes and heights (valleys left open as farmland), rocks to steep ground and knobs
      const h = top === 0 ? 0 : heightOn(heights, x, y) / top;
      const s = Math.min(1, slopeOn(heights, x, y) / f.slope_ref);
      woodiness.push(fbm(woods, patches(cfg.forest_scale), x, y) + f.wood_height * h + f.wood_slope * s);
      rockiness.push(fbm(rocks, patches(cfg.rough_scale), x, y) + f.rock_height * h + f.rock_slope * s);
    }
  }
  // woods and rough ground take their shares of the whole field, from the land the lakes leave
  const n = woodiness.length;
  const share = (want: number, from: number) => Math.min(1, (want * n) / Math.max(1, from));
  const dry = woodiness.filter((_, i) => !lake[i]);
  const forestCut = threshold(dry, share(cover.forest_share, dry.length));
  const open = rockiness.filter((_, i) => !lake[i] && woodiness[i] < forestCut);
  const roughCut = threshold(open, share(cover.rough_share + relief.rough_bonus, open.length));
  const ground: string[] = [];
  for (let i = 0; i < n; i++) ground.push(lake[i] ? 'l' : woodiness[i] >= forestCut ? 'f' : rockiness[i] >= roughCut ? 'r' : 'o');

  const flowing = new Rng((seed ^ 0x3c6ef372) >>> 0);
  const river = course === null ? null : course.line;
  const brooks = water.streams
    ? streams(heights.values, hGrid, depth.values.map((d) => d > 0), river, settings, field, flowing) : [];
  const watercourses = nameWater([...(river === null ? [] : [river]), ...brooks], cfg.names, surnames,
    cfg.stream_name_min_length, naming);

  // farms, a village or a town: on the ground as it now is (built-up cells and cleared farmyards change it)
  const cliffs = cliffsOf(landforms, cfg.cliff_slope);
  const place: Land = { field, heights, ...gGrid, ground, river, streams: brooks, cliffs };
  const type = (cfg.types as Record<string, { farm_factor?: number }>)[spec.type];
  // on river bluffs the town stands by the river on the bluff's side, below it
  const bluff = spec.type === 'river-bluffs' && river !== null ? landforms.find((l) => l.kind === 'ridge') : undefined;
  const settled = settle(place, (cfg.settlement as Record<string, { farms: boolean; centre: string | null }>)[spec.settlement],
    cfg as unknown as SettlementSettings, cfg.names, surnames, new Rng((seed ^ 0x9e3779b9) >>> 0), {
      farmFactor: type.farm_factor ?? 1, broken: spec.relief === 'broken',
      byRiver: bluff === undefined ? null : nearest(river!.points, bluff.axis[1]).side,
    });
  // roads and a railway over all of it, on dice of their own: with none, the rest is as it would have been
  const laid = lay({ ...place, river: watercourses.find((w) => w.kind === 'river') ?? null,
    streams: watercourses.filter((w) => w.kind === 'stream') }, settled.settlements,
    settled.buildings, settled.fences, (cfg.roads as unknown as Record<string, RoadKind>)[spec.roads], cfg as unknown as RoadSettings,
    // a pool of their own: a large field's farms can use every surname, and a road may share one with a farm on it
    cfg.names, [...cfg.names.surnames], new Rng((seed ^ 0x85ebca6b) >>> 0));
  return {
    heights, ground: { ...gGrid, runs: encodeRuns(ground.join('')) },
    lines: [...cliffs, ...watercourses, ...laid.fences, ...laid.ways], crossings: laid.crossings, buildings: settled.buildings,
    settlements: settled.settlements, landforms, meta: { ...spec, seed, edited: false },
  };
}
