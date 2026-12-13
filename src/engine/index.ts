// The battle engine, first ported from the former Python engine. Same seed, same battle: every piece is checked
// against golden fixtures recorded from it (./fixtures/, now frozen).
export { ValueError } from './errors';
export { exp, log } from './fdlibm';
export { breakFraction, breakScale, MoraleState } from './morale';
export { cosDeg, sinDeg } from './trig';
export {
  decodeRuns, encodeRuns, GROUND, heightOn, LANDFORM_LINES, LOWERED, PROFILES, slopeOn, Terrain,
} from './terrain';
export type {
  BuildingData, CrossingData, Ground, GroundCode, HeightsData, LandformData, LandformKind, LineData, Point2, SettlementData,
  TerrainData,
} from './terrain';
export {
  AftermathParams, BattleParams, ChargeParams, CombatParams, FlankParams, FlightParams, MatchupParams, MoraleParams,
  RallyParams, SightParams,
  RangeParams,
  roundHalfEven,
  UNIT_TYPES, WEAPON_CODES,
} from './params';
export type {
  AftermathData, ChargeData, CombatData, MatchupData, MatchupOverride, MoraleData, Overrides, ParamsData, RallyData,
  RangeBand, RangeData, FlankData, FlightData, SightData,
  ShockBonus, Stats, Unit,
} from './params';
export { Rng } from './rng';
export { DEFAULT_FIELD, fieldOf, inside, ORG_KEYS, PHASES, validateOrg, validatePlan } from './plan';
export type { DeployZone, FieldSize, Org, OrgKey, Phase, Plan } from './plan';
export { sightBetween, sightings } from './sight';
export type { Sighting } from './sight';
export {
  ArtilleryBattery, CavalryRegiment, closestMoraleStat, InfantryRegiment, parseStats, Regiment,
} from './units';
export type { Position, RegimentOptions } from './units';
export {
  Battle, BattleUnit, makeOrder, MODIFIER_KEYS, ON_BREAK, ORDER_KEYS, validateModifiers, validateSideModifiers,
} from './battle';
export type {
  BattleResult, BySide, CasualtyEvent, Charge, Engagement, FieldHolder, FieldTest, Modifier, ModifierInput, Order,
  Flight, OrderInput, Rally, Retarget, RoundReport, UnitOutcome, UnitReport, UnitSpec, Zone,
} from './battle';
export { RuntimeError } from './errors';
export { battleFromDict, battleTag, battleToDict, FORMAT, VERSION } from './state';
export type { StateData, UnitData } from './state';
export { orderOfBattle, sideSummary, verdicts } from './summary';
export type { SideOrder, SideSummary, TypeTotal, Verdict } from './summary';
export { expectedShare, general, ratingParts, ratings, resultParts, resultShares, sidePower, unitPower } from './commanders';
export type { CommandersConfig, General, Rating, ResultParts, SideResult } from './commanders';
export { estimateRound, quantile } from './estimate';
export type { ChargeEstimate, Range, RoundEstimate, UnitEstimate } from './estimate';
export { PLAYER_FORMAT, PLAYER_VERSION, playerFile, roughly, UNKNOWN_STATS } from './playerFile';
export type { PlayerFile } from './playerFile';
