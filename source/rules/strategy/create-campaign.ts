import { calculateActionPoints, calculateTroopLimit } from './economy.ts';
import { adventureDefaults, officerDefaults } from './adventure-defaults.ts';
import type { GameContent } from '../../contracts/content.ts';
import type { OfficerState, StrategyStep } from '../../contracts/strategy.ts';
import { campaign, fullTroops } from './forces.ts';
import { triggerStory } from './story.ts';
import { pick } from './talents.ts';

export function createOfficers(content: GameContent, seed: number) {
  const { scenario } = campaign(content);
  const random = { randomState: seed >>> 0 };
  const { settled, roamingCharacterIds } = scenario.talentPools;
  const { startingFactions, anonymousOfficers } = scenario;
  const officers = [...content.characters, ...anonymousOfficers].map((entry): OfficerState => {
    const named = 'leadership' in entry;
    const factionId = named ? startingFactions.find(group => group.characterIds.includes(entry.id))?.factionId ?? ''
      : entry.factionId;
    const troopLimit = named ? calculateTroopLimit(entry.leadership, 1, content) : entry.troopLimit;
    const isRoaming = roamingCharacterIds.includes(entry.id);
    const locationProvinceId = isRoaming ? pick(random, scenario.provinces).id :
      settled.find(group => group.characterIds.includes(entry.id))?.provinceId ?? '';
    const officer: OfficerState = {
      isRoaming, locationProvinceId,
      ...officerDefaults(),
      officerId: entry.id, name: entry.name, isAnonymous: !named, factionId, originalFactionId: factionId,
      status: factionId ? 'serving' : locationProvinceId ? 'free' : 'absent', troopTypeId: entry.troopTypeId, abilities: { ...entry.abilities },
      strategy: named ? { ...entry.strategy } : { construction: 0, negotiation: 0, exploration: 0 },
      growthAbilities: named ? [...entry.growthAbilities] : [], level: 1, experience: 0,
      troops: troopLimit, troopLimit, hasActed: false, availableFromTurn: 1,
    };
    officer.troops = fullTroops(officer, content);
    return officer;
  });
  return { officers, randomState: random.randomState };
}

export function createCampaign(content: GameContent, seed: number): StrategyStep {
  const { scenario } = campaign(content);
  const { startingFactions } = scenario;
  const player = startingFactions.find(entry => entry.factionId === scenario.playerFactionId)!;
  const step: StrategyStep = {
    state: {
      ...adventureDefaults(),
      scenarioId: scenario.id, turn: 1, phase: 'player-actions',
      scoutedProvinces: [], actionPoints: calculateActionPoints(player.power, content).points,
      ...createOfficers(content, seed), finishedEventIds: [], waitingEnemyFactionIds: [], pendingBattle: null, outcome: null,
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
