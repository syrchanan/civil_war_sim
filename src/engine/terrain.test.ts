import { describe, expect, it } from 'vitest';

import fixture from './fixtures/terrain.json';
import battles from './fixtures/battles.json';
import { Battle } from './battle';
import { ValueError } from './errors';
import type { StateData } from './state';
import { decodeRuns, encodeRuns, type LandformData, type LineData, Terrain, type TerrainData } from './terrain';
import { gridTerrain } from './testing';
import { Regiment } from './units';

const data = fixture.terrain as TerrainData;
const flat = (more: Partial<TerrainData> = {}): TerrainData =>
  ({ ...gridTerrain(10, 20, 20, Array(400).fill(0), 'o'.repeat(400)), ...more });

describe('terrain', () => {
  const t = new Terrain(data);

  it.each(fixture.samples as [number, number, number, string][])('at (%s, %s): height %s, ground %s', (x, y, h, g) => {
    expect(t.heightAt(x, y)).toBe(h);
    expect(t.groundAt(x, y)).toBe(g);
  });

  it('round-trips and knows its size', () => {
    expect(t.toDict()).toEqual(data);
    expect([t.width, t.height]).toEqual([300, 200]);
    expect(Terrain.fromDict(t.toDict()).toDict()).toEqual(data);
  });

  it('a single cell holds level everywhere', () => {
    const one = new Terrain(gridTerrain(10, 1, 1, [7], 'f'));
    expect([one.heightAt(-5, 3), one.heightAt(100, 100), one.groundAt(3, 3), one.slopeAt(3, 3)]).toEqual([7, 7, 'forest', 0]);
  });

  it('heights and ground each read their own grid', () => {
    // heights: 2 × 2 cells of 40 yd; ground: 4 × 4 cells of 20 yd, one lake cell and a row of built-up ground
    const two: TerrainData = {
      ...gridTerrain(40, 2, 2, [0, 10, 0, 10], 'oooo'),
      ground: { cell: 20, columns: 4, rows: 4, runs: encodeRuns('olooooooooooobbb') },
    };
    const g = new Terrain(two);
    expect([g.heightAt(20, 20), g.heightAt(40, 20), g.heightAt(60, 20)]).toEqual([0, 5, 10]);
    expect([g.groundAt(25, 5), g.groundAt(65, 65), g.groundAt(5, 65)]).toEqual(['lake', 'built-up', 'open']);
    expect([g.width, g.height]).toEqual([80, 80]);
  });

  it.each([
    [{ heights: 'flat' }, 'heights must be a grid'],
    [{ heights: { ...data.heights, cell: 0 } }, 'cell must be a positive'],
    [{ heights: { ...data.heights, columns: 0 } }, 'columns must be a positive whole'],
    [{ heights: { ...data.heights, rows: 1.5 } }, 'rows must be a positive whole'],
    [{ heights: { ...data.heights, values: [0] } }, 'values must be 96 numbers'],
    [{ heights: { ...data.heights, values: Array(96).fill('a') } }, 'values must be 96 numbers'],
    [{ ground: { ...data.ground, cell: -1 } }, 'ground: cell'],
    [{ ground: { ...data.ground, runs: 3 } }, 'runs must be text'],
    [{ ground: { ...data.ground, runs: 'o5' } }, 'must make 96 cells'],
    [{ ground: { ...data.ground, runs: 'x96' } }, 'unknown ground x'],
    [{ lines: {} }, 'lines must be a list'],
    [{ crossings: null }, 'crossings must be a list'],
    [{ meta: [] }, 'meta must be a mapping'],
    [{ meta: undefined }, 'meta must be a mapping'],
  ])('rejects %j', (change, message) => {
    expect(() => new Terrain({ ...data, ...change } as unknown as TerrainData)).toThrow(message);
  });

  it('rejects what is not a mapping', () => {
    expect(() => new Terrain(null as never)).toThrow(ValueError);
  });
});

describe('ground runs', () => {
  it('encode a row-by-row string and decode it back', () => {
    expect(encodeRuns('ooofffo')).toBe('o3f3o1');
    expect(encodeRuns('')).toBe('');
    expect(decodeRuns('o3f3o1', 7)).toBe('ooofffo');
    expect(decodeRuns('o2o3', 5)).toBe('ooooo');
  });

  it.each([['o0', 1], ['5o', 5], ['o', 1], ['O3', 3], ['o3f', 3]])('refuse malformed runs %s', (runs, n) => {
    expect(() => decodeRuns(runs, n)).toThrow('letters each followed by a count');
  });

  it('refuse unknown ground and the wrong number of cells', () => {
    expect(() => decodeRuns('o2x2', 4)).toThrow('unknown ground x');
    expect(() => decodeRuns('o3', 4)).toThrow('must make 4 cells');
    expect(() => decodeRuns('o3f9', 4)).toThrow('must make 4 cells');
  });

  it('are saved canonically', () => {
    const t = new Terrain(flat({ ground: { cell: 10, columns: 20, rows: 20, runs: 'o200o200' } }));
    expect(t.toDict().ground.runs).toBe('o400');
  });
});

describe('slope', () => {
  it('is the rise per yard, in the steepest direction, and level beyond the outermost cell centres', () => {
    // 3 × 3 cells of 10 yd: up 3 yd per cell eastwards and 4 southwards, so 0.3 and 0.4 per yard: 0.5
    const values = [0, 3, 6, 4, 7, 10, 8, 11, 14];
    const t = new Terrain(gridTerrain(10, 3, 3, values, 'o'.repeat(9)));
    expect(t.slopeAt(12, 17)).toBeCloseTo(0.5, 12);
    expect(t.slopeAt(2, 17)).toBeCloseTo(0.4, 12);      // west of the first centre: level east–west
    expect(t.slopeAt(12, 28)).toBeCloseTo(0.3, 12);     // south of the last centre: level north–south
    expect(t.slopeAt(-50, 99)).toBe(0);
  });
});

const fence: LineData = { id: 'fence', kind: 'fence', points: [[0, 50], [100, 50]] };
const stream: LineData = { id: 'brook', kind: 'stream', points: [[20, 0], [20, 40], [80, 40]], depth: ['shallow', 'deep'] };
const river: LineData = { id: 'river', kind: 'river', points: [[0, 150], [200, 150]], depth: ['deep'], width: 30 };
const railway: LineData = {
  id: 'rail', kind: 'railway', points: [[0, 180], [100, 180], [200, 190]], profile: ['cut', 'level'], unfinished: true,
  name: 'the unfinished railroad',
};
const lane: LineData = { id: 'lane', kind: 'road', points: [[0, 300], [100, 300]], lane: true };

describe('lines', () => {
  const t = new Terrain(flat({ lines: [fence, stream, river, railway] }));

  it('are kept and saved as given', () => {
    expect(new Terrain(flat({ lines: [lane] })).toDict().lines).toEqual([lane]);
    expect(t.lines).toEqual([fence, stream, river, railway]);
    expect(t.toDict().lines).toEqual([fence, stream, river, railway]);
  });

  it('crossed by a path: where, which segment, how far along; nearest first', () => {
    const found = t.linesCrossing([50, 0], [50, 200]);
    expect(found.map((c) => [c.line.id, c.segment, c.at, c.distance])).toEqual([
      ['brook', 1, [50, 40], 40], ['fence', 0, [50, 50], 50], ['river', 0, [50, 150], 150], ['rail', 0, [50, 180], 180],
    ]);
  });

  it('a path through a line\'s corner crosses it once; its very end counts; along a segment does not', () => {
    expect(t.linesCrossing([15, 45], [25, 35]).map((c) => [c.line.id, c.segment, c.at])).toEqual([['brook', 1, [20, 40]]]);
    expect(t.linesCrossing([80, 45], [80, 20]).map((c) => [c.line.id, c.segment, c.at])).toEqual([['brook', 1, [80, 40]]]);
    expect(t.linesCrossing([30, 40], [60, 40])).toEqual([]);
  });

  it('a path that stops short, or runs alongside, crosses nothing', () => {
    expect(t.linesCrossing([50, 0], [50, 30])).toEqual([]);
    expect(t.linesCrossing([0, 60], [100, 60])).toEqual([]);
  });

  it('near a point: those within the distance, in order', () => {
    expect(t.linesNear([50, 55], 5).map((l) => l.id)).toEqual(['fence']);
    expect(t.linesNear([50, 55], 4)).toEqual([]);
    expect(t.linesNear([20, 45], 10).map((l) => l.id)).toEqual(['fence', 'brook']);
  });

  it.each([
    [{}, 'line 1 needs an id'],
    [{ ...fence, kind: 'canal' }, 'kind must be one of'],
    [{ ...fence, points: [[0, 0]] }, 'at least two'],
    [{ ...fence, points: [[0, 0], [1, 'x']] }, 'at least two'],
    [{ ...fence, name: 3 }, 'name must be text'],
    [{ ...stream, depth: undefined }, 'depth must be one of shallow, deep for each of its 2 segments'],
    [{ ...stream, depth: ['deep'] }, 'for each of its 2 segments'],
    [{ ...stream, depth: ['deep', 'muddy'] }, 'depth must be one of'],
    [{ ...fence, depth: ['deep'] }, 'only stream and river lines have a depth'],
    [{ ...railway, profile: undefined }, 'profile must be one of level, embankment, cut'],
    [{ ...fence, profile: ['cut'] }, 'only railway lines have a profile'],
    [{ ...stream, width: 10 }, 'a river, and only a river, has a width'],
    [{ ...river, width: 0 }, 'a river, and only a river, has a width'],
    [{ ...river, width: undefined }, 'a river, and only a river, has a width'],
    [{ ...fence, unfinished: true }, 'only a railway can be unfinished'],
    [{ ...railway, unfinished: 'yes' }, 'only a railway can be unfinished'],
    [{ ...fence, lane: true }, 'only a road can be a lane'],
    [{ ...lane, lane: 1 }, 'only a road can be a lane'],
  ])('refuses the line %j', (line, message) => {
    expect(() => new Terrain(flat({ lines: [line as LineData] }))).toThrow(message);
  });

  it('refuses two lines with one id', () => {
    expect(() => new Terrain(flat({ lines: [fence, { ...river, id: 'fence' }] }))).toThrow('two lines share the id fence');
  });
});

describe('water a unit can\'t stand in', () => {
  // a river along y 150, 30 yd wide, deep then shallow (a ford from x 100); a brook; one lake cell at (0..10, 0..10)
  const ford: LineData = { ...river, points: [[0, 150], [100, 150], [200, 150]], depth: ['deep', 'shallow'] };
  const t = new Terrain(flat({ lines: [fence, stream, ford], ground: { cell: 10, columns: 20, rows: 20, runs: 'l1o399' } }));

  it('a lake cell, or within half a river\'s width of a deep stretch', () => {
    expect([t.waterAt(5, 5), t.waterAt(15, 5)]).toEqual(['lake', null]);
    expect([t.waterAt(50, 150), t.waterAt(50, 165), t.waterAt(50, 166)]).toEqual(['river', 'river', null]);
  });

  it('not a ford, a stream, or other lines', () => {
    expect([t.waterAt(150, 150), t.waterAt(20, 20), t.waterAt(50, 50)]).toEqual([null, null, null]);
  });
});

describe('crossings', () => {
  const crossings = [
    { line: 'river', at: [60, 150], kind: 'bridge', by: 'generator' },
    { line: 'river', at: [90, 150.5], kind: 'pontoon', by: 'admin' },
    { line: 'brook', at: [50, 40], kind: 'ford', by: 'generator' },
  ] as TerrainData['crossings'];
  const t = new Terrain(flat({ lines: [fence, stream, river], crossings }));

  it('the one on a line nearest a point, within the distance', () => {
    expect(t.crossingNear('river', [80, 150], 20)!.kind).toBe('pontoon');
    expect(t.crossingNear('river', [65, 150], 20)!.kind).toBe('bridge');
    expect(t.crossingNear('river', [140, 150], 20)).toBeNull();
    expect(t.crossingNear('brook', [52, 40], 5)!.kind).toBe('ford');
    expect(t.toDict().crossings).toEqual(crossings);
  });

  it.each([
    [3, 'crossing 1 must be {line, at, kind, by}'],
    [{ ...crossings[0], line: 'nowhere' }, 'must be on a stream or river'],
    [{ ...crossings[0], line: 'fence', at: [50, 50] }, 'must be on a stream or river'],
    [{ ...crossings[0], line: 7 }, 'must be on a stream or river'],
    [{ ...crossings[0], at: [60, 152] }, 'at must be a point on its line'],
    [{ ...crossings[0], at: 'here' }, 'at must be a point on its line'],
    [{ ...crossings[0], kind: 'ferry' }, 'kind must be one of ford, bridge, pontoon'],
    [{ ...crossings[0], by: 'player' }, 'by must be one of generator, admin'],
  ])('refuses the crossing %j', (crossing, message) => {
    expect(() => new Terrain(flat({ lines: [fence, river], crossings: [crossing as never] }))).toThrow(message);
  });

  it('a line with a single point\'s segment still measures distance', () => {
    const still: LineData = { id: 'pond', kind: 'stream', points: [[5, 5], [5, 5]], depth: ['deep'] };
    const c = { line: 'pond', at: [5, 5.5], kind: 'ford', by: 'admin' } as TerrainData['crossings'][number];
    expect(new Terrain(flat({ lines: [still], crossings: [c] })).crossings).toEqual([c]);
  });
});

describe('buildings and settlements', () => {
  const settlements = [{ id: 'gettysburg', name: 'Gettysburg', kind: 'town', at: [500, 500], streets: [[[400, 500], [600, 500]]] }] as TerrainData['settlements'];
  const buildings = [
    { id: 'barn', at: [100, 100], width: 20, depth: 10, facing: 90, kind: 'barn', settlement: 'gettysburg' },
    { id: 'house', at: [100, 100], width: 20, depth: 10, facing: 0, kind: 'house', name: 'the widow Leister\'s' },
    { id: 'church', at: [300, 100], width: 10, depth: 30, facing: 45, kind: 'church' },
  ] as TerrainData['buildings'];
  const t = new Terrain(flat({ buildings, settlements }));

  it('a building holds the points of its footprint, turned to its facing; the first when they overlap', () => {
    // the barn faces east: 10 yd deep east–west, 20 wide north–south; the house faces north: the other way round
    expect(t.buildingAt([104, 108])!.id).toBe('barn');
    expect(t.buildingAt([108, 104])!.id).toBe('house');
    expect(t.buildingAt([111, 104])).toBeNull();
    // the church faces north-east, 30 yd deep along that diagonal
    expect(t.buildingAt([310, 90])!.id).toBe('church');
    expect(t.buildingAt([310, 110])).toBeNull();
    expect(t.toDict().buildings).toEqual(buildings);
    expect(t.toDict().settlements).toEqual(settlements);
  });

  it.each([
    [{}, 'settlement 1 needs an id and a name'],
    [{ ...settlements[0], kind: 'hamlet' }, 'kind must be one of farm, village, town, city'],
    [{ ...settlements[0], at: [1] }, 'at must be [x, y]'],
    [{ ...settlements[0], streets: [[[0, 0]]] }, 'streets must be lines of two or more'],
    [{ ...settlements[0], streets: 'main' }, 'streets must be lines of two or more'],
    [{ ...settlements[0], streets: [[[0, 0], [1, 'x']]] }, 'streets must be lines of two or more'],
  ])('refuses the settlement %j', (settlement, message) => {
    expect(() => new Terrain(flat({ settlements: [settlement as never] }))).toThrow(message);
  });

  it.each([
    [7, 'building 1 needs an id'],
    [{ ...buildings[2], at: null }, 'at must be [x, y]'],
    [{ ...buildings[2], width: 0 }, 'width and depth must be positive'],
    [{ ...buildings[2], depth: 'deep' }, 'width and depth must be positive'],
    [{ ...buildings[2], facing: 360 }, 'facing must be degrees in [0, 360)'],
    [{ ...buildings[2], facing: -1 }, 'facing must be degrees'],
    [{ ...buildings[2], kind: 'castle' }, 'kind must be one of house, barn, church, mill, other'],
    [{ ...buildings[2], settlement: 'atlanta' }, 'no settlement atlanta'],
    [{ ...buildings[2], name: 3 }, 'name must be text'],
  ])('refuses the building %j', (building, message) => {
    expect(() => new Terrain(flat({ buildings: [building as never], settlements }))).toThrow(message);
  });

  it('refuses two buildings or settlements with one id', () => {
    expect(() => new Terrain(flat({ buildings: [buildings[2], buildings[2]] }))).toThrow('two buildings share the id church');
    expect(() => new Terrain(flat({ settlements: [settlements[0], settlements[0]] })))
      .toThrow('two settlements share the id gettysburg');
  });
});

describe('landforms', () => {
  const ridge: LandformData = { id: 'r1', kind: 'ridge', axis: [[0, 100], [200, 110]], rise: 13, spread: [80, 40], name: 'Hall\'s Ridge' };
  const hill: LandformData = { id: 'h1', kind: 'plateau', axis: [[50, 50]], rise: 30, spread: [60, 60], top: 0.4 };

  it('are kept and saved as given', () => {
    const t = new Terrain(flat({ landforms: [ridge, hill] }));
    expect(t.landforms).toEqual([ridge, hill]);
    expect(t.toDict().landforms).toEqual([ridge, hill]);
  });

  it.each([
    [{}, 'landform 1 needs an id'],
    [{ ...ridge, kind: 'mesa' }, 'kind must be one of ridge, valley, spur, hill'],
    [{ ...ridge, axis: [[0, 0]] }, 'axis must be two or more [x, y]'],
    [{ ...ridge, axis: 'north' }, 'axis must be two or more'],
    [{ ...hill, axis: [[0, 0], [1, 1]] }, 'axis must be one [x, y]'],
    [{ ...hill, axis: [[0, 'x']] }, 'axis must be one [x, y]'],
    [{ ...ridge, rise: 0 }, 'rise must be a positive number'],
    [{ ...ridge, spread: [80] }, 'spread must be [left, right], positive yards.'],
    [{ ...ridge, spread: [80, -1] }, 'spread must be [left, right]'],
    [{ ...ridge, spread: 'wide' }, 'spread must be [left, right]'],
    [{ ...hill, spread: [60, 40] }, 'equal around a point'],
    [{ ...hill, top: 1 }, 'top must be in [0, 1)'],
    [{ ...hill, top: -0.1 }, 'top must be in [0, 1)'],
    [{ ...ridge, name: 7 }, 'name must be text'],
  ])('refuses the landform %j', (landform, message) => {
    expect(() => new Terrain(flat({ landforms: [landform as LandformData] }))).toThrow(message);
  });

  it('refuses two with one id, and a landforms that is not a list', () => {
    expect(() => new Terrain(flat({ landforms: [ridge, { ...hill, id: 'r1' }] }))).toThrow('two landforms share the id r1');
    expect(() => new Terrain(flat({ landforms: {} as never }))).toThrow('landforms must be a list');
  });
});

describe('a battle with terrain', () => {
  it('keeps it in the state file', () => {
    const c = battles.cases.find((x) => x.name === 'ranges')!;
    const start = c.start as unknown as StateData;
    expect(start.terrain).toEqual(data);
    const b = Battle.fromDict(structuredClone(start));
    expect(b.terrain!.toDict()).toEqual(data);
    expect(b.toDict().terrain).toEqual(data);
    const plain = new Battle({ a: { side: 0, regiment: new Regiment(10, '5/5/0/0') } });
    expect(plain.terrain).toBeNull();
    expect(plain.toDict().terrain).toBeNull();
  });
});
