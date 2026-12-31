import type { GameContent } from '../../contracts/content.ts';
import type { BattleOfficer, StrategyState } from '../../contracts/strategy.ts';
import { campaign, officer } from './forces.ts';
import { calculateAbilities } from './inventory.ts';
import { countGarrison, province } from './provinces.ts';
import { formatWording } from '../../content/wording.ts';

export const garrisonId = 'garrison';

export function loseGarrison(state: StrategyState, lost: number) {
  const siege = state.pendingBattle!;
  const fallenMilitia = Math.min(siege.militia, lost);
  siege.militia -= fallenMilitia;
  province(state, siege.provinceId).reserves -= lost - fallenMilitia;
}

export function describeGarrison(state: StrategyState, provinceId: string, content: GameContent): BattleOfficer {
  const { scenario, settings } = campaign(content);
  const score = settings.garrisonAbility;
  return {
    officerId: garrisonId, factionId: province(state, provinceId).factionId, troopTypeId: settings.garrisonTroopTypeId,
    name: formatWording(content, 'rule-garrison-name', { province: scenario.provinces.find(entry => entry.id === provinceId)!.name }),
    abilities: { attack: score, defense: score, intellect: score, speed: score },
    troops: countGarrison(state, provinceId, content),
  };
}

export function describeFighter(state: StrategyState, officerId: string, content: GameContent): BattleOfficer {
  if (officerId === garrisonId) return describeGarrison(state, state.pendingBattle!.provinceId, content);
  const entry = officer(state, officerId);
  const { name, troopTypeId, factionId, troops } = entry;
  return { officerId, name, troopTypeId, factionId, troops, abilities: calculateAbilities(entry, content) };
}
