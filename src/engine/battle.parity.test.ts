import { describe, expect, it } from 'vitest';

import fixture from './fixtures/battles.json';
import { type Case, replay } from './fixtures/replay';
import { Battle } from './battle';

describe('whole battles replay the golden fixtures exactly', () => {
  it.each(fixture.cases as unknown as Case[])('$name, seed $seed', (c) => {
    expect(Battle.fromDict(structuredClone(c.start)).toDict(), 'start state round-trips').toEqual(c.start);
    const { battle, reports } = replay(c);
    reports.forEach((report, i) => expect(report, `round ${i + 1}`).toEqual(c.final.history[i]));
    expect(battle.toDict()).toEqual(c.final);
  });

  it('a case left unfinished replays its rounds without ending the battle', () => {
    const c = (fixture.cases as unknown as Case[])[0];
    expect(replay({ ...c, finished: false }).battle.finished).toBe(false);
  });

  it('saving mid-battle and resuming is exactly like never saving', () => {
    const c = (fixture.cases as unknown as Case[]).find((x) => x.name === 'charges')!;
    const straight = Battle.fromDict(structuredClone(c.start));
    straight.resolveRound(c.rounds[0].duration, c.rounds[0].orders, false, c.rounds[0].modifiers);
    const resumed = Battle.fromJson(straight.toJson());
    for (const r of c.rounds.slice(1)) {
      expect(resumed.resolveRound(r.duration, r.orders, false, r.modifiers))
        .toEqual(straight.resolveRound(r.duration, r.orders, false, r.modifiers));
    }
    expect(resumed.toDict()).toEqual(straight.toDict());
  });
});
