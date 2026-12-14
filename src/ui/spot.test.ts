import { describe, expect, it } from 'vitest';

import { type LineData, Terrain, type TerrainData } from '../engine';
import { defaultLayers } from './mapLayers';
import { describeSpot, legendItems } from './spot';

/** A 400 x 200 yd field: heights rising 1 yd per 10 yd eastwards (heights cell 100), ground cells 20 yd. */
function land(more: Partial<TerrainData> = {}, ground = 'o'.repeat(200)): Terrain {
  return new Terrain({
    heights: { cell: 100, columns: 4, rows: 2, values: [0, 10, 20, 30, 0, 10, 20, 30] },
    ground: { cell: 20, columns: 20, rows: 10, runs: [...ground].map((c) => `${c}1`).join('') },
    lines: [], crossings: [], buildings: [], settlements: [], landforms: [], meta: {}, ...more,
  });
}

const RUN: LineData = { id: 'stream-1', kind: 'stream', points: [[0, 100], [200, 100], [400, 100]], depth: ['shallow', 'deep'], name: 'Codori Run' };
const RIVER: LineData = { id: 'river-1', kind: 'river', points: [[0, 20], [400, 20]], depth: ['shallow'], width: 30, name: 'Rock Creek' };
const PIKE: LineData = { id: 'road-1', kind: 'road', points: [[150, 0], [150, 200]], name: 'Bliss Turnpike' };
const LANE: LineData = { id: 'road-2', kind: 'road', points: [[300, 0], [300, 200]], lane: true };
const STREET: LineData = { id: 'road-3', kind: 'road', points: [[350, 0], [350, 200]] };
const RAIL: LineData = { id: 'railway-1', kind: 'railway', points: [[0, 180], [200, 180], [400, 180]], profile: ['cut', 'embankment'], name: 'Dixon Railroad' };
const OLD: LineData = { ...RAIL, id: 'railway-2', points: [[0, 160], [400, 160]], profile: ['level'], unfinished: true, name: 'Lane Railroad' };

describe('what is under the cursor', () => {
  it('where it is, how high and steep, and the ground', () => {
    expect(describeSpot(land(), [100, 150])).toEqual(['100, 150 yd · 5 yd up · slope 10%', 'Open ground']);
    const woods = land({}, 'f'.repeat(200));
    expect(describeSpot(woods, [250.4, 150])[1]).toBe('Woods');
    expect(describeSpot(land({ heights: { cell: 100, columns: 4, rows: 2, values: new Array(8).fill(3) } }), [50, 150])[0])
      .toBe('50, 150 yd · 3 yd up · level');
    expect(describeSpot(land({}, 'r'.repeat(200)), [50, 150])[1]).toBe('Rough, rocky ground');
    expect(describeSpot(land({}, 'l'.repeat(200)), [50, 150])[1]).toBe('A lake');
    expect(describeSpot(land({}, 'b'.repeat(200)), [50, 150])[1]).toBe('Built-up ground');
  });

  it('on a named landform: on a ridge or hill, in a valley; unnamed ones and their skirts say nothing', () => {
    const ridge = { id: 'r', kind: 'ridge' as const, axis: [[0, 100], [400, 100]] as [number, number][], rise: 10, spread: [80, 80] as [number, number], name: 'Hall\'s Ridge' };
    const vale = { id: 'v', kind: 'valley' as const, axis: [[200, 0], [200, 200]] as [number, number][], rise: 4, spread: [30, 30] as [number, number], name: 'Dunn Hollow' };
    const hill = { id: 'h', kind: 'hill' as const, axis: [[50, 50]] as [number, number][], rise: 8, spread: [40, 40] as [number, number] };
    const t = land({ landforms: [ridge, vale, hill] });
    expect(describeSpot(t, [100, 110])[1]).toBe('Open ground on Hall\'s Ridge');
    expect(describeSpot(t, [200, 110])[1]).toBe('Open ground in Dunn Hollow');
    expect(describeSpot(t, [50, 50])[1]).toBe('Open ground');
    expect(describeSpot(t, [100, 190])[1]).toBe('Open ground');
  });

  it('the water, roads and railways near it, each as it is there', () => {
    const t = land({ lines: [RUN, RIVER, PIKE, LANE, STREET, RAIL, OLD] });
    expect(describeSpot(t, [100, 105]).slice(2)).toEqual(['Codori Run, shallow: a ford all along']);
    expect(describeSpot(t, [300, 95]).slice(2)).toEqual(['Codori Run, deep', 'A farm lane']);
    expect(describeSpot(t, [100, 30]).slice(2)).toEqual(['Rock Creek, a ford']);
    expect(describeSpot(t, [150, 60]).slice(2)).toEqual(['Bliss Turnpike']);
    expect(describeSpot(t, [350, 60]).slice(2)).toEqual(['A road']);
    expect(describeSpot(t, [100, 185]).slice(2)).toEqual(['Dixon Railroad, in a cut']);
    expect(describeSpot(t, [250, 185]).slice(2)).toEqual(['Dixon Railroad, on an embankment']);
    expect(describeSpot(t, [50, 160]).slice(2)).toEqual(['Lane Railroad, unfinished']);
    expect(describeSpot(land({ lines: [{ ...RIVER, depth: ['deep'], name: undefined }] }), [100, 30]).slice(2))
      .toEqual(['A river, deep']);
    expect(describeSpot(land({ lines: [{ ...RUN, name: undefined }, { ...RAIL, name: undefined, profile: ['level', 'level'] }] }), [100, 100]).slice(2))
      .toEqual(['A stream, shallow: a ford all along']);
    expect(describeSpot(land({ lines: [{ ...RAIL, name: undefined, profile: ['level', 'level'] }] }), [100, 180]).slice(2))
      .toEqual(['A railway']);
  });

  it('fences, walls and cliffs; a bridge or ford; a building; the settlement it is in or by', () => {
    const fence: LineData = { id: 'fence-1', kind: 'fence', points: [[0, 60], [400, 60]] };
    const wall: LineData = { id: 'wall-2', kind: 'wall', points: [[0, 64], [400, 64]] };
    const cliff: LineData = { id: 'cliff-1', kind: 'cliff', points: [[0, 190], [400, 190]] };
    const t = land({
      lines: [fence, wall, cliff, RUN, PIKE],
      crossings: [{ line: 'stream-1', at: [150, 100], kind: 'bridge', by: 'generator' }],
      settlements: [{ id: 'farm-1', name: 'Codori Farm', kind: 'farm', at: [60, 40] },
        { id: 'village-1', name: 'Cashtown', kind: 'village', at: [300, 150] }],
      buildings: [{ id: 'b-1', at: [60, 40], width: 12, depth: 8, facing: 0, kind: 'house', settlement: 'farm-1' },
        { id: 'b-2', at: [300, 150], width: 16, depth: 10, facing: 0, kind: 'church', settlement: 'village-1' },
        { id: 'b-3', at: [380, 30], width: 30, depth: 20, facing: 0, kind: 'other', name: 'Seminary' }],
    });
    expect(describeSpot(t, [100, 62]).slice(2)).toEqual(['A rail fence', 'A stone wall', 'By Codori Farm']);
    expect(describeSpot(t, [20, 190]).slice(2)).toEqual(['A cliff']);
    expect(describeSpot(t, [150, 102]).slice(2)).toEqual(['A bridge over Codori Run', 'Codori Run, shallow: a ford all along', 'Bliss Turnpike']);
    expect(describeSpot(t, [60, 40]).slice(2)).toEqual(['A house', 'By Codori Farm']);
    expect(describeSpot(t, [300, 150]).slice(2)).toEqual(['A church', 'In Cashtown, a village']);
    expect(describeSpot(t, [380, 30]).slice(2)).toEqual(['The Seminary', 'In Cashtown, a village']);
    const ford = land({ lines: [RUN], crossings: [{ line: 'stream-1', at: [50, 100], kind: 'ford', by: 'generator' }] });
    expect(describeSpot(ford, [50, 100])[2]).toBe('A ford across Codori Run');
    const unnamed = land({ lines: [{ ...RUN, name: undefined }], crossings: [{ line: 'stream-1', at: [50, 100], kind: 'pontoon', by: 'admin' }] });
    expect(describeSpot(unnamed, [50, 100])[2]).toBe('A pontoon bridge over the stream');
    const town = land({ settlements: [{ id: 't', name: 'Burgville', kind: 'town', at: [200, 100] }] });
    expect(describeSpot(town, [50, 150]).slice(2)).toEqual(['In Burgville, a town']);
  });
});

describe('what is under the cursor: the odd cases', () => {
  it('a fence with a doubled point, an unnamed outbuilding, and the nearer of two farms', () => {
    const t = land({
      lines: [{ id: 'fence-1', kind: 'fence', points: [[10, 10], [10, 10], [200, 10]] }],
      settlements: [{ id: 'farm-1', name: 'Ames Farm', kind: 'farm', at: [40, 40] },
        { id: 'farm-2', name: 'Boyd Farm', kind: 'farm', at: [60, 40] }],
      buildings: [{ id: 'b-1', at: [62, 40], width: 6, depth: 6, facing: 0, kind: 'other', settlement: 'farm-2' }],
    });
    expect(describeSpot(t, [12, 12]).slice(2)).toEqual(['A rail fence', 'By Ames Farm']);
    expect(describeSpot(t, [62, 40]).slice(2)).toEqual(['A building', 'By Boyd Farm']);
  });
});

describe('the legend', () => {
  const keys = (t: Terrain, layers = defaultLayers()) => legendItems(t, layers).map((i) => i.key);

  it('lists only what the map has and its layers show', () => {
    const flatOpen = land({ heights: { cell: 100, columns: 4, rows: 2, values: new Array(8).fill(0) } });
    expect(keys(flatOpen)).toEqual([]);
    expect(keys(land())).toEqual(['relief']);
    const cliff: LineData = { id: 'cliff-1', kind: 'cliff', points: [[0, 140], [400, 140]] };
    const all = land({
      lines: [cliff, RUN, { ...RIVER, id: 'river-2', depth: ['deep'] }, RIVER, PIKE, LANE, RAIL, OLD,
        { id: 'fence-1', kind: 'fence', points: [[0, 60], [400, 60]] }, { id: 'wall-1', kind: 'wall', points: [[0, 64], [400, 64]] }],
      crossings: [{ line: 'stream-1', at: [150, 100], kind: 'bridge', by: 'generator' }],
      buildings: [{ id: 'b-1', at: [60, 40], width: 12, depth: 8, facing: 0, kind: 'house' },
        { id: 'b-2', at: [300, 150], width: 16, depth: 10, facing: 0, kind: 'church' }],
    }, `${'f'.repeat(50)}${'r'.repeat(50)}${'l'.repeat(50)}${'b'.repeat(50)}`);
    expect(keys(all)).toEqual(['relief', 'cliff', 'forest', 'rough', 'built-up', 'lake', 'river', 'river-ford', 'stream',
      'stream-shallow', 'road', 'lane', 'railway', 'railway-unfinished', 'cut', 'embankment', 'bridge', 'building',
      'landmark', 'fence', 'wall']);
    const off = { ...defaultLayers(), relief: false, woods: false, water: false, roads: false, buildings: false };
    expect(keys(all, off)).toEqual([]);
    expect(legendItems(all, defaultLayers()).find((i) => i.key === 'cut')!.label).toBe('Railway cut');
  });
});
