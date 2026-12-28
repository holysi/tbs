import type { GameContent } from '../../contracts/content.ts';
import type { ProvinceIntelligence, StrategyState } from '../../contracts/strategy.ts';
import { campaign, defenders } from './forces.ts';
import { summarizeFaction } from './economy.ts';

export function activeReport(state: StrategyState, provinceId: string) {
  return state.scoutedProvinces.find(entry => entry.provinceId === provinceId && entry.untilTurn >= state.turn);
}

export function inspectProvince(state: StrategyState, provinceId: string, content: GameContent): ProvinceIntelligence | null {
  const report = activeReport(state, provinceId);
  const province = state.provinces.find(entry => entry.provinceId === provinceId);
  if (!report || !province || province.factionId === campaign(content).scenario.playerFactionId) return null;
  const { factionId } = province;
  const { power, strength } = summarizeFaction(state, factionId, content);
  const ready = new Set(defenders(state, factionId));
  const officers = state.officers.filter(entry => entry.factionId === factionId && entry.status === 'serving')
    .sort((first, second) => second.troops - first.troops)
    .map(entry => ({
      officerId: entry.officerId, name: entry.name, troopTypeId: entry.troopTypeId,
      level: entry.level, troops: entry.troops, isReady: ready.has(entry),
    }));
  const talentIds = state.officers.filter(entry => entry.status === 'free' && entry.locationProvinceId === provinceId)
    .map(entry => entry.officerId);
  return { provinceId, factionId, untilTurn: report.untilTurn, power, strength, officers, talentIds };
}
