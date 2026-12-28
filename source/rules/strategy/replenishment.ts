import type { GameContent } from '../../contracts/content.ts';
import type { OfficerState, ReplenishmentItem, ReplenishmentPlan, StrategyState, StrategyStep } from '../../contracts/strategy.ts';
import { calculateAffordableTroops, calculateReplenishGold } from './economy.ts';
import { campaign, faction, fullTroops, officer, rank, readyOfficers } from './forces.ts';

function allocate(officers: OfficerState[], treasuryGold: number, content: GameContent, isEmergency: boolean): ReplenishmentPlan {
  const items: ReplenishmentItem[] = [];
  let totalTroops = 0;
  let totalGold = 0;
  let missingTotalTroops = 0;
  for (const entry of officers) {
    const missing = Math.max(0, fullTroops(entry, content) - entry.troops);
    missingTotalTroops += missing;
    const troops = Math.min(missing, calculateAffordableTroops(treasuryGold - totalGold, content, isEmergency));
    if (troops <= 0) continue;
    const gold = calculateReplenishGold(troops, content, isEmergency);
    items.push({ officerId: entry.officerId, troops, gold });
    totalTroops += troops;
    totalGold += gold;
  }
  return { items, totalTroops, totalGold, missingTotalTroops, isPartial: totalTroops < missingTotalTroops };
}

export function planReplenishment(state: StrategyState, content: GameContent, officerIds?: string[]) {
  const player = campaign(content).scenario.playerFactionId;
  const officers = state.officers.filter(entry => entry.factionId === player && entry.status === 'serving' &&
    (!officerIds || officerIds.includes(entry.officerId)));
  return allocate(officers, faction(state, player).gold, content, state.phase === 'choosing-defenders');
}

export function replenishOfficers({ state, events }: StrategyStep, factionId: string, officers: OfficerState[],
  content: GameContent, isEmergency: boolean) {
  const treasury = faction(state, factionId);
  const { items, totalTroops, totalGold } = allocate(officers, treasury.gold, content, isEmergency);
  if (!totalTroops) return false;
  for (const { officerId, troops } of items) officer(state, officerId).troops += troops;
  treasury.gold -= totalGold;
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
