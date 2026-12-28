import type { GameContent } from '../../contracts/content.ts';
import type { OfficerState, StrategyState } from '../../contracts/strategy.ts';
import { defendersOf, sumStrength } from './forces.ts';
import { neighbors, officerSeats, ownedProvinceIds, owns, reachable, summarizeProvince } from './provinces.ts';

type Demand = { provinceId: string; threat: number; seats: number; wanted: number; present: number };

const toleratedImbalance = 2;

function listDemands(state: StrategyState, factionId: string, content: GameContent): Demand[] {
  const demands = ownedProvinceIds(state, factionId).map(provinceId => {
    const hostile = neighbors(provinceId, content).filter(id => !owns(state, factionId, id));
    const { officerIds, arrivingOfficerIds } = summarizeProvince(state, provinceId, content);
    const threat = hostile.reduce((sum, id) => sum + 1 + sumStrength(defendersOf(state, id), content), 0);
    return { provinceId, threat, seats: officerSeats(state, provinceId, content), wanted: 0,
      present: officerIds.length + arrivingOfficerIds.length };
  });
  let remaining = demands.reduce((sum, entry) => sum + entry.present, 0) +
    state.officers.filter(entry => entry.factionId === factionId && entry.status === 'serving' && !entry.locationProvinceId).length;
  while (remaining > 0) {
    const [neediest] = demands.filter(entry => entry.threat > 0 && entry.wanted < entry.seats)
      .sort((first, second) => Number(first.wanted > 0) - Number(second.wanted > 0) ||
        second.threat / (second.wanted + 1) - first.threat / (first.wanted + 1));
    if (!neediest) break;
    neediest.wanted++;
    remaining--;
  }
  return demands;
}

export function redeploy(state: StrategyState, factionId: string, idle: OfficerState[], content: GameContent) {
  const demands = listDemands(state, factionId, content);
  for (const entry of idle) {
    const source = demands.find(({ provinceId }) => provinceId === entry.locationProvinceId);
    if (source && source.present <= source.wanted) continue;
    const connected = reachable(state, factionId, entry.locationProvinceId, content);
    const [target] = demands.filter(({ provinceId, present, wanted }) => connected.includes(provinceId) && present < wanted)
      .sort((first, second) => Number(first.present > 0) - Number(second.present > 0) ||
        (second.wanted - second.present) - (first.wanted - first.present));
    if (!target) continue;
    if (source && target.present > 0 && source.present - source.wanted + target.wanted - target.present <= toleratedImbalance) continue;
    target.present++;
    if (source) source.present--;
    entry.destinationProvinceId = target.provinceId;
    entry.hasActed = true;
  }
}
