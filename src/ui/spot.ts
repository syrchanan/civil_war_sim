/**
 * The map's reading of the ground (Phase E, E6): what the hover tooltip says about the spot under the cursor, and
 * which entries the legend needs for the map shown. Display only: nothing here goes into a battle.
 */

import { type BuildingData, type LineData, type Point2, type Terrain } from '../engine';
import { LOWERED } from '../engine';
import { shapeAt } from './landforms';
import type { Layers } from './mapLayers';

/** Landmarks stand out from the houses and barns: churches, mills, and named buildings (a seminary, a court house). */
export const isLandmark = (b: BuildingData): boolean => b.kind === 'church' || b.kind === 'mill' || b.name !== undefined;

const GROUND_TEXT: Record<string, string> = {
  open: 'Open ground', forest: 'Woods', rough: 'Rough, rocky ground', lake: 'A lake', 'built-up': 'Built-up ground',
};
/** How near a line (yards from it; a river's from its bank) the cursor must be for the line to be named. */
const NEAR = 15;
/** How far a settlement reaches about its middle, by kind. */
const REACH: Record<string, number> = { farm: 100, village: 150, town: 400, city: 800 };

/** The segment of a line nearest p, and how far it is. */
function nearestSegment(line: LineData, p: Point2): { k: number; d: number } {
  let best = { k: 0, d: Infinity };
  for (let k = 0; k + 1 < line.points.length; k++) {
    const [a, b] = [line.points[k], line.points[k + 1]];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
    const d = Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]);
    if (d < best.d) best = { k, d };
  }
  return best;
}

/** A line as it is at segment k. */
function lineText(line: LineData, k: number): string {
  switch (line.kind) {
    case 'stream':
    case 'river': {
      const name = line.name ?? `A ${line.kind}`;
      if (line.depth![k] === 'deep') return `${name}, deep`;
      return line.kind === 'river' ? `${name}, a ford` : `${name}, shallow: a ford all along`;
    }
    case 'road':
      return line.name ?? (line.lane ? 'A farm lane' : 'A road');
    case 'railway': {
      const how = line.profile![k] === 'cut' ? ', in a cut' : line.profile![k] === 'embankment' ? ', on an embankment' : '';
      return `${line.name ?? 'A railway'}${line.unfinished ? ', unfinished' : ''}${how}`;
    }
    case 'fence':
      return 'A rail fence';
    case 'wall':
      return 'A stone wall';
    default:
      return 'A cliff';
  }
}

/**
 * What the map can say about the spot p: where it is, how high and steep; its ground and the named landform it is on;
 * a building there; a bridge or ford; the water, roads, railways, fences and cliffs by it; the settlement it is in.
 */
export function describeSpot(t: Terrain, p: Point2): string[] {
  const slope = Math.round(t.slopeAt(p[0], p[1]) * 100);
  const out = [`${Math.round(p[0])}, ${Math.round(p[1])} yd · ${Math.round(t.heightAt(p[0], p[1]))} yd up · `
    + `${slope < 1 ? 'level' : `slope ${slope}%`}`];
  // the named landform it stands well up on (or down in): the one whose shape tells most there
  let on: { name: string; share: number; lowered: boolean } | null = null;
  for (const l of t.landforms) {
    const share = Math.abs(shapeAt(l, p[0], p[1])) / l.rise;
    if (l.name !== undefined && share >= 0.5 && (on === null || share > on.share)) {
      on = { name: l.name, share, lowered: LOWERED.includes(l.kind) };
    }
  }
  const ground = GROUND_TEXT[t.groundAt(p[0], p[1])];
  out.push(on === null ? ground : `${ground} ${on.lowered ? 'in' : 'on'} ${on.name}`);
  const building = t.buildingAt(p);
  if (building !== null) {
    out.push(building.name !== undefined ? `The ${building.name}` : `A ${building.kind === 'other' ? 'building' : building.kind}`);
  }
  for (const c of t.crossings) {
    if (Math.hypot(c.at[0] - p[0], c.at[1] - p[1]) > 20) continue;
    const line = t.lines.find((l) => l.id === c.line)!;
    const water = line.name ?? `the ${line.kind}`;
    out.push(c.kind === 'bridge' ? `A bridge over ${water}` : c.kind === 'ford' ? `A ford across ${water}`
      : `A pontoon bridge over ${water}`);
  }
  for (const line of t.lines) {
    const { k, d } = nearestSegment(line, p);
    if (d <= NEAR + (line.width ?? 0) / 2) out.push(lineText(line, k));
  }
  let place: { text: string; d: number } | null = null;
  for (const s of t.settlements) {
    const d = Math.hypot(s.at[0] - p[0], s.at[1] - p[1]);
    if (d <= REACH[s.kind] && (place === null || d < place.d)) {
      place = { text: s.kind === 'farm' ? `By ${s.name}` : `In ${s.name}, a ${s.kind}`, d };
    }
  }
  if (place !== null) out.push(place.text);
  return out;
}

export interface LegendItem {
  key: string;
  label: string;
}

const LABELS: [string, string][] = [
  ['relief', 'Higher ground (darker)'], ['cliff', 'Cliff'], ['forest', 'Woods'], ['rough', 'Rough, rocky ground'],
  ['built-up', 'Built-up ground'], ['lake', 'Lake'], ['river', 'River (deep)'], ['river-ford', 'River ford'],
  ['stream', 'Stream (deep)'], ['stream-shallow', 'Stream (shallow: a ford)'], ['road', 'Road'], ['lane', 'Farm lane'],
  ['railway', 'Railway'], ['railway-unfinished', 'Unfinished railway'], ['cut', 'Railway cut'],
  ['embankment', 'Railway embankment'], ['bridge', 'Bridge'], ['building', 'Building'],
  ['landmark', 'Church, mill or landmark'], ['fence', 'Rail fence'], ['wall', 'Stone wall'],
];

/** The legend for a map: an entry for each kind of feature it has, in a layer that is shown, in a fixed order. */
export function legendItems(t: Terrain, layers: Layers): LegendItem[] {
  const lines = (kind: string) => t.lines.filter((l) => l.kind === kind);
  const segments = (kind: string, key: 'depth' | 'profile', value: string) => lines(kind).some((l) => l[key]!.includes(value as never));
  const has: Record<string, boolean> = {
    relief: layers.relief && t.heights.values.some((v) => v !== t.heights.values[0]),
    cliff: layers.relief && lines('cliff').length > 0,
    forest: layers.woods && t.cells.includes('f'),
    rough: layers.woods && t.cells.includes('r'),
    'built-up': layers.woods && t.cells.includes('b'),
    lake: layers.water && t.cells.includes('l'),
    river: layers.water && segments('river', 'depth', 'deep'),
    'river-ford': layers.water && segments('river', 'depth', 'shallow'),
    stream: layers.water && segments('stream', 'depth', 'deep'),
    'stream-shallow': layers.water && segments('stream', 'depth', 'shallow'),
    road: layers.roads && lines('road').some((l) => !l.lane),
    lane: layers.roads && lines('road').some((l) => l.lane),
    railway: layers.roads && lines('railway').some((l) => !l.unfinished),
    'railway-unfinished': layers.roads && lines('railway').some((l) => l.unfinished),
    cut: layers.roads && segments('railway', 'profile', 'cut'),
    embankment: layers.roads && segments('railway', 'profile', 'embankment'),
    bridge: layers.roads && t.crossings.some((c) => c.kind === 'bridge'),
    building: layers.buildings && t.buildings.some((b) => !isLandmark(b)),
    landmark: layers.buildings && t.buildings.some(isLandmark),
    fence: layers.buildings && lines('fence').length > 0,
    wall: layers.buildings && lines('wall').length > 0,
  };
  return LABELS.filter(([key]) => has[key]).map(([key, label]) => ({ key, label }));
}
