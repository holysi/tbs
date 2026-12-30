import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AdventureContent, Dungeon } from '../source/contracts/adventure.ts';
import type { GameContent } from '../source/contracts/content.ts';
import type { Scenario } from '../source/contracts/strategy.ts';
import { duelEngine } from '../source/rules/duel/duel-engine.ts';
import { createDungeonEngine } from '../source/rules/dungeon/dungeon-engine.ts';
import { findContentFolder } from './content-folder.ts';

const { folder } = findContentFolder(process.env['TBS_CONTENT']);

function read(name: string) {
  return JSON.parse(readFileSync(join(folder, name + '.json'), 'utf8'));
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
const repetitions = 500;
const initialSeed = 20261228;

function createParty(level: number, familiarity: number) {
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

function simulate(dungeon: Dungeon, level: number, familiarity: number) {
  const fighters = createParty(level, familiarity);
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
  for (let index = 0; index < repetitions; index++) {
    const setup = { dungeonId: dungeon.id, fighters, healingItems, seed: initialSeed + index };
    const { state } = engine.runAutomatically(engine.startRun(setup, content), content);
    if (state.result === 'cleared') victories++;
    health += state.fighters.reduce((sum, fighter) => sum + fighter.health, 0) / maximum;
  }
  const percent = (amount: number) => (100 * amount / repetitions).toFixed(1) + '%';
  console.log([dungeon.name, level, familiarity, percent(victories), percent(health), (actions / repetitions).toFixed(2)].join('\t'));
}

console.log(characters.map(entry => entry.name).join('、') + '，攜帶' + medicine.name + ' 1 個，自動攻略');
console.log(`每組 ${repetitions} 次，起始種子 ${initialSeed}，平均值含戰敗，行動計入敵我雙方`);
console.log('迷宮\t等級\t熟悉度\t通關率\t平均剩餘體力比例\t平均行動次數');
for (const dungeon of adventure.dungeons) {
  for (const level of [1, 2, 4, 6]) {
    for (const familiarity of [0, 30, 60]) simulate(dungeon, level, familiarity);
  }
}
