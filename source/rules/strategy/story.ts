import { listPersonalSkills } from './personal-skills.ts';
import { gainItems, raiseAbility } from './inventory.ts';
import type { GameContent } from '../../contracts/content.ts';
import type { EventCondition, StrategyStep } from '../../contracts/strategy.ts';
import { campaign, faction } from './forces.ts';
import { settle } from './stationing.ts';

export function triggerStory({ state, events }: StrategyStep, content: GameContent) {
  if (state.outcome) return;
  const story = campaign(content);
  const factionId = story.scenario.playerFactionId;
  const owned = state.provinces.filter(entry => entry.factionId === factionId);
  function matches(condition: EventCondition) {
    switch (condition.kind) {
      case 'turn-at-least': return state.turn >= condition.turn;
      case 'province-count-at-least': return owned.length >= condition.count;
      case 'province-owned': return owned.some(entry => entry.provinceId === condition.provinceId);
      case 'event-finished': return state.finishedEventIds.includes(condition.eventId);
      case 'choice-made': return state.storyChoices.some(choice =>
        choice.eventId === condition.eventId && choice.choiceId === condition.choiceId);
      case 'familiarity-at-least': return state.officers.some(entry =>
        entry.officerId === condition.characterId && entry.familiarity >= condition.familiarity);
      case 'character-in-service': return state.officers.some(entry => entry.officerId === condition.characterId &&
        entry.status === 'serving' && entry.factionId === factionId);
    }
  }
  for (const event of story.events) {
    const eventId = event.id;
    if (state.finishedEventIds.includes(eventId) || !event.conditions.every(matches)) continue;
    state.finishedEventIds.push(eventId);
    events.push({ kind: 'story-started', eventId, name: event.name });
    for (const result of event.results) {
      if (result.kind === 'show-dialogue') {
        events.push({ kind: 'dialogue-shown', eventId, background: result.background, lines: structuredClone(result.lines) });
      } else if (result.kind === 'gain-gold') {
        faction(state, factionId).gold += result.amount;
        events.push({ kind: 'gold-gained', amount: result.amount });
      } else if (result.kind === 'offer-choice') {
        events.push({ kind: 'choice-offered', eventId, prompt: result.prompt, choices: structuredClone(result.choices) });
      } else if (result.kind === 'gain-item') {
        if (content.adventure) gainItems({ state, events }, [{ itemId: result.itemId, count: result.count }], content);
      } else if (result.kind === 'unlock-picture') {
        if (!content.adventure || state.unlockedPictureIds.includes(result.pictureId)) continue;
        state.unlockedPictureIds.push(result.pictureId);
        events.push({ kind: 'picture-unlocked', pictureId: result.pictureId });
      } else {
        const entry = state.officers.find(value => value.officerId === result.characterId);
        if (!entry) continue;
        const officerId = entry.officerId;
        if (result.kind === 'raise-ability') {
          raiseAbility({ state, events }, entry, result.ability, result.amount);
          continue;
        }
        if (result.kind === 'raise-troop-limit') {
          entry.troopLimit += result.amount;
          events.push({ kind: 'troop-limit-raised', officerId, amount: result.amount });
          continue;
        }
        if (result.kind === 'learn-skill') {
          if (!content.adventure) continue;
          if (listPersonalSkills(entry, content).some(value =>
            value.isUnlocked && value.skill.id === result.personalSkillId)) continue;
          entry.learnedSkillIds.push(result.personalSkillId);
          events.push({ kind: 'skill-learned', officerId, personalSkillId: result.personalSkillId });
          continue;
        }
        if (entry.status !== 'absent' && entry.status !== 'free') continue;
        entry.isRoaming = false;
        entry.status = 'serving';
        entry.factionId = factionId;
        settle(state, entry, [], content);
        entry.troops = entry.troopLimit;
        entry.hasActed = false;
        entry.availableFromTurn = state.turn;
        events.push({ kind: 'officer-joined', officerId: entry.officerId, factionId });
      }
    }
  }
}
