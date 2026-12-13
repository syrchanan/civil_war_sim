// @vitest-environment jsdom
// Terrain in the client: chosen before the battle, generated from the seed, saved with the battle, drawn as layers.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { App } from './App';
import { buildingCorners, groundPaths, lineRuns, reliefRuns } from './MapView';
import { createStore } from './store';
import { generateTerrain, groundOf, threshold } from './terrainGen';

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe('store: terrain', () => {
  it('an open field by default; a type of ground generates it from the seed, shown before the battle', () => {
    const s = createStore(1863);
    expect(s.groundSpec.value).toBeNull();
    expect(s.terrain.value).toBeNull();
    s.groundSpec.value = groundOf('two-ridges');
    expect(s.terrain.value!.toDict()).toEqual(generateTerrain(groundOf('two-ridges'), 1863));
    s.seed.value = 7;
    expect(s.terrain.value!.meta.seed).toBe(7);
  });

  it('the battle starts on that ground, saves it, and opening a battle shows its own', () => {
    const s = createStore(1863);
    s.groundSpec.value = { ...groundOf('wilderness'), relief: 'hilly' };
    s.start();
    expect(s.battle.value!.terrain!.toDict()).toEqual(generateTerrain({ ...groundOf('wilderness'), relief: 'hilly' }, 1863));
    expect(s.terrain.value).toBe(s.battle.value!.terrain);
    const saved = s.download().text;
    const other = createStore(1);
    expect(other.open(saved)).toBeNull();
    expect(other.terrain.value!.toDict()).toEqual(s.battle.value!.terrain!.toDict());
    expect(other.groundSpec.value).toEqual({ ...groundOf('wilderness'), relief: 'hilly' });
  });

  it('a battle without terrain opens as an open field', () => {
    const s = createStore(1863);
    s.start();
    const other = createStore(1);
    other.groundSpec.value = groundOf('two-ridges');
    other.open(s.download().text);
    expect(other.terrain.value).toBeNull();
    expect(other.groundSpec.value).toBeNull();
  });
});

describe('relief runs', () => {
  it('merge neighbouring cells of a row that fall in the same height band', () => {
    const t = { cell: 10, columns: 4, rows: 2, values: [0, 1, 9, 10, 10, 10, 10, 0] };
    // 0..10 in 5 bands of 2 yards: bands 0 0 4 4 / 4 4 4 0 (the top of the range is in the top band)
    expect(reliefRuns(t, 5)).toEqual([
      { x: 0, y: 0, width: 20, band: 0 }, { x: 20, y: 0, width: 20, band: 4 },
      { x: 0, y: 10, width: 30, band: 4 }, { x: 30, y: 10, width: 10, band: 0 },
    ]);
    const flat = { ...t, values: Array(8).fill(3) };
    expect(reliefRuns(flat, 5)).toEqual([{ x: 0, y: 0, width: 40, band: 0 }, { x: 0, y: 10, width: 40, band: 0 }]);
  });
});

describe('ground runs and the woods threshold', () => {
  it('one path per kind of ground: a rectangle per run along a row; open ground is left out', () => {
    const t = { cell: 10, columns: 5, rows: 1, ground: 'ffrro' };
    expect(groundPaths(t)).toEqual([{ kind: 'forest', d: 'M0 0h20v10h-20z' }, { kind: 'rough', d: 'M20 0h20v10h-20z' }]);
    expect(groundPaths({ ...t, ground: 'fofoo' })).toEqual([{ kind: 'forest', d: 'M0 0h10v10h-10zM20 0h10v10h-10z' }]);
    expect(groundPaths({ ...t, ground: 'ooooo' })).toEqual([]);
  });

  it('in GROUND\'s order, whatever comes first on the map; rows each start their own rectangles', () => {
    // row 0: b b l, row 1: l f o; the lake runs on from one row to the next, as two rectangles
    const t = { cell: 20, columns: 3, rows: 2, ground: 'bbllfo' };
    expect(groundPaths(t)).toEqual([
      { kind: 'forest', d: 'M20 20h20v20h-20z' }, { kind: 'lake', d: 'M40 0h20v20h-20zM0 20h20v20h-20z' },
      { kind: 'built-up', d: 'M0 0h40v20h-40z' },
    ]);
  });

  it('the share of values at or above the threshold; none at a share of 0', () => {
    expect(threshold([5, 1, 4, 2, 3], 0.4)).toBe(4);
    expect(threshold([5, 1, 4, 2, 3], 0)).toBe(Infinity);
    expect(threshold([5, 1], 0.1)).toBe(5);
  });
});

describe('building corners', () => {
  it('the footprint, depth along its facing and width across, turned', () => {
    const b = { id: 'h', at: [100, 100] as [number, number], width: 20, depth: 10, facing: 0, kind: 'house' as const };
    expect(buildingCorners(b)).toEqual([[110, 95], [90, 95], [90, 105], [110, 105]]);
    const east = buildingCorners({ ...b, facing: 90 }).map((p) => p.map((v) => Math.round(v)));
    expect(east).toEqual([[105, 110], [105, 90], [95, 90], [95, 110]]);
  });
});

describe('line runs', () => {
  it('a line\'s stretches of one depth or profile, each a path; one path for a line with neither', () => {
    const river = { id: 'r', kind: 'river' as const, points: [[0, 0], [10, 0], [20, 0], [30, 5]] as [number, number][],
      depth: ['deep' as const, 'deep' as const, 'shallow' as const], width: 30 };
    expect(lineRuns(river)).toEqual([{ kind: 'deep', d: 'M0 0L10 0L20 0' }, { kind: 'shallow', d: 'M20 0L30 5' }]);
    expect(lineRuns({ id: 'c', kind: 'cliff', points: [[0, 0], [5, 5], [9, 9]] })).toEqual([{ kind: '', d: 'M0 0L5 5L9 9' }]);
    expect(lineRuns({ id: 'k', kind: 'railway', points: [[0, 0], [5, 0]], profile: ['cut'] })).toEqual([{ kind: 'cut', d: 'M0 0L5 0' }]);
  });
});

describe('the client', () => {
  it('picks the ground before the battle, and draws relief and woods as layers', () => {
    const store = createStore(1863);
    render(<App store={store} />);
    expect(document.querySelector('.terrain')).toBeNull();
    fireEvent.change(screen.getByLabelText('Ground'), { target: { value: 'wilderness' } });
    expect(store.groundSpec.value).toEqual(groundOf('wilderness'));
    fireEvent.change(screen.getByLabelText('Ground relief'), { target: { value: 'broken' } });
    fireEvent.change(screen.getByLabelText('Ground cover'), { target: { value: 'mixed' } });
    fireEvent.change(screen.getByLabelText('Ground water'), { target: { value: 'river' } });
    fireEvent.change(screen.getByLabelText('Ground settlement'), { target: { value: 'village' } });
    fireEvent.change(screen.getByLabelText('Ground roads'), { target: { value: 'none' } });
    expect(store.groundSpec.value).toEqual({ type: 'wilderness', relief: 'broken', cover: 'mixed', water: 'river', settlement: 'village', roads: 'none' });
    expect(screen.getByRole('option', { name: 'Roads and a railway' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Ground'), { target: { value: 'none' } });
    expect(store.groundSpec.value).toBeNull();
    expect(screen.queryByLabelText('Ground relief')).toBeNull();
    fireEvent.change(screen.getByLabelText('Ground'), { target: { value: 'wilderness' } });
    expect(document.querySelectorAll('.relief rect').length).toBeGreaterThan(0);
    expect(document.querySelectorAll('.woods .forest').length).toBe(1);
    expect(document.querySelectorAll('.woods .rough').length).toBe(1);
    const layers = screen.getByRole('group', { name: 'Map layers' });
    fireEvent.click(within(layers).getByLabelText('Relief'));
    expect(document.querySelector('.relief')).toBeNull();
    fireEvent.click(within(layers).getByLabelText('Woods, rough ground and towns'));
    expect(document.querySelector('.woods')).toBeNull();
    act(() => { store.setLayer('relief', true); });
    // scoped: a role query over the whole page walks every relief cell, too slow under coverage
    const setup = document.querySelector('.setup-panel') as HTMLElement;
    fireEvent.click(within(setup).getByRole('button', { name: 'Start battle' }));
    expect(screen.queryByLabelText('Ground')).toBeNull();               // fixed once the battle starts
    expect(document.querySelectorAll('.relief rect').length).toBeGreaterThan(0);
  });

  it('draws the water as a layer: lakes, a river at its width with its fords, streams; cliffs with the relief', () => {
    const store = createStore(1863);
    store.groundSpec.value = groundOf('river-bluffs');
    render(<App store={store} />);
    const river = store.terrain.value!.lines.find((l) => l.kind === 'river')!;
    const drawn = document.querySelector('.water .river.deep')!;
    expect(drawn.getAttribute('stroke-width')).toBe(String(river.width));
    expect(document.querySelectorAll('.water .river.shallow').length).toBeGreaterThan(0);
    expect(document.querySelectorAll('.water .stream').length).toBeGreaterThan(0);
    expect(document.querySelectorAll('.relief .cliff')).toHaveLength(1);
    const layers = screen.getByRole('group', { name: 'Map layers' });
    fireEvent.click(within(layers).getByLabelText('Water'));
    expect(document.querySelector('.water')).toBeNull();
    act(() => { store.groundSpec.value = { ...groundOf('custom'), water: 'streams' }; store.setLayer('water', true); });
    expect(document.querySelectorAll('.water .lake').length).toBe(1);
  });

  it('draws buildings turned to their facing, landmarks apart, fences and walls, as a layer', () => {
    const store = createStore(1863);
    store.groundSpec.value = { ...groundOf('river-bluffs'), relief: 'broken' };
    render(<App store={store} />);
    const t = store.terrain.value!;
    expect(document.querySelectorAll('.buildings .building')).toHaveLength(t.buildings.length);
    expect(document.querySelectorAll('.buildings .landmark').length).toBeGreaterThan(0);
    expect(document.querySelectorAll('.buildings .fence').length).toBeGreaterThan(0);
    expect(document.querySelectorAll('.buildings .wall').length).toBeGreaterThan(0);
    fireEvent.click(within(screen.getByRole('group', { name: 'Map layers' })).getByLabelText('Buildings and fences'));
    expect(document.querySelector('.buildings')).toBeNull();
  });

  it('draws roads, lanes, the railway and its cuttings, and bridges, as a layer', () => {
    const store = createStore(1863);
    // the first seed whose railway is finished and runs in a cut or on an embankment somewhere
    const spec = { ...groundOf('river-bluffs'), relief: 'broken' };
    let seed = 1;
    while (!generateTerrain(spec, seed).lines.some((l) => !l.unfinished && l.profile?.some((p) => p !== 'level'))) seed++;
    store.seed.value = seed;
    store.groundSpec.value = spec;
    render(<App store={store} />);
    const t = store.terrain.value!;
    const roads = t.lines.filter((l) => l.kind === 'road');
    expect(document.querySelectorAll('.roads .road')).toHaveLength(roads.filter((l) => !l.lane).length);
    expect(document.querySelectorAll('.roads .road-edge')).toHaveLength(roads.filter((l) => !l.lane).length);
    expect(document.querySelectorAll('.roads .lane')).toHaveLength(roads.filter((l) => l.lane).length);
    expect(document.querySelectorAll('.roads .lane-edge')).toHaveLength(roads.filter((l) => l.lane).length);
    const rail = t.lines.find((l) => l.kind === 'railway')!;
    expect(document.querySelectorAll('.roads .railway:not(.unfinished)')).toHaveLength(1);
    expect(document.querySelectorAll('.roads .ties')).toHaveLength(1);
    expect(document.querySelectorAll('.roads .bed').length).toBe(lineRuns(rail).filter((r) => r.kind !== 'level').length);
    expect(document.querySelectorAll('.roads .bed').length).toBeGreaterThan(0);
    expect(document.querySelectorAll('.roads .bridge')).toHaveLength(t.crossings.filter((c) => c.kind === 'bridge').length);
    expect(document.querySelectorAll('.roads .bridge').length).toBeGreaterThan(0);
    fireEvent.click(within(screen.getByRole('group', { name: 'Map layers' })).getByLabelText('Roads and railways'));
    expect(document.querySelector('.roads')).toBeNull();
  });

  it('an unfinished railway is drawn as its bed, without ties', () => {
    const store = createStore(1863);
    // the first seed whose railway is unfinished
    const spec = { ...groundOf('custom'), roads: 'railway' };
    let seed = 1;
    while (!generateTerrain(spec, seed).lines.some((l) => l.unfinished)) seed++;
    store.seed.value = seed;
    store.groundSpec.value = spec;
    render(<App store={store} />);
    expect(document.querySelectorAll('.roads .railway.unfinished')).toHaveLength(1);
    expect(document.querySelector('.roads .ties')).toBeNull();
  });

  it('a unit\'s label says the height and ground it stands on', () => {
    const store = createStore(1863);
    store.groundSpec.value = groundOf('ridge-line');
    render(<App store={store} />);
    const t = store.terrain.value!;
    const u = store.mapUnits.value[0];
    const label = screen.getByRole('button', { name: /^1st Minnesota,/ }).getAttribute('aria-label')!;
    expect(label).toContain(`, ${Math.round(t.heightAt(u.x, u.y))} yd up on ${t.groundAt(u.x, u.y)} ground`);
  });
});
