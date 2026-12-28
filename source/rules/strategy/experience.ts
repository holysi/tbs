import { armyBonus, raiseFamiliarity } from './inventory.ts';
import { campaign, officer } from './forces.ts';
import type { AbilityName, GameContent } from '../../contracts/content.ts';
import type { OfficerState, StrategySettings, StrategyState, StrategyStep } from '../../contracts/strategy.ts';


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

export function levelUp(step: StrategyStep, entry: OfficerState, settings: StrategySettings) {
  if (entry.level >= settings.maximumLevel) return;
  entry.level++;
  entry.troopLimit += settings.troopLimitPerLevel;
  step.events.push({ kind: 'level-gained', officerId: entry.officerId, level: entry.level, ability: grow(entry) });
  if (entry.level === settings.maximumLevel) entry.experience = 0;
}

export function gainExperience(step: StrategyStep, entry: OfficerState, base: number, content: GameContent) {
  const settings = campaign(content).settings;
  if (entry.level >= settings.maximumLevel) return;
  const amount = base + Math.floor(base * armyBonus(step.state, entry.factionId, content, 'experience'));
  entry.experience += amount;
  step.events.push({ kind: 'experience-gained', officerId: entry.officerId, amount });
  while (entry.experience >= settings.experiencePerLevel && entry.level < settings.maximumLevel) {
    entry.experience -= settings.experiencePerLevel;
    levelUp(step, entry, settings);
  }
}

export function gainQuietly(state: StrategyState, ids: string[], amount: number, content: GameContent) {
  for (const officerId of ids) {
    const entry = officer(state, officerId);
    if (entry.status === 'serving') gainExperience({ state, events: [] }, entry, amount, content);
  }
}

export function reward(step: StrategyStep, ids: string[], won: boolean, content: GameContent) {
  const settings = campaign(content).settings;
  for (const officerId of ids) {
    const entry = officer(step.state, officerId);
    entry.hasActed = true;
    gainExperience(step, entry, settings.sortieExperience + (won ? settings.victoryExperience : 0), content);
    if (won && content.adventure) raiseFamiliarity(step, entry, content.adventure.settings.victoryFamiliarity, content);
  }
}
