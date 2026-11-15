/**
 * The map: the field in yards (its size chosen per battle), how big each unit is drawn on it, where units start,
 * and the geometry of facings and front arcs.
 */

import { DEFAULT_FIELD, type FieldSize } from '../engine';

/** The default field, in yards: a battle's own size is in its plan (fieldOf). */
export const FIELD: FieldSize = DEFAULT_FIELD;

/** The field sizes offered in setup, smallest first. */
export const FIELD_PRESETS: [string, FieldSize][] = [
  ['Small', { width: 2000, height: 1200 }],
  ['Medium', { width: 4000, height: 2400 }],
  ['Large', { width: 8000, height: 4800 }],
];

const MIN_WIDTH = 20; // yards: even a tiny unit stays visible
const GAP = 60; // yards between neighbouring units in the default layout
const LINE_GAP = 120; // yards between a side's first and second line
const MARGIN = 100; // yards kept clear at the field's edges

// Display scale, from drill-book frontages: men stand in two ranks; a file takes about 2/3 yd (infantry) or
// 1.1 yd (cavalry); a gun with its crew takes about 15 yd.
const PER_FILE: Record<string, number> = { inf: 0.66, cav: 1.1 };
const BASE_DEPTH: Record<string, number> = { inf: 20, cav: 40, art: 40 };
const PER_GUN = 15;

export interface Point {
  x: number;
  y: number;
}

/**
 * A unit's block on the field, in yards. Infantry and cavalry are as wide as their front (men in two ranks), and
 * deeper when the front is narrower than the unit; a battery is as wide as its guns.
 */
export function blockSize(type: string | null, men: number, front: number, guns: number | null):
  { width: number; depth: number } {
  const kind = type ?? 'inf';
  if (kind === 'art') return { width: Math.max(MIN_WIDTH, (guns ?? 0) * PER_GUN), depth: BASE_DEPTH.art };
  const width = Math.max(MIN_WIDTH, Math.round((front / 2) * PER_FILE[kind]));
  const depth = Math.round(BASE_DEPTH[kind] * Math.max(1, front > 0 ? men / front : 1));
  return { width, depth };
}

/** A side's deployment zone, in yards (as in the battle's plan). */
export interface ZoneRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** How far inside its zone's front edge a side's first line stands. */
export const ZONE_INSET = 60;
/** The default zone depth on the default field: its first line then stands where the zoneless layout puts it. */
export const DEFAULT_ZONE_DEPTH = 360;
/** The default zone depth on any field: the same share of its height (360 yd of 1,200). */
export const defaultZoneDepth = (field: FieldSize): number => Math.round(field.height * 0.3);

/** A band along a side's own edge of the field: side 0 the bottom, side 1 the top. */
export function zoneBand(side: 0 | 1, depth: number, field: FieldSize = FIELD): ZoneRect {
  return { x: 0, y: side === 0 ? field.height - depth : 0, w: field.width, h: depth };
}

/** The smallest a deployment zone can be each way, in yards. */
export const MIN_ZONE = 50;

export type ZoneEdgeName = 'top' | 'right' | 'bottom' | 'left';

/**
 * A zone with one edge moved to `to` (yards: a y for the top or bottom, an x for the left or right), the opposite edge
 * staying put; kept on the field and at least MIN_ZONE each way. Whole yards.
 */
export function moveEdge(z: ZoneRect, edge: ZoneEdgeName, to: number, field: FieldSize = FIELD): ZoneRect {
  const [right, bottom] = [z.x + z.w, z.y + z.h];
  const at = Math.round(to);
  if (edge === 'top') {
    const y = Math.min(bottom - MIN_ZONE, Math.max(0, at));
    return { ...z, y, h: bottom - y };
  }
  if (edge === 'bottom') return { ...z, h: Math.min(field.height, Math.max(z.y + MIN_ZONE, at)) - z.y };
  if (edge === 'left') {
    const x = Math.min(right - MIN_ZONE, Math.max(0, at));
    return { ...z, x, w: right - x };
  }
  return { ...z, w: Math.min(field.width, Math.max(z.x + MIN_ZONE, at)) - z.x };
}

/** A zone moved by (dx, dy) yards, as far as the field allows. Whole yards. */
export function moveZone(z: ZoneRect, dx: number, dy: number, field: FieldSize = FIELD): ZoneRect {
  return {
    ...z,
    x: Math.round(Math.min(field.width - z.w, Math.max(0, z.x + dx))),
    y: Math.round(Math.min(field.height - z.h, Math.max(0, z.y + dy))),
  };
}

/** What is wrong with a zone on the field (outside it, or smaller than MIN_ZONE either way), or null. */
export function zoneProblem(z: ZoneRect, field: FieldSize): string | null {
  const ok = [z.x, z.y, z.w, z.h].every(Number.isFinite) && z.w >= MIN_ZONE && z.h >= MIN_ZONE
    && z.x >= 0 && z.y >= 0 && z.x + z.w <= field.width && z.y + z.h <= field.height;
  return ok ? null : `must lie on the field, at least ${MIN_ZONE} yards each way`;
}

/** Do two zones overlap (more than touching)? */
export const zonesOverlap = (a: ZoneRect, b: ZoneRect): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** How many lines a side's units would stand in across a field (the default layout's wrapping). */
export function linesNeeded(widths: number[], field: FieldSize): number {
  const room = field.width - 2 * MARGIN;
  let lines = widths.length ? 1 : 0;
  let used = 0;
  for (const w of widths) {
    const need = used ? used + GAP + w : w;
    if (used && need > room) {
      lines += 1;
      used = w;
    } else {
      used = need;
    }
  }
  return lines;
}

/** The smallest preset field on which each side's units stand in at most three lines (else the largest). */
export function suggestField(widths: [number[], number[]]): string {
  const fits = FIELD_PRESETS.find(([, f]) => widths.every((w) => linesNeeded(w, f) <= 3));
  return (fits ?? FIELD_PRESETS[FIELD_PRESETS.length - 1])[0];
}

/**
 * Where units start: side 0 in a line across the lower part of the field, side 1 across the upper part, each
 * line centred, wrapping to a second line behind the first when it runs out of room. With a side's zone, its first
 * line stands just inside the zone's edge towards the enemy, centred on the zone.
 */
export function defaultLayout(units: { id: string; side: 0 | 1; width: number }[],
  zones: Partial<Record<string, ZoneRect>> = {}, field: FieldSize = FIELD): Record<string, Point> {
  const layout: Record<string, Point> = {};
  for (const side of [0, 1] as const) {
    const zone = zones[String(side)] ?? zoneBand(side, defaultZoneDepth(field), field);
    const inset = Math.min(ZONE_INSET, zone.h / 2);
    const front = side === 0 ? zone.y + inset : zone.y + zone.h - inset;
    const back = side === 0 ? LINE_GAP : -LINE_GAP;
    const room = zone.w > 2 * MARGIN ? zone.w - 2 * MARGIN : zone.w;
    const lines: { id: string; width: number }[][] = [[]];
    let used = 0; // yards taken in the current line
    for (const u of units.filter((u) => u.side === side)) {
      const line = lines[lines.length - 1];
      const need = line.length ? used + GAP + u.width : u.width;
      if (line.length && need > room) {
        lines.push([u]);
        used = u.width;
      } else {
        line.push(u);
        used = need;
      }
    }
    lines.forEach((line, n) => {
      const total = line.reduce((s, u) => s + u.width, 0) + GAP * Math.max(0, line.length - 1);
      let left = zone.x + (zone.w - total) / 2;
      for (const u of line) {
        layout[u.id] = { x: Math.round(left + u.width / 2), y: front + n * back }; // whole yards
        left += u.width + GAP;
      }
    });
  }
  return layout;
}

/** A point kept on the field, in whole yards. */
export function clampToField(p: Point, field: FieldSize = FIELD): Point {
  return {
    x: Math.round(Math.min(field.width, Math.max(0, p.x))),
    y: Math.round(Math.min(field.height, Math.max(0, p.y))),
  };
}

/** A unit's place on the map: where it stands (yards) and which way its front faces. */
export interface Place extends Point {
  facing: number;
}

/**
 * Facings are compass degrees, clockwise from the top of the map (towards y = 0), in [0, 360). Each side starts
 * facing the other: side 0 up the map, side 1 down it.
 */
export const defaultFacing = (side: 0 | 1): number => (side === 0 ? 0 : 180);

/** A facing turned by some degrees (negative: anticlockwise), kept within one turn. */
export const turned = (facing: number, by: number): number => (((facing + by) % 360) + 360) % 360;

/** The facing that points from one point towards another, in whole degrees. */
export const bearing = (from: Point, to: Point): number =>
  turned(Math.round((Math.atan2(to.x - from.x, from.y - to.y) * 180) / Math.PI), 0);

const tenth = (v: number): number => Math.round(v * 10) / 10 + 0; // + 0: no '-0'

/**
 * An SVG path for a unit's front arc: a wedge from `at`, centred on `facing` (compass degrees), `half` degrees
 * either side, out to `radius` yards. A full turn is a circle.
 */
export function arcPath(at: Point, facing: number, half: number, radius: number): string {
  const r = tenth(radius);
  if (half >= 180) {
    return `M${tenth(at.x - radius)} ${tenth(at.y)} A${r} ${r} 0 1 1 ${tenth(at.x + radius)} ${tenth(at.y)} `
      + `A${r} ${r} 0 1 1 ${tenth(at.x - radius)} ${tenth(at.y)} Z`;
  }
  const corner = (deg: number) => {
    const rad = (deg * Math.PI) / 180;
    return `${tenth(at.x + Math.sin(rad) * radius)} ${tenth(at.y - Math.cos(rad) * radius)}`;
  };
  return `M${tenth(at.x)} ${tenth(at.y)} L${corner(facing - half)} A${r} ${r} 0 ${half > 90 ? 1 : 0} 1 `
    + `${corner(facing + half)} Z`;
}

export type Formation = 'line' | 'lines' | 'column';

/**
 * Where a group's regiments stand drawn up around a point, facing the enemy (side 0 up the map, side 1 down it):
 * in one line, side by side; in two lines, the second behind the first; or in column, one behind another.
 */
export function formation(units: { id: string; width: number; depth: number }[], centre: Point, side: 0 | 1,
  kind: Formation): Record<string, Point> {
  const back = side === 0 ? 1 : -1; // towards the side's own edge
  const row = (members: typeof units, y: number): Record<string, Point> => {
    const total = members.reduce((s, u) => s + u.width, 0) + GAP * Math.max(0, members.length - 1);
    let left = centre.x - total / 2;
    return Object.fromEntries(members.map((u) => {
      const at = { x: Math.round(left + u.width / 2), y: Math.round(y) };
      left += u.width + GAP;
      return [u.id, at];
    }));
  };
  if (kind === 'line') return row(units, centre.y);
  if (kind === 'lines') {
    const first = Math.ceil(units.length / 2);
    return { ...row(units.slice(0, first), centre.y - (back * LINE_GAP) / 2),
      ...row(units.slice(first), centre.y + (back * LINE_GAP) / 2) };
  }
  // a column, its head towards the enemy
  const length = units.reduce((s, u) => s + u.depth, 0) + 40 * Math.max(0, units.length - 1);
  let at = centre.y - (back * length) / 2;
  return Object.fromEntries(units.map((u) => {
    const y = at + (back * u.depth) / 2;
    at += back * (u.depth + 40);
    return [u.id, { x: Math.round(centre.x), y: Math.round(y) }];
  }));
}

/**
 * A formation's places shifted as one, the least that brings every place inside a zone (where the engine checks
 * each unit's centre); one wider or deeper than the zone is centred on it along that way.
 */
export function shiftInto(places: Record<string, Point>, zone: ZoneRect): Record<string, Point> {
  const pts = Object.values(places);
  if (pts.length === 0) return places;
  const along = (lo: number, hi: number, from: number, size: number) => {
    if (hi - lo > size) return from + size / 2 - (lo + hi) / 2;
    return Math.max(from - lo, 0) + Math.min(from + size - hi, 0);
  };
  const dx = along(Math.min(...pts.map((p) => p.x)), Math.max(...pts.map((p) => p.x)), zone.x, zone.w);
  const dy = along(Math.min(...pts.map((p) => p.y)), Math.max(...pts.map((p) => p.y)), zone.y, zone.h);
  return Object.fromEntries(Object.entries(places)
    .map(([id, p]) => [id, { x: Math.round(p.x + dx), y: Math.round(p.y + dy) }]));
}

/** A label's box on the map (yards, top-left corner), to tell which would overlap. */
export interface LabelBox {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The labels that can be drawn without overlapping, taken in the order given (most wanted first). */
export function declutter(boxes: LabelBox[]): Set<string> {
  const kept: LabelBox[] = [];
  for (const b of boxes) {
    if (kept.every((k) => b.x >= k.x + k.w || k.x >= b.x + b.w || b.y >= k.y + k.h || k.y >= b.y + b.h)) kept.push(b);
  }
  return new Set(kept.map((b) => b.id));
}
