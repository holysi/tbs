import { readFileSync } from 'node:fs';
import type { AdventureContent, Dungeon, DungeonCommand } from '../source/contracts/adventure.ts';
import type { GameContent } from '../source/contracts/content.ts';
import type { Scenario } from '../source/contracts/strategy.ts';
import { duelEngine } from '../source/rules/duel/duel-engine.ts';
import { createDungeonEngine } from '../source/rules/dungeon/dungeon-engine.ts';

function read(name: string) {
  const file = new URL('../content/sengoku/' + name + '.json', import.meta.url);
  return JSON.parse(readFileSync(file, 'utf8'));
}

const adventure: AdventureContent = {
  settings: read('adventure-settings'), items: read('items'), personalSkills: read('personal-skills'),
  duelEnemies: read('duel-enemies'), dungeons: read('dungeons'), discoveries: read('discoveries'),
  pictures: read('pictures'),
};
const content: GameContent = {
  ...read('content'), battleSettings: read('battle-settings'), characters: read('characters'),
  troopTypes: read('troop-types'), factions: read('factions'), campaign: null, adventure,
};
const scenario: Scenario = read('scenario');
const party = scenario.startingFactions.find(entry => entry.factionId === scenario.playerFactionId);
const medicine = adventure.items.find(entry => entry.effect.kind === 'heal-in-duel');
if (!party || !medicine) throw new Error('找不到開局隊伍或傷藥。');
const healingItems = [{ itemId: medicine.id, count: 1 }];
const characters = party.characterIds.map(id => {
  const character = content.characters.find(entry => entry.id === id);
  if (!character) throw new Error('找不到開局武將：' + id);
  return character;
});
const engine = createDungeonEngine(duelEngine);
const repetitions = 500;
const initialSeed = 20261228;

function createParty(level: number) {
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
      skill: adventure.personalSkills.find(entry => entry.id === character.personalSkillId) ?? null,
    };
  });
}

function simulate(dungeon: Dungeon, level: number) {
  const fighters = createParty(level);
  const maximum = fighters.reduce((sum, fighter) => sum + fighter.maximumHealth, 0);
  let victories = 0;
  let health = 0;
  let actions = 0;
  for (let index = 0; index < repetitions; index++) {
    const setup = { dungeonId: dungeon.id, fighters, healingItems, seed: initialSeed + index };
    let state = engine.startRun(setup, content);
    while (!state.result) {
      let command: DungeonCommand;
      if (state.duel) {
        command = { kind: 'duel', command: duelEngine.chooseCommand(state.duel, content) };
        actions++;
      } else if (state.phase === 'floor-cleared') {
        command = { kind: 'go-deeper' };
      } else {
        const rooms = dungeon.floors[state.floorIndex]!.rooms;
        const battle = rooms.findIndex(room => room.kind === 'duel' || room.kind === 'boss');
        command = { kind: 'enter-room', roomIndex: Math.max(0, battle) };
      }
      state = engine.applyCommand(state, command, content).state;
    }
    if (state.result === 'cleared') victories++;
    health += state.fighters.reduce((sum, fighter) => sum + fighter.health, 0) / maximum;
  }
  const percent = (amount: number) => (100 * amount / repetitions).toFixed(1) + '%';
  console.log([dungeon.name, level, percent(victories), percent(health), (actions / repetitions).toFixed(2)].join('\t'));
}

console.log(characters.map(entry => entry.name).join('、') + '，攜帶' + medicine.name + ' 1 個，優先戰鬥');
console.log(`每組 ${repetitions} 次，起始種子 ${initialSeed}，平均值含戰敗，行動計入敵我雙方`);
console.log('迷宮\t等級\t通關率\t平均剩餘體力比例\t平均行動次數');
for (const dungeon of adventure.dungeons) {
  for (const level of [1, 2, 4, 6]) simulate(dungeon, level);
}
