import { describe, expect, it } from 'vitest';

import defaults from '../engine/defaults.json';
import { type LineData, type Point2, Rng, Terrain } from '../engine';
import { gridTerrain } from '../engine/testing';
import { blocked, candidates, groundOfPoint, type Land, settle, type SettlementSettings, siteScore, turn } from './settlements';

const S = defaults.terrain as unknown as SettlementSettings;
const NAMES = defaults.terrain.names;
const FARMS = { farms: true, centre: null };
const OPTS = { farmFactor: 1, broken: false, byRiver: null };

/** A flat, open 2000 x 1200 yd field (ground cells 20 yd, heights 100 yd), with whatever lines are given. */
function flatLand(more: Partial<Land> = {}, slope = 0): Land {
  const values = Array.from({ length: 20 * 12 }, (_, i) => (i % 20) * 100 * slope);
  return {
    field: { width: 2000, height: 1200 }, heights: { cell: 100, columns: 20, rows: 12, values },
    cell: 20, columns: 100, rows: 60, ground: new Array<string>(6000).fill('o'),
    river: null, streams: [], cliffs: [], ...more,
  };
}

const RIVER: LineData = { id: 'river-1', kind: 'river', points: [[0, 600], [2000, 600]], depth: ['deep'], width: 40 };
const dist = (a: Point2, b: Point2) => Math.hypot(a[0] - b[0], a[1] - b[1]);

describe('where to build', () => {
  it('turn: along a facing and across to its right, as buildings face', () => {
    const p = turn([100, 100], 90, 10, 5); // facing east: along is +x, right is +y
    expect(p[0]).toBeCloseTo(110, 9);
    expect(p[1]).toBeCloseTo(105, 9);
  });

  it('not off the margin, on a lake or built-up ground, in the river, or by a cliff', () => {
    const land = flatLand({ river: RIVER, cliffs: [{ id: 'c', kind: 'cliff', points: [[0, 300], [2000, 300]] }] });
    land.ground[10 * 100 + 10] = 'l';
    land.ground[10 * 100 + 12] = 'b';
    expect(blocked(land, [20, 900])).toBe(true);           // the margin
    expect(blocked(land, [210, 210])).toBe(true);          // the lake cell
    expect(blocked(land, [250, 210])).toBe(true);          // built-up
    expect(blocked(land, [1000, 640])).toBe(true);         // the river, within its half width and 30 yd
    expect(blocked(land, [1000, 320])).toBe(true);         // the cliff
    expect(blocked(land, [1000, 900])).toBe(false);
    expect(groundOfPoint(land, [5000, -5])).toBe('o');      // off the grid: the nearest cell
  });

  it('a site\'s score: none when steep or on a stream; more with open ground about it and water near', () => {
    const stream: LineData = { id: 's', kind: 'stream', points: [[0, 900], [2000, 900]], depth: ['shallow'] };
    const land = flatLand({ streams: [stream] });
    expect(siteScore(land, [1000, 910], 0.08)).toBeNull();
    expect(siteScore(land, [1000, 700], 0.08)).toBeCloseTo(1.3, 9); // all open, within 250 yd of water
    expect(siteScore(land, [1000, 300], 0.08)).toBeCloseTo(1, 9);
    land.ground[15 * 100 + 50] = 'f';
    expect(siteScore(land, [1000, 300], 0.08)).toBeCloseTo(8 / 9, 9);
    for (const i of [13, 15, 17]) for (const j of [48, 50, 52]) land.ground[i * 100 + j] = 'f';
    expect(siteScore(land, [1000, 300], 0.08)).toBeNull(); // too few open cells about it
    expect(siteScore(flatLand({}, 0.1), [1000, 300], 0.08)).toBeNull();
    expect(siteScore(land, [10, 10], 0.08)).toBeNull();
  });

  it('candidates on a 40 yd lattice, best first, the same for the same seed', () => {
    const land = flatLand();
    const a = candidates(land, 0.08, new Rng(1));
    expect(a.length).toBe(48 * 28);
    expect(a.every((c, k) => k === 0 || c.score <= a[k - 1].score)).toBe(true);
    expect(candidates(land, 0.08, new Rng(1))).toEqual(a);
  });
});

describe('farms', () => {
  it('3-5 per square km, spaced apart, each with 2-5 buildings facing as the farm does and a closed yard', () => {
    for (let seed = 0; seed < 5; seed++) {
      const land = flatLand();
      const r = settle(land, FARMS, S, NAMES, [...NAMES.surnames], new Rng(seed), OPTS);
      const farms = r.settlements;
      expect(farms.length).toBeGreaterThanOrEqual(6);
      expect(farms.length).toBeLessThanOrEqual(10);
      for (const f of farms) {
        expect(f).toMatchObject({ kind: 'farm', name: expect.stringMatching(/ Farm$/) });
        const mine = r.buildings.filter((b) => b.settlement === f.id);
        expect(mine.length).toBeGreaterThanOrEqual(2);
        expect(mine.length).toBeLessThanOrEqual(5);
        expect(new Set(mine.map((b) => b.facing)).size).toBe(1);
        expect(mine.map((b) => b.kind).slice(0, 2)).toEqual(['house', 'barn']);
        for (const o of farms) if (o !== f) expect(dist(o.at, f.at)).toBeGreaterThanOrEqual(S.farm_spacing);
      }
      const yards = r.fences.filter((l) => l.points.length === 5);
      expect(yards).toHaveLength(farms.length);
      for (const y of yards) expect(y.points[0]).toEqual(y.points[4]);
      expect(new Set(farms.map((f) => f.name)).size).toBe(farms.length);
      expect(() => new Terrain({ ...gridTerrain(20, 100, 60, Array(6000).fill(0), land.ground.join('')),
        lines: r.fences, buildings: r.buildings, settlements: r.settlements })).not.toThrow();
    }
  });

  it('their fields fenced, about 25-45 lines on a field, mostly rail fences; walls on broken ground', () => {
    let fences = 0;
    let walls = 0;
    let brokenWalls = 0;
    let brokenAll = 0;
    for (let seed = 0; seed < 8; seed++) {
      const r = settle(flatLand(), FARMS, S, NAMES, [...NAMES.surnames], new Rng(seed), OPTS);
      fences += r.fences.length;
      walls += r.fences.filter((l) => l.kind === 'wall').length;
      const b = settle(flatLand(), FARMS, S, NAMES, [...NAMES.surnames], new Rng(seed), { ...OPTS, broken: true });
      brokenAll += b.fences.length;
      brokenWalls += b.fences.filter((l) => l.kind === 'wall').length;
    }
    expect(fences / 8).toBeGreaterThanOrEqual(25);
    expect(fences / 8).toBeLessThanOrEqual(55);
    expect(walls / fences).toBeLessThan(0.25);
    expect(brokenWalls / brokenAll).toBeGreaterThan(walls / fences);
  });

  it('fields stay off water, and rocky ground is walled', () => {
    const land = flatLand({ river: RIVER });
    for (let i = 0; i < land.ground.length; i++) if (i % 3 === 0) land.ground[i] = 'r';
    const r = settle(land, FARMS, S, NAMES, [...NAMES.surnames], new Rng(2), OPTS);
    for (const f of r.fences) {
      for (let k = 0; k + 1 < f.points.length; k++) {
        const [a, b] = [f.points[k], f.points[k + 1]];
        expect((a[1] - 600) * (b[1] - 600) > 0 || Math.min(a[1], b[1]) > 650 || Math.max(a[1], b[1]) < 550).toBe(true);
      }
    }
    expect(r.fences.filter((l) => l.kind === 'wall').length).toBeGreaterThan(0);
  });

  it('none in the woods; fewer with a farm factor; numbered once the surnames run out', () => {
    const woods = flatLand();
    woods.ground.fill('f');
    expect(settle(woods, FARMS, S, NAMES, [], new Rng(1), OPTS).settlements).toEqual([]);
    const few = settle(flatLand(), FARMS, S, NAMES, [], new Rng(1), { ...OPTS, farmFactor: 0.4 });
    expect(few.settlements.length).toBeLessThanOrEqual(4);
    expect(few.settlements[0].name).toBe('Farm 1');
    expect(settle(flatLand(), { farms: false, centre: null }, S, NAMES, [], new Rng(1), OPTS))
      .toEqual({ settlements: [], buildings: [], fences: [] });
  });
});

describe('a village', () => {
  it('20-40 buildings along two crossing streets, the crossroads first, a church; farms keep away', () => {
    for (let seed = 0; seed < 4; seed++) {
      const r = settle(flatLand(), { farms: true, centre: 'village' }, S, NAMES, [...NAMES.surnames], new Rng(seed), OPTS);
      const v = r.settlements[0];
      expect(v).toMatchObject({ id: 'village-1', kind: 'village', name: expect.stringMatching(/(town|ville|burg)$/) });
      expect(v.streets).toHaveLength(2);
      expect(v.at[0]).toBeGreaterThan(400);
      expect(v.at[1]).toBeGreaterThan(400);
      expect(v.at[1]).toBeLessThan(800);
      const mine = r.buildings.filter((b) => b.settlement === v.id);
      expect(mine.length).toBeGreaterThanOrEqual(20);
      expect(mine.length).toBeLessThanOrEqual(40);
      expect(mine[0].kind).toBe('church');
      for (const b of mine) expect(dist(b.at, v.at)).toBeLessThanOrEqual(S.village_size / 2 + 20);
      for (const f of r.settlements.slice(1)) expect(dist(f.at, v.at)).toBeGreaterThanOrEqual(S.farm_spacing + 150);
    }
  });

  it('a mill by a stream that runs near; named plainly when the surnames run out', () => {
    const stream: LineData = { id: 's', kind: 'stream', points: [[0, 700], [2000, 700]], depth: ['shallow'] };
    const r = settle(flatLand({ streams: [stream] }), { farms: false, centre: 'village' }, S, NAMES, [], new Rng(3), OPTS);
    expect(r.buildings.some((b) => b.kind === 'mill')).toBe(true);
    expect(r.settlements[0].name).toBe('The Village');
  });

  it('none when nowhere in the middle of the field will do', () => {
    const land = flatLand();
    land.ground.fill('l');
    expect(settle(land, { farms: false, centre: 'village' }, S, NAMES, [], new Rng(1), OPTS).settlements).toEqual([]);
  });
});

describe('a town', () => {
  it('built-up ground 500-800 yd across, its landmarks, streets; by the river on river bluffs, never in it', () => {
    for (let seed = 0; seed < 4; seed++) {
      const land = flatLand({ river: RIVER });
      const r = settle(land, { farms: false, centre: 'town' }, S, NAMES, [...NAMES.surnames], new Rng(seed), { ...OPTS, byRiver: 1 });
      const t = r.settlements[0];
      expect(t).toMatchObject({ id: 'town-1', kind: 'town' });
      expect(Math.abs(t.at[1] - 600)).toBeLessThanOrEqual(300);
      expect(t.at[1]).toBeLessThan(600); // the left (north) side of a river drawn east
      const built = land.ground.map((g, i) => (g === 'b' ? i : -1)).filter((i) => i >= 0);
      const xs = built.map((i) => (i % 100) * 20);
      expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThanOrEqual(S.town_size[0] * 0.6);
      expect(Math.max(...xs) - Math.min(...xs)).toBeLessThanOrEqual(S.town_size[1] * 1.2);
      expect(built.every((i) => Math.abs((Math.floor(i / 100) + 0.5) * 20 - 600) > 20)).toBe(true);
      const marks = r.buildings.filter((b) => b.settlement === t.id);
      expect(marks.length).toBeGreaterThanOrEqual(2);
      expect(marks.length).toBeLessThanOrEqual(4);
      expect(marks.map((b) => b.kind).slice(0, 2)).toEqual(['church', 'other']);
      expect(marks[1].name).toBe('Seminary');
      expect(marks.slice(2).every((b) => b.kind !== 'other' || b.name === 'Court House')).toBe(true);
    }
  });

  it('away from water a court house, not a mill; either side of the river when the bluff\'s side is not known', () => {
    const marks = new Set<string>();
    for (let seed = 0; seed < 10; seed++) {
      const r = settle(flatLand(), { farms: false, centre: 'town' }, S, NAMES, [], new Rng(seed), OPTS);
      r.buildings.forEach((b) => marks.add(b.name ?? b.kind));
      expect(r.settlements[0].name).toBe('The Town');
    }
    expect(marks.has('Court House')).toBe(true);
    expect(marks.has('mill')).toBe(false);
    const any = settle(flatLand({ river: RIVER }), { farms: false, centre: 'town' }, S, NAMES, [], new Rng(1), { ...OPTS, byRiver: 0 });
    expect(Math.abs(any.settlements[0].at[1] - 600)).toBeLessThanOrEqual(300);
  });

  it('a very large town field gets a village too, well away', () => {
    const big: Land = {
      ...flatLand(), field: { width: 6000, height: 4000 }, heights: { cell: 100, columns: 60, rows: 40, values: Array(2400).fill(0) },
      columns: 300, rows: 200, ground: new Array<string>(60000).fill('o'),
    };
    const r = settle(big, { farms: false, centre: 'town' }, S, NAMES, [...NAMES.surnames], new Rng(1), OPTS);
    expect(r.settlements.map((s) => s.kind)).toEqual(['town', 'village']);
    expect(dist(r.settlements[0].at, r.settlements[1].at)).toBeGreaterThanOrEqual(1500);
  });

  it('when the land around it is all water, the seminary stands in its middle', () => {
    const land = flatLand();
    // only the centre is dry
    for (let i = 0; i < land.ground.length; i++) {
      const [x, y] = [(i % 100) * 20 + 10, Math.floor(i / 100) * 20 + 10];
      if (Math.hypot(x - 1000, y - 600) > 60) land.ground[i] = 'l';
    }
    const r = settle(land, { farms: false, centre: 'town' }, S, NAMES, [], new Rng(5), OPTS);
    const seminary = r.buildings.find((b) => b.name === 'Seminary')!;
    expect(seminary.at).toEqual(r.settlements[0].at);
  });
});
