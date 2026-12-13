import { describe, expect, it } from 'vitest';

import defaults from '../engine/defaults.json';
import { type BuildingData, type LineData, type Point2, Rng, type SettlementData, Terrain } from '../engine';
import { gridTerrain } from '../engine/testing';
import {
  bedProfile, gapFences, lay, type RoadKind, RoadGrid, type RoadSettings, simplify, waterCrossings,
} from './roads';
import type { Land } from './settlements';

const S = defaults.terrain as unknown as RoadSettings;
const NAMES = defaults.terrain.names;
const NONE: RoadKind = { lanes: false, through: [0, 0], railway: false };
const LANES: RoadKind = { lanes: true, through: [0, 0], railway: false };
const ROADS: RoadKind = { lanes: true, through: [1, 1], railway: false };
const RAILWAY: RoadKind = { lanes: false, through: [0, 0], railway: true };

/** A flat, open 2000 x 1200 yd field (ground cells 20 yd, heights 100 yd), with whatever is given. */
function flatLand(more: Partial<Land> = {}, values?: number[]): Land {
  return {
    field: { width: 2000, height: 1200 },
    heights: { cell: 100, columns: 20, rows: 12, values: values ?? new Array<number>(240).fill(0) },
    cell: 20, columns: 100, rows: 60, ground: new Array<string>(6000).fill('o'),
    river: null, streams: [], cliffs: [], ...more,
  };
}

const RIVER: LineData = { id: 'river-1', kind: 'river', points: [[0, 600], [2000, 600]], depth: ['deep'], width: 40 };
const FORD: LineData = { ...RIVER, points: [[0, 600], [1000, 600], [1200, 600], [2000, 600]], depth: ['deep', 'shallow', 'deep'] };
const STREAM: LineData = { id: 'stream-1', kind: 'stream', points: [[1000, 0], [1000, 1200]], depth: ['shallow'] };
const dist = (a: Point2, b: Point2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const blank = () => gridTerrain(100, 20, 12, new Array<number>(240).fill(0), 'o'.repeat(240));
const flat = (lines: LineData[]) => new Terrain({ ...blank(), lines });

describe('a railway\'s bed', () => {
  it('on level ground lies on it, level all along', () => {
    const { bed, profile } = bedProfile([5, 5, 5, 5], 50, 0.01, 2);
    expect(bed).toEqual([5, 5, 5, 5]);
    expect(profile).toEqual(['level', 'level', 'level']);
  });

  it('never steeper than the grade: in a cut through a rise, on an embankment across a hollow', () => {
    const rise = [0, 0, 4, 10, 4, 0, 0];
    const { bed, profile } = bedProfile(rise, 50, 0.01, 2);
    for (let k = 1; k < bed.length; k++) expect(Math.abs(bed[k] - bed[k - 1])).toBeLessThanOrEqual(0.5 + 1e-9);
    expect(profile).toContain('cut');
    expect(profile).not.toContain('embankment');
    expect(bedProfile(rise.map((h) => 10 - h), 50, 0.01, 2).profile).toContain('embankment');
  });

  it('a steady slope within the grade is followed, level', () => {
    expect(bedProfile([0, 0.4, 0.8, 1.2], 50, 0.01, 2).profile).toEqual(['level', 'level', 'level']);
  });
});

describe('simplify', () => {
  it('drops points within the tolerance, unless the shortcut is not clear', () => {
    const pts: Point2[] = [[0, 0], [10, 1], [20, 0], [30, 50], [40, 0]];
    expect(simplify(pts, 5, () => true)).toEqual([[0, 0], [20, 0], [30, 50], [40, 0]]);
    expect(simplify(pts, 5, () => false)).toEqual(pts);
    expect(simplify([[0, 0], [5, 5]], 5, () => true)).toEqual([[0, 0], [5, 5]]);
    expect(simplify([[0, 0], [3, 4], [0, 0]], 1, () => true)).toEqual([[0, 0], [3, 4], [0, 0]]); // a loop back
  });
});

describe('routing over the ground', () => {
  it('runs nearly straight over open ground, ending where asked', () => {
    const grid = new RoadGrid(flatLand(), [], S);
    const path = grid.route([100, 300], grid.at([1900, 300]), false)!;
    expect(path[0]).toEqual([100, 300]);
    for (const p of path) expect(Math.abs(p[1] - 300)).toBeLessThanOrEqual(S.road_cell);
  });

  it('goes around a lake and a building, never through them', () => {
    const land = flatLand();
    for (let r = 0; r < 50; r++) for (let c = 40; c < 60; c++) land.ground[r * 100 + c] = 'l';
    const house: BuildingData = { id: 'b-1', at: [1000, 1100], width: 12, depth: 8, facing: 0, kind: 'house' };
    const grid = new RoadGrid(land, [house], S);
    const path = grid.route([100, 300], grid.at([1900, 300]), false)!;
    expect(path.some((p) => p[1] > 1000)).toBe(true);
    for (const p of path) expect(land.ground[Math.floor(p[1] / 20) * 100 + Math.floor(p[0] / 20)]).not.toBe('l');
    expect(path.some((p) => grid.at(p) === grid.at(house.at))).toBe(false);
  });

  it('a road bridges deep water, a lane only fords it; none where there is no way at all', () => {
    const deep = new RoadGrid(flatLand({ river: RIVER }), [], S);
    expect(deep.route([1000, 200], deep.at([1000, 1000]), false)).not.toBeNull();
    expect(deep.route([1000, 200], deep.at([1000, 1000]), true)).toBeNull();
    const ford = new RoadGrid(flatLand({ river: FORD }), [], S);
    const lane = ford.route([1000, 200], ford.at([1000, 1000]), true)!;
    expect(lane.some((p) => p[0] > 1000 && p[0] < 1200 && Math.abs(p[1] - 600) < 30)).toBe(true);
  });

  it('prefers the level way round to a steep hill', () => {
    // a hill 30 yd high in the middle of the field
    const values = Array.from({ length: 240 }, (_, i) => {
      const [c, r] = [i % 20, Math.floor(i / 20)];
      return Math.max(0, 30 - 6 * Math.hypot(c - 10, r - 6));
    });
    const grid = new RoadGrid(flatLand({}, values), [], S);
    const path = grid.route([100, 650], grid.at([1900, 650]), false)!;
    expect(Math.max(...path.map((p) => Math.abs(p[1] - 650)))).toBeGreaterThan(200);
  });

  it('to the first of several targets, or null when none can be reached', () => {
    const grid = new RoadGrid(flatLand(), [], S);
    const path = grid.route([500, 500], (i) => grid.onEdge(i), false)!;
    expect(grid.onEdge(grid.at(path[path.length - 1]))).toBe(true);
    expect(grid.route([500, 500], () => false, false)).toBeNull();
  });
});

describe('crossings of water', () => {
  it('a bridge over deep water, a ford through shallow; a railway bridges both', () => {
    const road: LineData = { id: 'road-1', kind: 'road', points: [[500, 0], [500, 1200]] };
    const track: LineData = { id: 'road-2', kind: 'road', points: [[1100, 0], [1100, 1200]], lane: true };
    const rail: LineData = { id: 'railway-1', kind: 'railway', points: [[0, 300], [2000, 300]], profile: ['level'] };
    const found = waterCrossings([road, track, rail], [FORD, STREAM]);
    expect(found).toEqual([
      { line: 'river-1', at: [500, 600], kind: 'bridge', by: 'generator' },
      { line: 'river-1', at: [1100, 600], kind: 'ford', by: 'generator' },
      { line: 'stream-1', at: [1000, 300], kind: 'bridge', by: 'generator' },
    ]);
    // they load: each on its water line
    expect(() => new Terrain({ ...blank(), lines: [FORD, STREAM, road, track, rail], crossings: found }))
      .not.toThrow();
  });
});

describe('gates in fences', () => {
  it('a fence a road crosses is cut there; others are kept; all numbered again', () => {
    const fence: LineData = { id: 'fence-1', kind: 'fence', points: [[0, 100], [200, 100]] };
    const wall: LineData = { id: 'wall-2', kind: 'wall', points: [[0, 900], [200, 900]] };
    const road: LineData = { id: 'road-1', kind: 'road', points: [[100, 0], [100, 500]] };
    const out = gapFences([fence, wall], [road], 8);
    expect(out).toEqual([
      { id: 'fence-1', kind: 'fence', points: [[0, 100], [92, 100]] },
      { id: 'fence-2', kind: 'fence', points: [[108, 100], [200, 100]] },
      { id: 'wall-3', kind: 'wall', points: [[0, 900], [200, 900]] },
    ]);
  });

  it('a yard fence keeps its corners; a stub shorter than a yard is dropped', () => {
    const yard: LineData = { id: 'yard', kind: 'fence', points: [[0, 0], [100, 0], [100, 100], [0, 100]] };
    const lane: LineData = { id: 'road-1', kind: 'road', points: [[50, -50], [50, 50]], lane: true };
    expect(gapFences([yard], [lane], 8).map((l) => l.points)).toEqual([
      [[0, 0], [42, 0]], [[58, 0], [100, 0], [100, 100], [0, 100]],
    ]);
    const stub: LineData = { id: 'f', kind: 'fence', points: [[0, 0], [4, 0]] };
    expect(gapFences([stub], [{ ...lane, points: [[2, -5], [2, 5]] }], 8)).toEqual([]);
  });
});

describe('laying roads and railways', () => {
  const farms: SettlementData[] = [
    { id: 'farm-1', name: 'Ames Farm', kind: 'farm', at: [400, 400] },
    { id: 'farm-2', name: 'Boyd Farm', kind: 'farm', at: [1500, 800] },
  ];
  const village: SettlementData = {
    id: 'village-1', name: 'Cashtown', kind: 'village', at: [1000, 600],
    streets: [[[850, 600], [1150, 600]], [[1000, 450], [1000, 750]]],
  };
  const lay1 = (kind: RoadKind, settlements: SettlementData[], land = flatLand(), fences: LineData[] = [], seed = 5) =>
    lay(land, settlements, [], fences, kind, S, NAMES, [...NAMES.surnames], new Rng(seed));

  it('none: no roads, no railway, no crossings, the fences as they were', () => {
    const fence: LineData = { id: 'fence-1', kind: 'fence', points: [[0, 100], [200, 100]] };
    expect(lay1(NONE, [...farms, village], flatLand(), [fence])).toEqual({ ways: [], crossings: [], fences: [fence] });
  });

  it('lanes: each farm joined to a lane before it or to the field\'s edge; the village\'s streets kept', () => {
    const { ways: out } = lay1(LANES, [...farms, village]);
    const lanes = out.filter((l) => l.lane);
    expect(lanes.length).toBeGreaterThanOrEqual(2);
    expect(out.filter((l) => !l.lane).map((l) => l.points)).toEqual(village.streets);
    const t = flat(out);
    for (const f of farms) expect(t.linesNear(f.at, 1).length).toBeGreaterThan(0);
    for (const l of lanes) {
      const end = l.points[l.points.length - 1];
      const onEdge = end[0] <= 0 || end[1] <= 0 || end[0] >= 2000 || end[1] >= 1200;
      const onWay = t.linesNear(end, 1).some((o) => o.id !== l.id);
      expect(onEdge || onWay).toBe(true);
      expect(l.name).toBeUndefined();
    }
  });

  it('roads: a named through road from edge to edge, along the village\'s street', () => {
    const { ways: out } = lay1(ROADS, [village]);
    const road = out.find((l) => l.name !== undefined)!;
    expect(road.kind).toBe('road');
    const [a, z] = [road.points[0], road.points[road.points.length - 1]];
    const edge = (p: Point2) => p[0] <= 0 || p[1] <= 0 || p[0] >= 2000 || p[1] >= 1200;
    expect(edge(a) && edge(z)).toBe(true);
    expect(dist(a, z)).toBeGreaterThan(1000);
    const street = village.streets!.find((st) => road.points.some((p) => dist(p, st[0]) < 1))!;
    expect(road.points).toContainEqual(street[1]);
    // the other street stays a plain road
    expect(out.filter((l) => l.name === undefined && !l.lane)).toHaveLength(1);
  });

  it('roads with no village: a through road across the field and lanes to it', () => {
    const { ways: out } = lay1(ROADS, farms);
    const road = out.find((l) => !l.lane)!;
    expect(road.name).toMatch(/ (Road|Pike|Turnpike)$/);
    expect(out.filter((l) => l.lane).length).toBeGreaterThanOrEqual(1);
  });

  it('a road over the river gets a bridge; fences it crosses get gates', () => {
    const fence: LineData = { id: 'fence-1', kind: 'fence', points: [[0, 300], [2000, 300]] };
    const out = lay1(ROADS, [{ ...village, at: [1000, 300], streets: [[[1000, 150], [1000, 450]]] }],
      flatLand({ river: RIVER }), [fence]);
    expect(out.crossings.some((c) => c.kind === 'bridge' && c.line === 'river-1')).toBe(true);
    expect(out.fences.length).toBeGreaterThan(1);
    const t = flat(out.fences);
    for (const w of out.ways) {
      for (let k = 0; k + 1 < w.points.length; k++) expect(t.linesCrossing(w.points[k], w.points[k + 1])).toEqual([]);
    }
  });

  it('a railway: edge to edge, a profile per segment, named, sometimes unfinished; the same for the same seed', () => {
    const values = Array.from({ length: 240 }, (_, i) => 20 * Math.max(0, 1 - Math.abs((i % 20) - 10) / 3));
    const land = flatLand({}, values);
    const { ways: out } = lay1(RAILWAY, [], land);
    expect(out).toHaveLength(1);
    const rail = out[0];
    expect(rail.kind).toBe('railway');
    expect(rail.profile).toHaveLength(rail.points.length - 1);
    expect(rail.name).toMatch(/Railroad$/);
    expect(typeof rail.unfinished).toBe('boolean');
    expect(lay1(RAILWAY, [], land)).toEqual(lay1(RAILWAY, [], land));
    const unfinished = Array.from({ length: 30 }, (_, k) => lay1(RAILWAY, [], flatLand(), [], k).ways[0].unfinished);
    expect(unfinished).toContain(true);
    expect(unfinished).toContain(false);
  });

  it('a railway keeps out of a lake', () => {
    const land = flatLand();
    for (let r = 20; r < 40; r++) for (let c = 20; c < 80; c++) land.ground[r * 100 + c] = 'l';
    for (let k = 0; k < 10; k++) {
      const rail = lay1(RAILWAY, [], land, [], k).ways[0];
      for (const p of rail.points) expect(land.ground[Math.min(59, Math.floor(p[1] / 20)) * 100 + Math.min(99, Math.floor(p[0] / 20))]).not.toBe('l');
    }
  });

  it('a farm already on a road needs no lane; with the surnames all used, plain names', () => {
    const onStreet: SettlementData = { id: 'farm-1', name: 'Ames Farm', kind: 'farm', at: [850, 600] };
    const { ways: out } = lay(flatLand(), [village, onStreet], [], [], ROADS, S, NAMES, [], new Rng(1));
    expect(out.filter((l) => l.lane)).toEqual([]);
    expect(out.find((l) => l.name !== undefined)!.name).toBe('The Pike');
    const rail = lay(flatLand(), [], [], [], RAILWAY, S, NAMES, [], new Rng(1)).ways[0];
    expect(rail.name).toBe('The Railroad');
  });

  it('a second village joins the roads; through roads without lanes leave the farms alone', () => {
    const second: SettlementData = { ...village, id: 'village-2', at: [300, 1000], streets: [[[200, 1000], [400, 1000]]] };
    const { ways: out } = lay1({ lanes: false, through: [1, 1], railway: false }, [village, second, ...farms]);
    expect(out.filter((l) => l.lane)).toEqual([]);
    expect(out.map((l) => l.points)).toContainEqual(second.streets![0]);
    const join = out[out.length - 1];
    expect([join.name, join.points[0]]).toEqual([expect.stringMatching(/ (Road|Pike|Turnpike)$/), [200, 1000]]);
  });

  it('a lake across the field: what can\'t get round it is left out', () => {
    const land = flatLand();
    for (let r = 0; r < 60; r++) for (let c = 30; c < 70; c++) land.ground[r * 100 + c] = 'l';
    // no road across the field at all, from anywhere in its middle
    expect(lay1({ lanes: false, through: [2, 2], railway: false }, [], land).ways).toEqual([]);
    // a village beyond it: its street ends at the lake, and the second village can't be joined
    const west: SettlementData = { ...village, at: [300, 600], streets: [[[200, 600], [500, 600]], [[300, 400], [300, 800]]] };
    const east: SettlementData = { ...village, id: 'village-2', at: [1700, 600], streets: [[[1600, 600], [1800, 600]]] };
    const { ways: out } = lay1({ lanes: false, through: [3, 3], railway: false }, [west, east], land);
    const across = out.find((l) => l.points[0][0] === 0 && l.points[0][1] === 600)!;
    expect(across.points[across.points.length - 1]).toEqual([500, 600]);
    expect(out.filter((l) => l.points === east.streets![0] || l.name === undefined).map((l) => l.points)).toEqual([east.streets![0]]);
  });

  it('a street boxed in by lakes at both ends is a road on its own', () => {
    const land = flatLand();
    for (let r = 0; r < 60; r++) for (let c = 0; c < 100; c++) if (c < 40 || c > 60) land.ground[r * 100 + c] = 'l';
    const boxed: SettlementData = { ...village, streets: [[[850, 600], [1150, 600]]] };
    const { ways: out } = lay1(ROADS, [boxed], land);
    expect(out.map((l) => l.points)).toEqual([[[850, 600], [1150, 600]]]);
  });
});
