import type { GameContent } from '../../contracts/content.ts';
import type { OfficerState, StrategyState, StrategyStep } from '../../contracts/strategy.ts';
import { calculateAffordableTroops, calculateReplenishGold } from './economy.ts';
import { faction, fullTroops, rank, readyOfficers } from './forces.ts';

export function replenishOfficers({ state, events }: StrategyStep, factionId: string, officers: OfficerState[],
  content: GameContent, isEmergency: boolean) {
  const treasury = faction(state, factionId);
  let totalTroops = 0;
  let totalGold = 0;
  for (const entry of officers) {
    const affordable = calculateAffordableTroops(treasury.gold, content, isEmergency);
    const troops = Math.max(0, Math.min(fullTroops(entry, content) - entry.troops, affordable));
    if (!troops) continue;
    const gold = calculateReplenishGold(troops, content, isEmergency);
    entry.troops += troops;
    treasury.gold -= gold;
    totalTroops += troops;
    totalGold += gold;
  }
  if (!totalTroops) return false;
  events.push({ kind: 'troops-replenished', factionId, officerId: null, troops: totalTroops, gold: totalGold, isEmergency });
  return true;
}

export function replenishDefenders(step: StrategyStep, factionId: string, content: GameContent) {
  const { state } = step;
  const atFullStrength = readyOfficers(state, factionId).map(entry =>
    ({ ...entry, troops: Math.max(entry.troops, fullTroops(entry, content)) }));
  const defenders = rank(atFullStrength, content, content.battleSettings.maximumUnitsPerSide)
    .map(({ officerId }) => state.officers.find(entry => entry.officerId === officerId)!);
  return replenishOfficers(step, factionId, defenders, content, true);
}

export function canReplenishDefenders(state: StrategyState, factionId: string, content: GameContent) {
  return calculateAffordableTroops(faction(state, factionId).gold, content, true) > 0 &&
    readyOfficers(state, factionId).some(entry => entry.troops < entry.troopLimit);
}
