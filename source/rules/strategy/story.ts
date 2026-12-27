import type { GameContent } from '../../contracts/content.ts';
import type { EventCondition, StrategyStep } from '../../contracts/strategy.ts';
import { campaign, faction } from './forces.ts';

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
        events.push({ kind: 'dialogue-shown', eventId, lines: structuredClone(result.lines) });
      } else if (result.kind === 'gain-gold') {
        faction(state, factionId).gold += result.amount;
        events.push({ kind: 'gold-gained', amount: result.amount });
      } else {
        const entry = state.officers.find(value => value.officerId === result.characterId);
        if (entry?.status !== 'absent') continue;
        entry.status = 'serving';
        entry.factionId = factionId;
        entry.troops = entry.troopLimit;
        entry.hasActed = false;
        entry.availableFromTurn = state.turn;
        events.push({ kind: 'officer-joined', officerId: entry.officerId, factionId });
      }
    }
  }
}
