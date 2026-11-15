/**
 * Re-records the golden battles (battles.json): each case's `final` from replaying it through the engine as it is
 * now. Run on purpose only, when a result changes by design: `npm run fixtures:record`, which runs vitest in mode
 * 'record'; in any other run it is skipped.
 */

import { describe, it } from 'vitest';

import fixture from './battles.json';
import { type Case, replay } from './replay';

describe.skipIf(import.meta.env.MODE !== 'record')('re-record the golden fixtures', () => {
  it('battles.json', async () => {
    for (const c of fixture.cases as unknown as Case[]) c.final = replay(c).battle.toDict();
    // a string specifier keeps Node's types out of a browser project; vitest runs this under Node
    const fs = await import(/* @vite-ignore */ 'node:fs' as string);
    fs.writeFileSync(new URL('./battles.json', import.meta.url), `${JSON.stringify(fixture, null, 2)}\n`);
  });
});
