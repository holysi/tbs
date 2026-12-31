import { listPersonalSkills } from './personal-skills.ts';
import type { DungeonRunSetup, DungeonRunState } from '../../contracts/adventure.ts';
import type { GameContent } from '../../contracts/content.ts';
import type { OfficerState, StrategyState, StrategyStep } from '../../contracts/strategy.ts';
import { nextRandom } from '../shared/random.ts';
import { calculateDefeatExperience } from '../dungeon/enemies.ts';
import { matchesRoster } from './deployment.ts';
import { gainExperience, levelUp } from './experience.ts';
import { campaign, faction, officer, troopType } from './forces.ts';
import { calculateAbilities, changeCount, gainItems, itemEffect, raiseFamiliarity } from './inventory.ts';
import { triggerStory } from './story.ts';
import { formatWording } from '../../content/wording.ts';

export function calculateExplorationChance(entry: OfficerState, content: GameContent) {
  if (!content.adventure) return 0;
  const { explorationBaseChance, explorationChancePerAbility } = content.adventure.settings;
  return Math.min(1, explorationBaseChance + entry.strategy.exploration * explorationChancePerAbility);
}

export function explore(step: StrategyStep, entry: OfficerState, provinceId: string, content: GameContent) {
  const { state, events } = step;
  const { settings, discoveries } = content.adventure!;
  const player = faction(state, entry.factionId);
  const random = nextRandom(state.randomState);
  state.randomState = random.nextState;
  if (random.value >= calculateExplorationChance(entry, content)) {
    player.gold += settings.explorationFailureGold;
    events.push({ kind: 'exploration-failed', provinceId, officerId: entry.officerId, gold: settings.explorationFailureGold });
    return;
  }
  const progress = state.discoveryProgress.find(record => record.provinceId === provinceId);
  const found = discoveries.find(group => group.provinceId === provinceId)?.discoveries[progress?.foundCount ?? 0];
  if (found) {
    if (progress) progress.foundCount++;
    else state.discoveryProgress.push({ provinceId, foundCount: 1 });
  }
  if (found?.kind === 'dungeon') {
    if (!state.knownDungeonIds.includes(found.dungeonId)) state.knownDungeonIds.push(found.dungeonId);
    events.push({ kind: 'dungeon-discovered', provinceId, dungeonId: found.dungeonId });
  } else if (found?.kind === 'item') {
    gainItems(step, [{ itemId: found.itemId, count: found.count }], content);
  } else {
    const amount = found?.amount ?? settings.explorationExhaustedGold;
    player.gold += amount;
    events.push({ kind: 'gold-gained', amount });
  }
}

export function createDungeonSetup(state: StrategyState, content: GameContent): DungeonRunSetup {
  if (!content.adventure || state.phase !== 'dungeon' || !state.pendingDungeon) throw new Error(formatWording(content, 'rule-dungeon-not-ready'));
  const { dungeonId, officerIds } = state.pendingDungeon;
  const { settings } = content.adventure;
  const fighters = officerIds.map(fighterId => {
    const entry = officer(state, fighterId);
    const abilities = calculateAbilities(entry, content);
    const maximumHealth = settings.duelBaseHealth + entry.level * settings.duelHealthPerLevel;
    return {
      fighterId, name: entry.name, maximumHealth, health: maximumHealth,
      portrait: content.characters.find(character => character.id === fighterId)?.portrait ?? '',
      attack: settings.duelBaseAttack + entry.level * settings.duelAttackPerLevel +
        abilities[troopType(entry, content).attackAbility] * settings.duelAttackPerAbility,
      defense: settings.duelBaseDefense + entry.level + abilities.defense,
      wait: settings.duelBaseWait - abilities.speed * settings.duelWaitPerSpeed,
      skills: structuredClone(listPersonalSkills(entry, content).filter(value => value.isUnlocked).map(value => value.skill)),
    };
  });
  const healingItems = state.inventory.filter(stack => itemEffect(content, stack.itemId)?.kind === 'heal-in-duel');
  return { dungeonId, fighters, seed: nextRandom(state.randomState).nextState, healingItems: structuredClone(healingItems) };
}

export function finishDungeon(previous: StrategyState, run: DungeonRunState, content: GameContent): StrategyStep {
  const state = structuredClone(previous);
  const step: StrategyStep = { state, events: [] };
  const pending = state.pendingDungeon;
  const { result, dungeonId } = run;
  if (!content.adventure || state.phase !== 'dungeon' || !pending || run.phase !== 'finished' ||
      !result || !['defeated','left','cleared'].includes(result)) throw new Error(formatWording(content, 'rule-no-finished-dungeon'));
  if (pending.dungeonId !== dungeonId || !matchesRoster(pending.officerIds, run.fighters.map(entry => entry.fighterId))) {
    throw new Error(formatWording(content, 'rule-dungeon-mismatch'));
  }
  for (const { itemId, count } of run.usedItems) {
    if (itemEffect(content, itemId)?.kind !== 'heal-in-duel' || !Number.isSafeInteger(count) || count <= 0) {
      throw new Error(formatWording(content, 'rule-dungeon-items-mismatch'));
    }
    changeCount(state, itemId, -count);
  }
  if (result !== 'defeated') gainItems(step, run.loot, content);
  const isFirstClear = result === 'cleared' && !state.clearedDungeonIds.includes(dungeonId);
  if (isFirstClear) {
    state.clearedDungeonIds.push(dungeonId);
    for (const id of pending.officerIds) levelUp(step, officer(state, id), campaign(content).settings);
  }
  const experience = calculateDefeatExperience(run.defeatedEnemyIds, content);
  for (const id of pending.officerIds) {
    const entry = officer(state, id);
    if (experience) gainExperience(step, entry, experience, content);
    if (result === 'cleared') raiseFamiliarity(step, entry, content.adventure.settings.dungeonFamiliarity, content);
  }
  state.randomState = nextRandom(state.randomState).nextState;
  state.pendingDungeon = null;
  state.phase = 'player-actions';
  step.events.push({ kind: 'dungeon-finished', dungeonId, result, isFirstClear });
  triggerStory(step, content);
  return step;
}
