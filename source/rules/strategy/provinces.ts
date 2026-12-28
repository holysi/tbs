import type { GameContent } from '../../contracts/content.ts';
import type { ProvinceState, ProvinceSummary, StrategyState } from '../../contracts/strategy.ts';
import { campaign, faction } from './forces.ts';

export function province(state: StrategyState, provinceId: string): ProvinceState {
  const entry = state.provinces.find(value => value.provinceId === provinceId);
  if (!entry) throw new Error('找不到領國：' + provinceId);
  return entry;
}

export function neighbors(provinceId: string, content: GameContent) {
  return campaign(content).scenario.provinces.find(entry => entry.id === provinceId)?.neighborIds ?? [];
}

export function ownedProvinceIds(state: StrategyState, factionId: string) {
  return state.provinces.filter(entry => entry.factionId === factionId).map(entry => entry.provinceId);
}

export function owns(state: StrategyState, factionId: string, provinceId: string) {
  return state.provinces.some(entry => entry.provinceId === provinceId && entry.factionId === factionId);
}

export function stationed(state: StrategyState, factionId: string, provinceId: string) {
  return state.officers.filter(entry => entry.status === 'serving' && entry.factionId === factionId &&
    entry.locationProvinceId === provinceId);
}

function assigned(state: StrategyState, factionId: string, provinceId: string) {
  return state.officers.filter(entry => entry.status === 'serving' && entry.factionId === factionId &&
    (entry.destinationProvinceId || entry.locationProvinceId) === provinceId).length;
}

export function officerSeats(state: StrategyState, provinceId: string, content: GameContent) {
  const { baseOfficerSeats, officerSeatsPerPath, maximumOfficerSeats, capitalOfficerSeats } = campaign(content).settings;
  const seats = Math.min(maximumOfficerSeats, baseOfficerSeats + neighbors(provinceId, content).length * officerSeatsPerPath);
  const isCapital = faction(state, province(state, provinceId).factionId).capitalProvinceId === provinceId;
  return isCapital ? Math.max(capitalOfficerSeats, seats) : seats;
}

export function freeSeats(state: StrategyState, provinceId: string, content: GameContent) {
  const { factionId } = province(state, provinceId);
  return Math.max(0, officerSeats(state, provinceId, content) - assigned(state, factionId, provinceId));
}

export function reserveLimit(provinceId: string, content: GameContent) {
  const { baseReserveLimit, reserveLimitPerPath } = campaign(content).settings;
  return baseReserveLimit + neighbors(provinceId, content).length * reserveLimitPerPath;
}

function reserveGrowth(state: StrategyState, factionId: string, content: GameContent) {
  const total = faction(state, factionId).power * campaign(content).settings.reserveGrowthPerPower;
  return Math.floor(total / Math.max(1, ownedProvinceIds(state, factionId).length));
}

export function growReserves(state: StrategyState, content: GameContent) {
  const { excessReserveLossShare } = campaign(content).settings;
  const { playerFactionId } = campaign(content).scenario;
  let dismissed = 0;
  for (const entry of state.provinces) {
    const limit = reserveLimit(entry.provinceId, content);
    const excess = entry.reserves - limit;
    if (excess <= 0) {
      entry.reserves = Math.min(limit, entry.reserves + reserveGrowth(state, entry.factionId, content));
      continue;
    }
    const lost = Math.ceil(excess * excessReserveLossShare);
    entry.reserves -= lost;
    if (entry.factionId === playerFactionId) dismissed += lost;
  }
  return dismissed;
}

export function reachable(state: StrategyState, factionId: string, provinceId: string, content: GameContent) {
  if (!provinceId) return ownedProvinceIds(state, factionId);
  const connected = new Set([provinceId]);
  for (const id of connected) {
    for (const neighbor of neighbors(id, content)) if (owns(state, factionId, neighbor)) connected.add(neighbor);
  }
  connected.delete(provinceId);
  return [...connected];
}

export function nearestOwned(state: StrategyState, factionId: string, provinceId: string, content: GameContent) {
  const { capitalProvinceId } = faction(state, factionId);
  const visited = new Set([provinceId]);
  let ring = [provinceId];
  while (ring.length) {
    ring = [...new Set(ring.flatMap(id => neighbors(id, content)))].filter(id => !visited.has(id));
    for (const id of ring) visited.add(id);
    const [nearest] = ring.filter(id => owns(state, factionId, id)).sort((first, second) =>
      Number(second === capitalProvinceId) - Number(first === capitalProvinceId) ||
      province(state, first).reserves - province(state, second).reserves);
    if (nearest) return nearest;
  }
  return null;
}

export function musterMilitia(provinceId: string, content: GameContent) {
  const { baseMilitia, militiaPerPath } = campaign(content).settings;
  return baseMilitia + neighbors(provinceId, content).length * militiaPerPath;
}

export function countGarrison(state: StrategyState, provinceId: string, content: GameContent) {
  const siege = state.pendingBattle;
  const militia = siege?.provinceId === provinceId ? siege.militia : musterMilitia(provinceId, content);
  return Math.min(province(state, provinceId).reserves + militia, campaign(content).settings.garrisonMaximumTroops);
}

export function summarizeProvince(state: StrategyState, provinceId: string, content: GameContent): ProvinceSummary {
  const { factionId, reserves } = province(state, provinceId);
  return {
    provinceId, factionId, reserves,
    pathCount: neighbors(provinceId, content).length,
    isCapital: faction(state, factionId).capitalProvinceId === provinceId,
    officerIds: stationed(state, factionId, provinceId).map(entry => entry.officerId),
    arrivingOfficerIds: state.officers.filter(entry => entry.status === 'serving' && entry.factionId === factionId &&
      entry.destinationProvinceId === provinceId).map(entry => entry.officerId),
    officerSeats: officerSeats(state, provinceId, content),
    freeSeats: freeSeats(state, provinceId, content),
    reserveLimit: reserveLimit(provinceId, content),
    reserveGrowth: reserveGrowth(state, factionId, content),
    militia: musterMilitia(provinceId, content),
    garrisonTroops: countGarrison(state, provinceId, content),
  };
}
