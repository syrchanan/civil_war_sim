/**
 * Replaying a golden battle case (battles.json): what the parity test checks and the recorder writes, in one place,
 * so the two can never drift apart.
 */

import { Battle, type FieldHolder, type ModifierInput, type OrderInput, type RoundReport } from '../battle';
import type { StateData } from '../state';
import type { Position } from '../units';

export interface Case {
  name: string;
  seed: number;
  start: StateData;
  rounds: {
    duration: number; orders: Record<string, OrderInput>; record_events: boolean;
    modifiers: Record<string, ModifierInput>; side_modifiers?: Record<string, ModifierInput>;
    positions?: Record<string, Position>;
  }[];
  finished: boolean;
  field_held_by: FieldHolder;
  final: StateData;
}

/** Fight the case from its start: the battle as it ends and each round's report. */
export function replay(c: Case): { battle: Battle; reports: RoundReport[] } {
  const battle = Battle.fromDict(structuredClone(c.start));
  const reports = c.rounds.map((r) => {
    if (r.side_modifiers !== undefined) battle.setSideModifiers(r.side_modifiers);
    for (const [uid, place] of Object.entries(r.positions ?? {})) battle.units.get(uid)!.regiment.position = place;
    return battle.resolveRound(r.duration, r.orders, r.record_events, r.modifiers);
  });
  if (c.finished) battle.finish(c.field_held_by);
  return { battle, reports };
}
