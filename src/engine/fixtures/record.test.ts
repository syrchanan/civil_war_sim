/**
 * Re-records the golden battles (battles.json): each case's `final` from replaying it through the engine as it is
 * now, and the summaries drawn from those finals (summaries.json: order of battle, side summary, commander ratings).
 * Run on purpose only, when a result changes by design: `npm run fixtures:record`, which runs vitest in mode
 * 'record'; in any other run it is skipped.
 */

import { describe, it } from 'vitest';

import fixture from './battles.json';
import summaries from './summaries.json';
import { ratings } from '../commanders';
import { orderOfBattle, sideSummary } from '../summary';
import { type Case, replay } from './replay';

describe.skipIf(import.meta.env.MODE !== 'record')('re-record the golden fixtures', () => {
  it('battles.json and summaries.json', async () => {
    const cases = fixture.cases as unknown as Case[];
    for (const c of cases) c.final = replay(c).battle.toDict();
    const drawn = cases.map((c) => ({
      name: c.name, seed: c.seed, order_of_battle: orderOfBattle(c.final),
      side_summary: c.final.finished ? sideSummary(c.final) : null, commanders: c.final.finished ? ratings(c.final) : null,
    }));
    // a string specifier keeps Node's types out of a browser project; vitest runs this under Node
    const fs = await import(/* @vite-ignore */ 'node:fs' as string);
    const write = (name: string, data: unknown) =>
      fs.writeFileSync(new URL(`./${name}`, import.meta.url), `${JSON.stringify(data, null, 2)}\n`);
    write('battles.json', fixture);
    write('summaries.json', { description: summaries.description, cases: drawn });
  });
});
