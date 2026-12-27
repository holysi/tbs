import type { AbilityName } from '../../contracts/content.ts';
import type { OfficerState, StrategySettings, StrategyStep } from '../../contracts/strategy.ts';
import { officer } from './forces.ts';

function grow(entry: OfficerState): AbilityName | null {
  const { level, growthAbilities, abilities } = entry;
  if (level % 2) return null;
  for (let offset = 0; offset < growthAbilities.length; offset++) {
    const ability = growthAbilities[(level / 2 - 1 + offset) % growthAbilities.length]!;
    if (abilities[ability] < 9) {
      abilities[ability]++;
      return ability;
    }
  }
  return null;
}

export function reward({ state, events }: StrategyStep, ids: string[], won: boolean, settings: StrategySettings) {
  const amount = settings.sortieExperience + (won ? settings.victoryExperience : 0);
  for (const officerId of ids) {
    const entry = officer(state, officerId);
    entry.hasActed = true;
    if (entry.level >= settings.maximumLevel) continue;
    entry.experience += amount;
    events.push({ kind: 'experience-gained', officerId, amount });
    while (entry.experience >= settings.experiencePerLevel && entry.level < settings.maximumLevel) {
      entry.experience -= settings.experiencePerLevel;
      entry.level++;
      entry.troopLimit += settings.troopLimitPerLevel;
      events.push({ kind: 'level-gained', officerId, level: entry.level, ability: grow(entry) });
    }
    if (entry.level === settings.maximumLevel) entry.experience = 0;
  }
}
