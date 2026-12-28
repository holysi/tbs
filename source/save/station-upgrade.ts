import { isRecord } from '../content/validation.ts';
import type { GameContent } from '../contracts/content.ts';
import type { StrategyState } from '../contracts/strategy.ts';
import { reserveLimit } from '../rules/strategy/provinces.ts';
import { distributeOfficers, settle } from '../rules/strategy/stationing.ts';

const battlePhases = ['battle', 'choosing-defenders'];

export function addStationFields(state: Record<string, unknown>) {
  const extend = (entries: unknown, fields: object) =>
    Array.isArray(entries) ? entries.map(entry => isRecord(entry) ? { ...entry, ...fields } : entry) : entries;
  const officers = Array.isArray(state.officers) ? state.officers.map(entry => !isRecord(entry) ? entry :
    { ...entry, destinationProvinceId: '', ...(entry.status === 'free' ? {} : { locationProvinceId: '' }) }) : state.officers;
  const isFighting = battlePhases.includes(String(state.phase));
  return {
    ...state, officers,
    factions: extend(state.factions, { capitalProvinceId: '' }),
    provinces: extend(state.provinces, { reserves: 0 }),
    siegesThisTurn: 0, pendingRetreat: null, pendingBattle: null,
    ...(isFighting ? { phase: 'player-actions', waitingEnemyFactionIds: [] } : {}),
  };
}

export function calculateStartingReserves(provinceId: string, content: GameContent) {
  return Math.floor(reserveLimit(provinceId, content) * content.campaign!.settings.startingReserveShare);
}

export function assignStations(state: StrategyState, content: GameContent, isRedistributing: boolean) {
  for (const entry of state.factions) {
    const { factionId, capitalProvinceId } = entry;
    const owned = state.provinces.filter(value => value.factionId === factionId).map(value => value.provinceId);
    if (!owned.length) continue;
    const starting = content.campaign!.scenario.startingFactions.find(value => value.factionId === factionId)?.provinceIds ?? [];
    if (!owned.includes(capitalProvinceId)) entry.capitalProvinceId = starting.find(id => owned.includes(id)) ?? owned[0]!;
    const serving = state.officers.filter(value => value.status === 'serving' && value.factionId === factionId);
    if (isRedistributing || serving.every(value => !value.locationProvinceId)) distributeOfficers(state, factionId, content);
    else for (const value of serving) if (!value.locationProvinceId && !value.destinationProvinceId) settle(state, value, [], content);
  }
}
