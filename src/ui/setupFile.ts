/**
 * The setup file: a battle being set up, saved before round 0 opens (the admins may wait days for the armies). It
 * holds the day's plan, the ground, the zones and both armies as drafts. From round 0 on, the battle state file
 * takes over.
 */

import { DEFAULT_FIELD, type FieldSize, validatePlan, validateOrg } from '../engine';
import type { ZoneRect } from './field';
import type { UnitDraft, UnitType } from './store';
import { type GroundSpec, groundProblem } from './terrainGen';

export const SETUP_FORMAT = 'imperial-generals-setup';
export const SETUP_VERSION = 1;

/** The admin's review of one side's army, before round 0 opens. */
export interface Review {
  file: string | null; // the army file loaded last
  lineProblems: string[]; // its lines that couldn't be read (left out)
  approved: boolean;
  sentBack: boolean;
  note: string; // to the player, sent with the problems
}
export const NEW_REVIEW: Review = { file: null, lineProblems: [], approved: false, sentBack: false, note: '' };

export interface Setup {
  name: string;
  sides: [string, string];
  seed: number;
  ground: GroundSpec | null; // null: an open field
  round_length: number; // minutes
  rounds_planned: number | null;
  start_clock: string | null;
  zones: [ZoneRect, ZoneRect]; // each side's deployment zone, yards
  field: FieldSize;
  units: UnitDraft[];
  review: [Review, Review];
}

const TYPES: (UnitType | null)[] = ['inf', 'cav', 'art', null];
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isText = (v: unknown): v is string => typeof v === 'string';

function readUnit(u: Record<string, unknown>, n: number): UnitDraft {
  const where = `unit ${n + 1}`;
  if (!isText(u.id) || !isText(u.name)) throw new Error(`${where} needs an id and a name.`);
  if (u.side !== 0 && u.side !== 1) throw new Error(`${u.name}: side must be 0 or 1.`);
  if (!TYPES.includes(u.type as UnitType | null)) throw new Error(`${u.name}: unknown type ${String(u.type)}.`);
  if (!(u.subtype === null || isText(u.subtype)) || !isNumber(u.size) || !isText(u.stats)
    || !(u.guns === null || isNumber(u.guns))) {
    throw new Error(`${u.name}: subtype, size, stats or guns is not readable.`);
  }
  return {
    id: u.id, name: u.name, side: u.side, type: u.type as UnitType | null, subtype: u.subtype, size: u.size,
    stats: u.stats, guns: u.guns, org: validateOrg(u.org ?? {}),
  };
}

function readReview(r: unknown): Review {
  const v = (r ?? {}) as Record<string, unknown>;
  if (!(v.file === null || isText(v.file)) || !Array.isArray(v.lineProblems) || !v.lineProblems.every(isText)
    || typeof v.approved !== 'boolean' || typeof v.sentBack !== 'boolean' || !isText(v.note)) {
    throw new Error('A side\'s review is not readable.');
  }
  return { file: v.file, lineProblems: v.lineProblems, approved: v.approved, sentBack: v.sentBack, note: v.note };
}

/** Read a setup file's contents (already parsed); throws what is wrong with it. */
export function readSetup(data: Record<string, unknown>): Setup {
  if (data.version !== SETUP_VERSION) {
    throw new Error(`Unsupported setup file version ${String(data.version)} (expected ${SETUP_VERSION}).`);
  }
  const { name, sides, seed, ground, round_length: length, rounds_planned: rounds, start_clock: clock,
    zones, units } = data;
  if (!isText(name) || !Array.isArray(sides) || sides.length !== 2 || !sides.every(isText)) {
    throw new Error('The setup needs a name and two side names.');
  }
  if (!isNumber(seed) || !isNumber(length)) throw new Error('The setup needs a seed and a round length.');
  let spec: GroundSpec | null = null;
  if (ground !== null) {
    const g = (ground ?? {}) as Record<string, unknown>;
    // roads came later (E5): a setup without them had none, and opens with none, its ground as it was
    if (typeof ground !== 'object' || ![g.type, g.relief, g.cover, g.water, g.settlement, g.roads ?? 'none'].every(isText)) {
      throw new Error('The setup\'s ground must be empty (an open field) or {type, relief, cover, water, settlement, roads}.');
    }
    const read = {
      type: g.type as string, relief: g.relief as string, cover: g.cover as string, water: g.water as string,
      settlement: g.settlement as string, roads: (g.roads ?? 'none') as string,
    };
    const problem = groundProblem(read);
    if (problem !== null) throw new Error(problem);
    spec = read;
  }
  if (!(rounds === null || isNumber(rounds)) || !(clock === null || isText(clock))) {
    throw new Error('Rounds planned and the start clock must be a number and a time, or empty.');
  }
  const isZone = (z: unknown) => typeof z === 'object' && z !== null
    && ['x', 'y', 'w', 'h'].every((k) => isNumber((z as Record<string, unknown>)[k]));
  if (!Array.isArray(zones) || zones.length !== 2 || !zones.every(isZone)) {
    throw new Error('The setup needs a deployment zone {x, y, w, h} for each side.');
  }
  if (!Array.isArray(units)) throw new Error('The setup needs a list of units.');
  if (data.field === undefined || data.field === null) throw new Error('The setup needs a field.');
  // the plan's own check: {width, height}, each 500 to 20000 yards; it leaves out the default field
  const field = validatePlan({ field: data.field }).field ?? DEFAULT_FIELD;
  const review = data.review;
  if (!Array.isArray(review) || review.length !== 2) throw new Error('The setup\'s review must be a list, one per side.');
  const zone = (z: ZoneRect): ZoneRect => ({ x: z.x, y: z.y, w: z.w, h: z.h });
  return {
    zones: [zone(zones[0] as ZoneRect), zone(zones[1] as ZoneRect)],
    name, sides: [sides[0], sides[1]], seed, ground: spec, round_length: length, rounds_planned: rounds, start_clock: clock,
    field: { ...field }, units: units.map((u, n) => readUnit(u as Record<string, unknown>, n)),
    review: [readReview(review[0]), readReview(review[1])],
  };
}
