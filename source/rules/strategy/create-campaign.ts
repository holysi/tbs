import { adventureDefaults, officerDefaults } from './adventure-defaults.ts';
import type { GameContent } from '../../contracts/content.ts';
import type { OfficerState, StrategyStep } from '../../contracts/strategy.ts';
import { campaign } from './forces.ts';
import { triggerStory } from './story.ts';

export function createCampaign(content: GameContent, seed: number): StrategyStep {
  const { scenario, settings } = campaign(content);
  const { startingFactions, anonymousOfficers } = scenario;
  const officers = [...content.characters, ...anonymousOfficers].map((entry): OfficerState => {
    const named = 'startingTroopLimit' in entry;
    const factionId = named ? startingFactions.find(group => group.characterIds.includes(entry.id))?.factionId ?? ''
      : entry.factionId;
    const troopLimit = named ? entry.startingTroopLimit : entry.troopLimit;
    return {
      ...officerDefaults(content, entry.id),
      officerId: entry.id, name: entry.name, isAnonymous: !named, factionId, originalFactionId: factionId,
      status: factionId ? 'serving' : 'absent', troopTypeId: entry.troopTypeId, abilities: { ...entry.abilities },
      strategy: named ? { ...entry.strategy } : { construction: 0, negotiation: 0, exploration: 0 },
      growthAbilities: named ? [...entry.growthAbilities] : [], level: 1, experience: 0,
      troops: troopLimit, troopLimit, hasActed: false, availableFromTurn: 1,
    };
  });
  const step: StrategyStep = {
    state: {
      ...adventureDefaults(),
      scenarioId: scenario.id, turn: 1, phase: 'player-actions', actionPoints: settings.actionPointsPerTurn,
      randomState: seed >>> 0, officers, finishedEventIds: [], waitingEnemyFactionIds: [], pendingBattle: null, outcome: null,
      factions: startingFactions.map(({ factionId, gold, power }) => ({ factionId, gold, power, isDefeated: false })),
      provinces: scenario.provinces.map(({ id }) => ({
        provinceId: id, factionId: startingFactions.find(group => group.provinceIds.includes(id))!.factionId,
      })),
    },
    events: [{ kind: 'turn-started', turn: 1 }],
  };
  triggerStory(step, content);
  return step;
}
