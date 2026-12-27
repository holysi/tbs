import { readFileSync } from 'node:fs';
import type { BattleUnitSetup } from '../source/contracts/battle.ts';
import type { GameContent, TroopType } from '../source/contracts/content.ts';
import { battleEngine } from '../source/rules/battle/battle-engine.ts';

function read(name: string) {
  const file = new URL('../content/sengoku/' + name + '.json', import.meta.url);
  return JSON.parse(readFileSync(file, 'utf8'));
}

const content: GameContent = {
  ...read('content'),
  battleSettings: read('battle-settings'),
  troopTypes: read('troop-types'),
  characters: read('characters'),
  factions: read('factions'),
};
const { columnsPerRow } = content.battleSettings;
const repetitions = 50;
const counterRepetitions = 500;
const initialSeed = 20261228;

function formations(size: number, start = 0): TroopType[][] {
  if (size === 0) return [[]];
  return content.troopTypes.slice(start).flatMap((type, index) =>
    formations(size - 1, start + index).map(rest => [type, ...rest]));
}

function deploy(types: TroopType[], prefix: string): BattleUnitSetup[] {
  const counts = { front: 0, back: 0 };
  return types.map((type, index) => {
    const preferred = type.attackReach === 'front' ? 'front' : 'back';
    const row = counts[preferred] < columnsPerRow ? preferred : preferred === 'front' ? 'back' : 'front';
    const unitId = prefix + index;
    return {
      unitId, characterId: unitId, name: type.name, troopTypeId: type.id,
      abilities: { attack: 5, defense: 5, intellect: 5, speed: 5 },
      troops: 1000, position: { row, column: counts[row]++ },
    };
  });
}

const teams = formations(4).map(types => ({
  types, attacker: deploy(types, '攻'), defender: deploy(types, '守'),
  wins: 0, games: 0,
  singleType: types.every(type => type === types[0]) ? types[0] : undefined,
}));

function play(attacking: typeof teams[number], defending: typeof teams[number], seed: number) {
  const setup = { attacker: attacking.attacker, defender: defending.defender, seed };
  let state = battleEngine.createBattle(setup, content);
  while (!state.outcome) {
    const command = battleEngine.chooseCommand(state, content);
    state = battleEngine.applyCommand(state, command, content).state;
  }
  return state.outcome.winner === 'attacker' ? attacking : defending;
}

function record(attacking: typeof teams[number], defending: typeof teams[number], seed: number) {
  play(attacking, defending, seed).wins++;
  attacking.games++;
  defending.games++;
}

function percentage(wins: number, games: number) {
  return (100 * wins / games).toFixed(2) + '%';
}

const started = performance.now();
let seed = initialSeed;
for (const [index, first] of teams.entries()) {
  for (const second of teams.slice(index + 1)) {
    for (let round = 0; round < repetitions; round++) {
      record(first, second, seed);
      record(second, first, seed);
      seed++;
    }
  }
}

console.log('起始種子 ' + initialSeed + '，每組對戰攻守各 ' + repetitions + ' 場，共 ' + (seed - initialSeed) * 2 + ' 場');
console.log('各編隊對其他編隊的平均勝率');
for (const team of teams) {
  console.log(team.types.map(type => type.name).join('、'), percentage(team.wins, team.games));
}
console.log('含該兵種的編隊平均勝率');
for (const type of content.troopTypes) {
  const group = teams.filter(team => team.types.includes(type));
  const wins = group.reduce((sum, team) => sum + team.wins, 0);
  const games = group.reduce((sum, team) => sum + team.games, 0);
  console.log(type.name, percentage(wins, games));
}
console.log('同兵種編隊對被剋制兵種的勝率，每組攻守各 ' + counterRepetitions + ' 場');
for (const team of teams) {
  if (!team.singleType) continue;
  const opponent = teams.find(other => other.singleType?.id === team.singleType?.strongAgainst);
  if (!opponent?.singleType) continue;
  let wins = 0;
  for (let round = 0; round < counterRepetitions; round++) {
    if (play(team, opponent, initialSeed + round) === team) wins++;
    if (play(opponent, team, initialSeed + round) === team) wins++;
  }
  console.log(team.singleType.name + ' 對 ' + opponent.singleType.name, percentage(wins, counterRepetitions * 2));
}
console.log('模擬耗時 ' + ((performance.now() - started) / 1000).toFixed(3) + ' 秒');
