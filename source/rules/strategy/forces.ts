import { calculateAbilities } from './inventory.ts';
import type { GameContent } from '../../contracts/content.ts';
import type { OfficerState, StrategyState } from '../../contracts/strategy.ts';

export function campaign(content: GameContent) {
  if (!content.campaign) throw new Error('戰略內容無法使用，請檢查情境與設定。');
  return content.campaign;
}

export function faction(state: StrategyState, factionId: string) {
  const entry = state.factions.find(value => value.factionId === factionId);
  if (!entry) throw new Error('找不到勢力：' + factionId);
  return entry;
}

export function officer(state: StrategyState, officerId: string) {
  const entry = state.officers.find(value => value.officerId === officerId);
  if (!entry) throw new Error('找不到武將：' + officerId);
  return entry;
}

export function available(state: StrategyState, factionId: string) {
  return defenders(state, factionId).filter(entry => !entry.hasActed);
}

export function defenders(state: StrategyState, factionId: string) {
  return readyOfficers(state, factionId).filter(entry => entry.troops > 0);
}

export function readyOfficers(state: StrategyState, factionId: string) {
  return state.officers.filter(entry => entry.status === 'serving' && entry.factionId === factionId &&
    entry.availableFromTurn <= state.turn);
}

export function troopType(entry: Pick<OfficerState, 'troopTypeId'>, content: GameContent) {
  const type = content.troopTypes.find(value => value.id === entry.troopTypeId);
  if (!type) throw new Error('找不到兵種：' + entry.troopTypeId);
  return type;
}

export function strongest(state: StrategyState, factionId: string, content: GameContent,
  limit = content.battleSettings.maximumUnitsPerSide) {
  return rank(available(state, factionId), content, limit);
}

export function defendersOf(state: StrategyState, provinceId: string) {
  const factionId = state.provinces.find(entry => entry.provinceId === provinceId)?.factionId ?? '';
  return defenders(state, factionId).filter(entry => entry.locationProvinceId === provinceId);
}

export function attackersOf(state: StrategyState, factionId: string, provinceId: string, content: GameContent) {
  const target = campaign(content).scenario.provinces.find(entry => entry.id === provinceId);
  return available(state, factionId).filter(entry => target?.neighborIds.includes(entry.locationProvinceId) &&
    state.provinces.some(({ provinceId: id, factionId: owner }) => id === entry.locationProvinceId && owner === factionId));
}

export function strongestDefenders(state: StrategyState, factionId: string, content: GameContent) {
  return rank(defenders(state, factionId), content, content.battleSettings.maximumUnitsPerSide);
}

export function calculateOfficerStrength(entry: OfficerState, content: GameContent) {
  return calculateStrength({ ...entry, abilities: calculateAbilities(entry, content) }, content);
}

export function calculateStrength(entry: Pick<OfficerState, 'troopTypeId' | 'troops' | 'abilities'>, content: GameContent) {
  const { abilityBonusPerPoint } = content.battleSettings;
  const { abilities } = entry;
  const type = troopType(entry, content);
  const attack = type.attack * (1 + abilities[type.attackAbility] * abilityBonusPerPoint);
  const defense = type.defense * (1 + abilities.defense * abilityBonusPerPoint);
  return entry.troops * (attack + defense);
}

export function rank(candidates: OfficerState[], content: GameContent, limit: number) {
  return candidates.map(entry => ({ officerId: entry.officerId, strength: calculateOfficerStrength(entry, content) }))
    .sort((first, second) => second.strength - first.strength).slice(0, limit);
}

export function sumStrength(entries: OfficerState[], content: GameContent) {
  return entries.reduce((sum, entry) => sum + calculateOfficerStrength(entry, content), 0);
}

export function targets(state: StrategyState, factionId: string, content: GameContent) {
  const owned = state.provinces.filter(entry => entry.factionId === factionId).map(entry => entry.provinceId);
  return campaign(content).scenario.provinces.filter(entry =>
    !owned.includes(entry.id) && entry.neighborIds.some(neighbor => owned.includes(neighbor)))
    .map(entry => state.provinces.find(value => value.provinceId === entry.id)!);
}

export function fullTroops(entry: OfficerState, content: GameContent) {
  const { scenario, settings } = campaign(content);
  const isEnemy = entry.status === 'serving' && entry.factionId !== scenario.playerFactionId;
  return isEnemy ? Math.round(entry.troopLimit * (1 + settings.enemyTroopBonusShare)) : entry.troopLimit;
}
