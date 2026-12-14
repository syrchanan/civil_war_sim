/**
 * The admin's setup, docked beside the field before the battle: the day (name, start, round length, rounds
 * planned), the ground, the deployment zones and the armies; then open round 0 for the players to deploy, or start
 * the battle at once with the units where the admin placed them.
 */

import { useState } from 'preact/hooks';

import { numberText, toNumber } from './ArmyBuilder';
import { save } from './FileBar';
import { blockSize, FIELD_PRESETS, suggestField } from './field';
import { clockText } from './format';
import type { Store } from './store';
import { COVERS, GROUND_TYPES, groundOf, RELIEFS, ROADS, SETTLEMENTS, typeName, WATERS } from './terrainGen';

/** The roads dial's settings as the admin reads them. */
const ROAD_NAMES: Record<string, string> = { none: 'None', lanes: 'Farm lanes', roads: 'Roads', railway: 'Roads and a railway' };

const cap = (p: string) => p[0].toUpperCase() + p.slice(1);

/** '1:00 to 5:00 pm' for the rounds planned; null without a start clock or a fixed number of rounds. */
export function daySpan(clock: string | null, roundLength: number, rounds: number | null): string | null {
  if (clock === null || rounds === null || !(roundLength > 0)) return null;
  return `${clockText(clock, 0)} to ${clockText(clock, roundLength * rounds)}`;
}

function TheDay({ store }: { store: Store }) {
  const rounds = store.roundsPlanned.value;
  const span = daySpan(store.startClock.value, store.duration.value, rounds);
  const setRounds = (n: number | null) => { store.roundsPlanned.value = n; };
  return (
    <section class="setup-card">
      <h3>The day</h3>
      <label>Battle name
        <input value={store.battleName.value} onInput={(e) => { store.battleName.value = e.currentTarget.value; }} />
      </label>
      <div class="pair">
        <label>First round starts
          <input type="time" value={store.startClock.value ?? ''}
            onInput={(e) => { store.startClock.value = e.currentTarget.value || null; }} />
        </label>
        <label>Round length (min)
          <input type="number" min="1" value={numberText(store.duration.value)}
            onInput={(e) => { store.duration.value = toNumber(e.currentTarget.value); }} />
        </label>
      </div>
      <div class="stepper-row">
        <span id="rounds-planned">Rounds planned</span>
        <div class="stepper" role="group" aria-labelledby="rounds-planned">
          <button aria-label="One round fewer" disabled={rounds === null || rounds <= 1}
            onClick={() => setRounds(rounds! - 1)}>−</button>
          <span class="stepper-value">{rounds ?? 'open'}</span>
          <button aria-label="One round more" onClick={() => setRounds((rounds ?? 0) + 1)}>+</button>
        </div>
        <label class="inline">
          <input type="checkbox" checked={rounds === null} onChange={(e) => setRounds(e.currentTarget.checked ? null : 4)} />
          {' '}Open-ended
        </label>
      </div>
      <p class="note">{span === null ? '' : `${span}; `}more rounds can be added during the battle.</p>
    </section>
  );
}

function TheGround({ store }: { store: Store }) {
  const spec = store.groundSpec.value;
  return (
    <section class="setup-card">
      <h3>The ground</h3>
      <label>Ground
        <select aria-label="Ground" value={spec?.type ?? 'none'} onChange={(e) => {
          const type = e.currentTarget.value;
          store.groundSpec.value = type === 'none' ? null : groundOf(type);
        }}>
          <option value="none">Open field</option>
          {GROUND_TYPES.map((t) => <option value={t}>{typeName(t)}</option>)}
        </select>
      </label>
      {spec !== null && (
        <div class="pair">
          <label>Relief
            <select aria-label="Ground relief" value={spec.relief}
              onChange={(e) => { store.groundSpec.value = { ...spec, relief: e.currentTarget.value }; }}>
              {RELIEFS.map((r) => <option value={r}>{cap(r)}</option>)}
            </select>
          </label>
          <label>Cover
            <select aria-label="Ground cover" value={spec.cover}
              onChange={(e) => { store.groundSpec.value = { ...spec, cover: e.currentTarget.value }; }}>
              {COVERS.map((c) => <option value={c}>{cap(c)}</option>)}
            </select>
          </label>
          <label>Water
            <select aria-label="Ground water" value={spec.water}
              onChange={(e) => { store.groundSpec.value = { ...spec, water: e.currentTarget.value }; }}>
              {WATERS.map((w) => <option value={w}>{cap(w)}</option>)}
            </select>
          </label>
          <label>Settlement
            <select aria-label="Ground settlement" value={spec.settlement}
              onChange={(e) => { store.groundSpec.value = { ...spec, settlement: e.currentTarget.value }; }}>
              {SETTLEMENTS.map((s) => <option value={s}>{cap(s)}</option>)}
            </select>
          </label>
          <label>Roads
            <select aria-label="Ground roads" value={spec.roads}
              onChange={(e) => { store.groundSpec.value = { ...spec, roads: e.currentTarget.value }; }}>
              {ROADS.map((r) => <option value={r}>{ROAD_NAMES[r]}</option>)}
            </select>
          </label>
        </div>
      )}
      <div class="pair">
        <label>Seed
          <input aria-label="Seed" type="number" min="0" class="num" value={numberText(store.seed.value)}
            onInput={(e) => { store.seed.value = toNumber(e.currentTarget.value); }} />
        </label>
        <button onClick={() => store.newSeed()}>New seed</button>
      </div>
      <p class="note">A type of ground sets its relief, cover, water, settlement and roads to start from. The seed draws the ground and the battle's dice.</p>
    </section>
  );
}

const presetOf = (w: number, h: number) => FIELD_PRESETS.find(([, f]) => f.width === w && f.height === h)?.[0] ?? 'Custom';
const yards = (n: number) => n.toLocaleString('en-US');

/** The field's size: a preset or a custom width and height, with the size the armies suggest. */
function TheField({ store }: { store: Store }) {
  const f = store.fieldSize.value;
  const [custom, setCustom] = useState(false);
  const preset = custom ? 'Custom' : presetOf(f.width, f.height);
  const widths = ([0, 1] as const).map((side) => store.units.value.filter((u) => u.side === side)
    .map((u) => blockSize(u.type, Number.isFinite(u.size) ? u.size : 0, Number.isFinite(u.size) ? u.size : 0,
      u.guns).width)) as [number[], number[]];
  const suggested = suggestField(widths);
  const set = (width: number, height: number) => store.setField({ width, height });
  return (
    <section class="setup-card">
      <h3>Field size</h3>
      <label>Size
        <select aria-label="Field size" value={preset} onChange={(e) => {
          const chosen = FIELD_PRESETS.find(([name]) => name === e.currentTarget.value);
          setCustom(chosen === undefined); // custom: the same size, to edit
          if (chosen !== undefined) store.setField({ ...chosen[1] });
        }}>
          {FIELD_PRESETS.map(([name, size]) => (
            <option value={name}>{name}: {yards(size.width)} × {yards(size.height)} yd</option>
          ))}
          <option value="Custom">Custom</option>
        </select>
      </label>
      {preset === 'Custom' && (
        <div class="pair">
          <label>Width (yd)
            <input type="number" min="500" max="20000" class="num" value={f.width}
              onChange={(e) => set(Number(e.currentTarget.value) || f.width, f.height)} />
          </label>
          <label>Height (yd)
            <input type="number" min="500" max="20000" class="num" value={f.height}
              onChange={(e) => set(f.width, Number(e.currentTarget.value) || f.height)} />
          </label>
        </div>
      )}
      <p class="note">
        {suggested === preset ? 'Right for these armies: each side draws up in three lines or fewer.'
          : `For these armies: ${suggested} (each side in three lines or fewer).`}
        {suggested !== preset && (
          <>{' '}<button class="link" onClick={() => {
            setCustom(false);
            store.setField({ ...FIELD_PRESETS.find(([n]) => n === suggested)![1] });
          }}>
            Use {suggested}</button></>
        )}
      </p>
    </section>
  );
}

const ZONE_FIELDS: ['x' | 'y' | 'w' | 'h', string][] = [['x', 'x'], ['y', 'y'], ['w', 'width'], ['h', 'depth']];

function Zones({ store }: { store: Store }) {
  return (
    <section class="setup-card">
      <h3>Deployment zones</h3>
      {([0, 1] as const).map((side) => {
        const zone = store.zoneRects.value[side];
        return (
          <fieldset class="zone-fields">
            <legend>{store.sides.value[side]}</legend>
            {ZONE_FIELDS.map(([key, label]) => (
              <label>{label}
                <input type="number" min="0" class="num" value={numberText(zone[key])}
                  aria-label={`${store.sides.value[side]} zone ${label} (yards)`}
                  onInput={(e) => store.setZone(side, { ...zone, [key]: toNumber(e.currentTarget.value) })} />
              </label>
            ))}
          </fieldset>
        );
      })}
      <button onClick={() => store.resetZones()}>Bands</button>
      <p class="note">Each side deploys in its zone. Place the zones anywhere on the field (drag them on the map, or
        their edges), to give one side the heights, say; Bands puts them back along each side's own edge.</p>
    </section>
  );
}

function Armies({ store }: { store: Store }) {
  return (
    <section class="setup-card">
      <h3>The armies</h3>
      <ul class="army-status">
        {([0, 1] as const).map((side) => {
          const drafts = store.units.value.filter((u) => u.side === side);
          const men = drafts.reduce((sum, u) => sum + (Number.isFinite(u.size) ? u.size : 0), 0);
          const problems = store.sideProblems(side).length;
          const r = store.review.value[side];
          return (
            <li class={`side-${side}`}>
              <strong>{store.sides.value[side]}</strong>
              <span class="note">{drafts.length} regiment{drafts.length === 1 ? '' : 's'}, {men.toLocaleString('en-US')} men</span>
              {problems > 0 && <span class="note warn">{problems} problem{problems === 1 ? '' : 's'} to check</span>}
              <span class="note">{r.approved ? '✓ Approved' : r.sentBack ? 'Sent back' : 'Not approved yet'}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** A player before any battle: how to send an army, and a practice battle against the other side's table. */
function PlayerSetup({ store }: { store: Store }) {
  const [problems, setProblems] = useState<string[]>([]);
  return (
    <div class="setup-panel">
      <p class="note dock-hint">Build your army under Armies, download it (CSV) and send it to the admin. Once both
        armies are approved, the admin sends you a file to deploy them.</p>
      <TheGround store={store} />
      <div class="setup-actions">
        <button onClick={() => setProblems(store.start())}>Start battle</button>
      </div>
      <p class="note">Start battle fights a practice battle here, against the other side's table.</p>
      {problems.length > 0 && <ul role="alert" class="problems">{problems.map((p) => <li>{p}</li>)}</ul>}
    </div>
  );
}

export function SetupPanel({ store }: { store: Store }) {
  const [problems, setProblems] = useState<string[]>([]);
  if (store.mode.value === 'player') return <PlayerSetup store={store} />;
  return (
    <div class="setup-panel">
      <TheDay store={store} />
      <TheGround store={store} />
      <TheField store={store} />
      <Zones store={store} />
      <Armies store={store} />
      <div class="setup-actions">
        <button class="primary" onClick={() => setProblems(store.openDeployment())}>Open round 0: deployment</button>
        <button onClick={() => setProblems(store.start())}>Start battle</button>
        <button onClick={() => {
          const { name, text } = store.setupDownload();
          save(name, text);
        }}>Save setup</button>
      </div>
      <p class="note">Round 0 has the players place their own regiments; Start battle fights at once, each unit where
        it stands on the map. Approve each army under Armies first.</p>
      {problems.length > 0 && <ul role="alert" class="problems">{problems.map((p) => <li>{p}</li>)}</ul>}
    </div>
  );
}
