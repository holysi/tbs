import type { BattleUnitSetup } from '../contracts/battle.ts';
import type { AbilityName } from '../contracts/content.ts';
import { formatAbilityLabel, formatSharePercentage } from './strategy-formatters.ts';

const displayedAbilities: AbilityName[] = ['attack', 'defense', 'intellect', 'speed'];

export function listUnitAbilityTexts(unit: Pick<BattleUnitSetup, 'abilities' | 'damageReduction'>): string[] {
  const texts = displayedAbilities.map((ability) => `${formatAbilityLabel(ability)} ${unit.abilities[ability]}`);
  const { damageReduction = 0 } = unit;
  if (damageReduction > 0) texts.push(`減傷 ${formatSharePercentage(damageReduction)}`);
  return texts;
}
