import { listPersonalSkills } from './personal-skills.ts';
import type { GameContent } from '../../contracts/content.ts';
import type { ItemStack } from '../../contracts/adventure.ts';
import type { OfficerState, StrategyState, StrategyStep } from '../../contracts/strategy.ts';

export function itemEffect(content: GameContent, itemId: string | null) {
  return content.adventure?.items.find(item => item.id === itemId)?.effect;
}

export function calculateAbilities(entry: OfficerState, content: GameContent) {
  const scores = { ...entry.abilities };
  const effect = itemEffect(content, entry.equipment.singleItemId);
  if (effect?.kind === 'equip-abilities') {
    for (const ability of Object.keys(scores) as (keyof typeof scores)[]) {
      scores[ability] = Math.min(9, scores[ability] + (effect.abilities[ability] ?? 0));
    }
  }
  return scores;
}

export function armyBonus(state: StrategyState, factionId: string, content: GameContent, bonus: 'income' | 'experience') {
  let share = 0;
  for (const entry of state.officers) {
    if (entry.status !== 'serving' || entry.factionId !== factionId) continue;
    const effect = itemEffect(content, entry.equipment.specialItemId);
    if (effect?.kind === 'army-bonus' && effect.bonus === bonus) share = Math.max(share, effect.share);
  }
  return share;
}

export function changeCount(state: StrategyState, itemId: string, amount: number) {
  const stack = state.inventory.find(entry => entry.itemId === itemId);
  const count = (stack?.count ?? 0) + amount;
  if (!Number.isSafeInteger(count) || count < 0) throw new Error('道具數量不足或超過上限。');
  if (!count) state.inventory = state.inventory.filter(entry => entry.itemId !== itemId);
  else if (stack) stack.count = count;
  else state.inventory.push({ itemId, count });
}

export function gainItems(step: StrategyStep, items: ItemStack[], content: GameContent) {
  for (const { itemId, count } of items) {
    if (!itemEffect(content, itemId) || !Number.isSafeInteger(count) || count <= 0) throw new Error('取得的道具或數量不合法。');
    changeCount(step.state, itemId, count);
  }
  if (items.length) step.events.push({ kind: 'items-gained', items: structuredClone(items) });
}

export function raiseFamiliarity(step: StrategyStep, entry: OfficerState, increase: number, content: GameContent) {
  const amount = Math.min(increase, content.adventure!.settings.maximumFamiliarity - entry.familiarity);
  if (amount <= 0) return;
  entry.familiarity += amount;
  step.events.push({ kind: 'familiarity-raised', officerId: entry.officerId, amount });
  for (const { skill, requiredFamiliarity, isUnlocked } of listPersonalSkills(entry, content)) {
    if (isUnlocked && requiredFamiliarity > entry.familiarity - amount) {
      step.events.push({ kind: 'skill-unlocked', officerId: entry.officerId, personalSkillId: skill.id });
    }
  }
}

export function raiseAbility(step: StrategyStep, entry: OfficerState, ability: keyof OfficerState['abilities'], increase: number) {
  const amount = Math.min(increase, 9 - entry.abilities[ability]);
  entry.abilities[ability] += amount;
  if (amount) step.events.push({ kind: 'ability-raised', officerId: entry.officerId, ability, amount });
}
