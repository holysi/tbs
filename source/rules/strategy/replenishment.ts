import type { GameContent } from '../../contracts/content.ts';
import type { OfficerState, ReplenishmentItem, ReplenishmentPlan, ReplenishmentQuote, StrategyState, StrategyStep } from '../../contracts/strategy.ts';
import { calculateAffordableReserves, calculateAffordableTroops, calculateReplenishGold, calculateReserveGold } from './economy.ts';
import { campaign, faction, fullTroops, officer, readyOfficers } from './forces.ts';

function localReserves(state: StrategyState, entry: OfficerState) {
  return state.provinces.find(({ provinceId, factionId }) =>
    provinceId === entry.locationProvinceId && factionId === entry.factionId)?.reserves ?? 0;
}

function quote(troops: number, reserves: number, content: GameContent, isEmergency: boolean): ReplenishmentQuote {
  const reserveTroops = Math.min(troops, reserves);
  const gold = calculateReserveGold(reserveTroops, content) + calculateReplenishGold(troops - reserveTroops, content, isEmergency);
  return { troops, reserveTroops, gold };
}

export function quoteReplenishment(state: StrategyState, officerId: string, troops: number, content: GameContent) {
  return quote(troops, localReserves(state, officer(state, officerId)), content, state.phase === 'choosing-defenders');
}

function countAffordable(missing: number, reserves: number, gold: number, content: GameContent, isEmergency: boolean) {
  const wanted = Math.min(missing, reserves);
  const reserveTroops = Math.min(wanted, calculateAffordableReserves(gold, content));
  if (reserveTroops < wanted) return reserveTroops;
  const remaining = gold - calculateReserveGold(reserveTroops, content);
  return reserveTroops + Math.min(missing - reserveTroops, calculateAffordableTroops(remaining, content, isEmergency));
}

function allocate(state: StrategyState, officers: OfficerState[], treasuryGold: number, content: GameContent, isEmergency: boolean): ReplenishmentPlan {
  const items: ReplenishmentItem[] = [];
  const usedReserves = new Map<string, number>();
  let totalTroops = 0;
  let totalReserveTroops = 0;
  let totalGold = 0;
  let missingTotalTroops = 0;
  for (const entry of officers) {
    const missing = Math.max(0, fullTroops(entry, content) - entry.troops);
    missingTotalTroops += missing;
    const used = usedReserves.get(entry.locationProvinceId) ?? 0;
    const reserves = localReserves(state, entry) - used;
    const troops = countAffordable(missing, reserves, treasuryGold - totalGold, content, isEmergency);
    if (troops <= 0) continue;
    const item = quote(troops, reserves, content, isEmergency);
    items.push({ officerId: entry.officerId, ...item });
    usedReserves.set(entry.locationProvinceId, used + item.reserveTroops);
    totalTroops += troops;
    totalReserveTroops += item.reserveTroops;
    totalGold += item.gold;
  }
  return { items, totalTroops, totalReserveTroops, totalGold, missingTotalTroops, isPartial: totalTroops < missingTotalTroops };
}

export function planReplenishment(state: StrategyState, content: GameContent, officerIds?: string[]) {
  const player = campaign(content).scenario.playerFactionId;
  const officers = state.officers.filter(entry => entry.factionId === player && entry.status === 'serving' &&
    (!officerIds || officerIds.includes(entry.officerId)));
  return allocate(state, officers, faction(state, player).gold, content, state.phase === 'choosing-defenders');
}

export function replenish(state: StrategyState, { officerId, troops, reserveTroops, gold }: ReplenishmentItem) {
  const entry = officer(state, officerId);
  entry.troops += troops;
  faction(state, entry.factionId).gold -= gold;
  const source = state.provinces.find(value => value.provinceId === entry.locationProvinceId);
  if (source) source.reserves -= reserveTroops;
}

export function replenishOfficers({ state, events }: StrategyStep, factionId: string, officers: OfficerState[],
  content: GameContent, isEmergency: boolean) {
  const { items, totalTroops, totalReserveTroops, totalGold } =
    allocate(state, officers, faction(state, factionId).gold, content, isEmergency);
  if (!totalTroops) return false;
  for (const item of items) replenish(state, item);
  events.push({ kind: 'troops-replenished', factionId, officerId: null, troops: totalTroops,
    reserveTroops: totalReserveTroops, gold: totalGold, isEmergency });
  return true;
}

function readyAt(state: StrategyState, provinceId: string) {
  const { factionId } = state.provinces.find(entry => entry.provinceId === provinceId)!;
  return readyOfficers(state, factionId).filter(entry => entry.locationProvinceId === provinceId);
}

export function replenishDefenders(step: StrategyStep, provinceId: string, factionId: string, content: GameContent) {
  const defenders = readyAt(step.state, provinceId)
    .sort((first, second) => fullTroops(second, content) - fullTroops(first, content));
  return replenishOfficers(step, factionId, defenders, content, true);
}

export function canDefend(state: StrategyState, provinceId: string, factionId: string, content: GameContent) {
  const ready = readyAt(state, provinceId);
  return ready.some(entry => entry.troops > 0) ||
    allocate(state, ready, faction(state, factionId).gold, content, true).totalTroops > 0;
}
