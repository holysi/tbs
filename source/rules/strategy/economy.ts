import { armyBonus } from './inventory.ts';
import type { GameContent } from '../../contracts/content.ts';
import type { OfficerState, StrategyState } from '../../contracts/strategy.ts';
import { campaign, faction, strongest } from './forces.ts';

export function calculateOfficerCost(entry: OfficerState, content: GameContent) {
  const { costAbilityDivisor, costTroopDivisor } = campaign(content).settings;
  const total = Object.values(entry.abilities).reduce((sum, score) => sum + score, 0);
  return Math.ceil((total - entry.abilityItemUses) / costAbilityDivisor) + Math.floor(entry.troopLimit / costTroopDivisor);
}

export function calculatePersuasionGold(entry: OfficerState, content: GameContent) {
  const { persuasionGold, persuasionDiscountPerNegotiation } = campaign(content).settings;
  return Math.max(0, persuasionGold - entry.strategy.negotiation * persuasionDiscountPerNegotiation);
}

export function calculateReplenishGold(troops: number, content: GameContent) {
  const { replenishTroopsPerPurchase, replenishGoldPerPurchase } = campaign(content).settings;
  return Math.ceil(troops / replenishTroopsPerPurchase) * replenishGoldPerPurchase;
}

export function summarizeFaction(state: StrategyState, factionId: string, content: GameContent) {
  const { scenario, settings } = campaign(content);
  const { power, gold } = faction(state, factionId);
  const totalCost = state.officers.filter(entry => entry.factionId === factionId && entry.status === 'serving')
    .reduce((sum, entry) => sum + calculateOfficerCost(entry, content), 0);
  const isCostExceeded = factionId === scenario.playerFactionId && totalCost > power;
  const income = power * settings.goldPerPower * (isCostExceeded ? settings.exceededCostIncomeShare : 1);
  const expectedIncome = Math.floor(income + income * armyBonus(state, factionId, content, 'income'));
  const provinceIds = state.provinces.filter(entry => entry.factionId === factionId).map(entry => entry.provinceId);
  const strength = strongest(state, factionId, content).reduce((sum, entry) => sum + entry.strength, 0);
  return { factionId, power, gold, totalCost, expectedIncome, isCostExceeded, provinceIds, strength };
}
