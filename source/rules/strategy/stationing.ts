import type { GameContent } from '../../contracts/content.ts';
import type { OfficerState, StrategyState, StrategyStep } from '../../contracts/strategy.ts';
import { calculateOfficerStrength, faction, officer } from './forces.ts';
import { freeSeats, neighbors, ownedProvinceIds, owns, reachable, stationed } from './provinces.ts';

export function listStationable(state: StrategyState, officerIds: string[], content: GameContent) {
  const officers = officerIds.map(id => officer(state, id));
  const [first] = officers;
  if (!first) return [];
  return ownedProvinceIds(state, first.factionId).filter(provinceId => officers.every(entry =>
    reachable(state, entry.factionId, entry.locationProvinceId, content).includes(provinceId)));
}

export function sendToStation({ state, events }: StrategyStep, officerIds: string[], provinceId: string) {
  for (const id of officerIds) {
    const entry = officer(state, id);
    entry.hasActed = true;
    entry.destinationProvinceId = provinceId;
  }
  events.push({ kind: 'officers-stationed', officerIds: [...officerIds], provinceId });
}

export function arriveAtStations({ state, events }: StrategyStep, playerFactionId: string) {
  for (const entry of state.officers) {
    const { destinationProvinceId: provinceId, factionId, officerId } = entry;
    if (!provinceId) continue;
    entry.destinationProvinceId = '';
    if (entry.status !== 'serving' || !owns(state, factionId, provinceId)) continue;
    entry.locationProvinceId = provinceId;
    if (factionId === playerFactionId) events.push({ kind: 'officer-arrived', officerId, provinceId });
  }
}

export function settle(state: StrategyState, entry: OfficerState, preferredIds: string[], content: GameContent) {
  entry.destinationProvinceId = '';
  entry.locationProvinceId = '';
  const { capitalProvinceId } = faction(state, entry.factionId);
  const candidates = [...preferredIds, capitalProvinceId, ...ownedProvinceIds(state, entry.factionId)];
  entry.locationProvinceId = candidates.find(id => owns(state, entry.factionId, id) && freeSeats(state, id, content) > 0) ?? '';
}

function countHostilePaths(state: StrategyState, factionId: string, provinceId: string, content: GameContent) {
  return neighbors(provinceId, content).filter(id => !owns(state, factionId, id)).length;
}

export function distributeOfficers(state: StrategyState, factionId: string, content: GameContent) {
  const waiting = state.officers.filter(entry => entry.factionId === factionId && entry.status === 'serving')
    .sort((first, second) => calculateOfficerStrength(second, content) - calculateOfficerStrength(first, content));
  for (const entry of waiting) entry.locationProvinceId = entry.destinationProvinceId = '';
  const demands = ownedProvinceIds(state, factionId).map(provinceId =>
    ({ provinceId, weight: 1 + countHostilePaths(state, factionId, provinceId, content) }));
  for (const entry of waiting) {
    const crowding = ({ provinceId, weight }: { provinceId: string; weight: number }) =>
      stationed(state, factionId, provinceId).length / weight;
    const [open] = demands.filter(({ provinceId }) => freeSeats(state, provinceId, content) > 0)
      .sort((first, second) => crowding(first) - crowding(second));
    entry.locationProvinceId = open?.provinceId ?? '';
  }
}
