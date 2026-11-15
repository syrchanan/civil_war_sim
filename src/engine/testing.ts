/**
 * Test helpers for the engine. Terrain built the simple way: heights and ground on one grid, no lines, buildings or
 * settlements (the generator uses two grids; a test rarely needs to).
 */

import { encodeRuns, type TerrainData } from './terrain';

export function gridTerrain(cell: number, columns: number, rows: number, heights: number[], ground: string,
  meta: Record<string, unknown> = {}): TerrainData {
  const grid = { cell, columns, rows };
  return {
    heights: { ...grid, values: heights }, ground: { ...grid, runs: encodeRuns(ground) },
    lines: [], crossings: [], buildings: [], settlements: [], landforms: [], meta,
  };
}
