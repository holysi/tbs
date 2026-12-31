import type { AdventureContent, Dungeon } from '../../contracts/adventure.ts';
import type { Character, GameContent } from '../../contracts/content.ts';
import type { DungeonRunResult, DungeonSimulation, SimulationSteps } from '../../contracts/simulation.ts';
import { duelEngine } from '../duel/duel-engine.ts';
import { createDungeonEngine } from '../dungeon/dungeon-engine.ts';

const maximumPartySize = 3;
const runsPerGroup = 500;
const initialSeed = 20261228;
const levels = [1, 2, 4, 6];
const familiarities = [0, 30, 60];

function createParty(content: GameContent, adventure: AdventureContent, characters: Character[], level: number, familiarity: number) {
  const { settings } = adventure;
  return characters.map(character => {
    const type = content.troopTypes.find(entry => entry.id === character.troopTypeId);
    if (!type) throw new Error('找不到武將兵種：' + character.name);
    const health = settings.duelBaseHealth + level * settings.duelHealthPerLevel;
    const attack = settings.duelBaseAttack + level * settings.duelAttackPerLevel +
      character.abilities[type.attackAbility] * settings.duelAttackPerAbility;
    return {
      fighterId: character.id, name: character.name, portrait: character.portrait,
      health, maximumHealth: health, attack, defense: settings.duelBaseDefense + level + character.abilities.defense,
      wait: settings.duelBaseWait - character.abilities.speed * settings.duelWaitPerSpeed,
      skills: character.personalSkills.filter(entry => entry.familiarity <= familiarity)
        .flatMap(entry => adventure.personalSkills.filter(skill => skill.id === entry.personalSkillId)),
    };
  });
}

export function* simulateDungeons(content: GameContent): SimulationSteps<DungeonSimulation> {
  const { adventure, campaign } = content;
  if (!adventure || !campaign) throw new Error('內容包沒有迷宮或戰役，無法模擬');
  const { startingFactions, playerFactionId } = campaign.scenario;
  const partyIds = startingFactions.find(entry => entry.factionId === playerFactionId)?.characterIds.slice(0, maximumPartySize) ?? [];
  const characters = partyIds.map(id => {
    const character = content.characters.find(entry => entry.id === id);
    if (!character) throw new Error('找不到開局武將：' + id);
    return character;
  });
  if (!characters.length) throw new Error('找不到開局隊伍');
  const healing = adventure.items.find(entry => entry.effect.kind === 'heal-in-duel');
  const healingItems = healing ? [{ itemId: healing.id, count: 1 }] : [];
  const groups = adventure.dungeons.flatMap(dungeon => levels.flatMap(level =>
    familiarities.map(familiarity => ({ dungeon, level, familiarity }))));

  function simulateGroup(dungeon: Dungeon, level: number, familiarity: number): DungeonRunResult {
    const fighters = createParty(content, adventure!, characters, level, familiarity);
    const maximum = fighters.reduce((sum, fighter) => sum + fighter.maximumHealth, 0);
    let victories = 0;
    let health = 0;
    let actions = 0;
    const engine = createDungeonEngine({
      ...duelEngine,
      chooseCommand(state, content) {
        actions++;
        return duelEngine.chooseCommand(state, content);
      },
    });
    for (let index = 0; index < runsPerGroup; index++) {
      const setup = { dungeonId: dungeon.id, fighters, healingItems, seed: initialSeed + index };
      const { state } = engine.runAutomatically(engine.startRun(setup, content), content);
      if (state.result === 'cleared') victories++;
      health += state.fighters.reduce((sum, fighter) => sum + fighter.health, 0) / maximum;
    }
    return {
      dungeonId: dungeon.id, level, familiarity, clearedShare: victories / runsPerGroup,
      averageHealthShare: health / runsPerGroup, averageActionCount: actions / runsPerGroup,
    };
  }

  const results: DungeonRunResult[] = [];
  for (const { dungeon, level, familiarity } of groups) {
    results.push(simulateGroup(dungeon, level, familiarity));
    yield { finished: results.length, total: groups.length };
  }
  return { partyIds, healingItemId: healing?.id ?? null, runsPerGroup, initialSeed, results };
}
