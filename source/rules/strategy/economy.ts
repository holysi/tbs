import { armyBonus } from './inventory.ts';
import type { GameContent } from '../../contracts/content.ts';
import type { OfficerState, StrategyState } from '../../contracts/strategy.ts';
import type { StrategySettings } from '../../contracts/strategy.ts';
import { campaign, faction, strongestDefenders } from './forces.ts';

export function calculateOfficerCost(entry: OfficerState, content: GameContent) {
  const { costAbilityDivisor, costTroopDivisor } = campaign(content).settings;
  const total = Object.values(entry.abilities).reduce((sum, score) => sum + score, 0);
  return Math.ceil((total - entry.abilityItemUses) / costAbilityDivisor) + Math.floor(entry.troopLimit / costTroopDivisor);
}

export function calculatePersuasionGold(entry: OfficerState, content: GameContent) {
  const { persuasionGold, persuasionDiscountPerNegotiation } = campaign(content).settings;
  return Math.max(0, persuasionGold - entry.strategy.negotiation * persuasionDiscountPerNegotiation);
}

export function calculateReserveGold(troops: number, content: GameContent) {
  const { replenishTroopsPerPurchase, reserveGoldPerPurchase } = campaign(content).settings;
  return Math.ceil(troops / replenishTroopsPerPurchase) * reserveGoldPerPurchase;
}

export function calculateReplenishGold(troops: number, content: GameContent, isEmergency = false) {
  const { replenishTroopsPerPurchase, replenishGoldPerPurchase, emergencyReplenishPriceMultiplier } = campaign(content).settings;
  const gold = Math.ceil(troops / replenishTroopsPerPurchase) * replenishGoldPerPurchase;
  return isEmergency ? Math.ceil(Number((gold * emergencyReplenishPriceMultiplier).toFixed(6))) : gold;
}

function countAffordable(gold: number, price: number, content: GameContent) {
  if (price === 0) return Number.MAX_SAFE_INTEGER;
  return Math.floor(Number((gold / price).toFixed(6))) * campaign(content).settings.replenishTroopsPerPurchase;
}

export function calculateAffordableTroops(gold: number, content: GameContent, isEmergency = false) {
  const { replenishGoldPerPurchase, emergencyReplenishPriceMultiplier } = campaign(content).settings;
  return countAffordable(gold, replenishGoldPerPurchase * (isEmergency ? emergencyReplenishPriceMultiplier : 1), content);
}

export function calculateAffordableReserves(gold: number, content: GameContent) {
  return countAffordable(gold, campaign(content).settings.reserveGoldPerPurchase, content);
}

export function summarizeFaction(state: StrategyState, factionId: string, content: GameContent) {
  const { settings } = campaign(content);
  const { power, gold } = faction(state, factionId);
  const totalCost = state.officers.filter(entry => entry.factionId === factionId && entry.status === 'serving')
    .reduce((sum, entry) => sum + calculateOfficerCost(entry, content), 0);
  const isCostExceeded = totalCost > power;
  const excessCost = isCostExceeded ? totalCost - power : 0;
  const incomeShare = Math.max(settings.minimumIncomeShare,
    Number((1 - excessCost * settings.incomeLossPerExcessCost).toFixed(14)));
  const income = power * settings.goldPerPower * incomeShare;
  const adjusted = income + income * armyBonus(state, factionId, content, 'income');
  const expectedIncome = Math.floor(adjusted + Number.EPSILON * adjusted * 2);
  const provinceIds = state.provinces.filter(entry => entry.factionId === factionId).map(entry => entry.provinceId);
  const strength = strongestDefenders(state, factionId, content).reduce((sum, entry) => sum + entry.strength, 0);
  return { factionId, power, gold, totalCost, expectedIncome, isCostExceeded, excessCost, incomeShare, provinceIds, strength };
}

type TroopLimitSettings = Pick<StrategySettings, 'baseTroopLimit' | 'troopLimitPerLeadership' | 'troopLimitPerLevel'>;

export function calculateTroopLimit(leadership: number, level: number, content: GameContent) {
  return troopLimitFromSettings(leadership, level, campaign(content).settings);
}

export function troopLimitFromSettings(leadership: number, level: number, settings: TroopLimitSettings) {
  const { baseTroopLimit, troopLimitPerLeadership, troopLimitPerLevel } = settings;
  return baseTroopLimit + leadership * troopLimitPerLeadership + (level - 1) * troopLimitPerLevel;
}

export function calculateActionPoints(power: number, content: GameContent) {
  const { baseActionPoints, powerPerActionPoint, maximumActionPoints } = campaign(content).settings;
  const additional = Math.floor(power / powerPerActionPoint);
  const points = Math.min(maximumActionPoints, baseActionPoints + additional);
  return { points, nextPower: points === maximumActionPoints ? null : (additional + 1) * powerPerActionPoint };
}

export function calculateConstructionPower(entry: OfficerState, content: GameContent) {
  const { constructionBasePower, constructionAbilityDivisor } = campaign(content).settings;
  return constructionBasePower + Math.floor(entry.strategy.construction / constructionAbilityDivisor);
}
