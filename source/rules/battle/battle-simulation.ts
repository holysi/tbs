import type { BattleUnitSetup } from '../../contracts/battle.ts';
import type { BattleSimulation } from '../../contracts/battle-simulation.ts';
import type { GameContent, TroopType } from '../../contracts/content.ts';
import type { SimulationSteps } from '../../contracts/simulation.ts';
import { nextRandom } from '../shared/random.ts';
import { finishSimulation } from '../simulation/finish-simulation.ts';
import { battleEngine } from './battle-engine.ts';

const startingTroops = 1000;
const repetitions = 50;
const counterRepetitions = 500;
const initialSeed = 20261228;

function deploy(content: GameContent, types: TroopType[], prefix: string): BattleUnitSetup[] {
  const counts = { front: 0, back: 0 };
  return types.map((type, index) => {
    const preferred = type.attackReach === 'front' ? 'front' : 'back';
    const row = counts[preferred] < content.battleSettings.columnsPerRow ? preferred : preferred === 'front' ? 'back' : 'front';
    const unitId = prefix + index;
    return {
      unitId, characterId: unitId, name: type.name, troopTypeId: type.id,
      abilities: { attack: 5, defense: 5, intellect: 5, speed: 5 },
      troops: startingTroops, position: { row, column: counts[row]++ },
    };
  });
}

function playBattle(content: GameContent, attacker: BattleUnitSetup[], defender: BattleUnitSetup[], seed: number) {
  const setup = { attacker, defender, seed };
  let state = battleEngine.createBattle(setup, content);
  let actions = 0;
  while (!state.outcome) {
    actions++;
    const command = battleEngine.chooseCommand(state, content);
    state = battleEngine.applyCommand(state, command, content).state;
  }
  const winner = state.outcome.winner;
  const remaining = state.units.reduce((sum, unit) => sum + (unit.side === winner ? unit.troops : 0), 0);
  return { attackerWon: winner === 'attacker', actions, remainingShare: remaining / (setup[winner].length * startingTroops) };
}

export function formationReport(content: GameContent) {
  function formations(size: number, start = 0): TroopType[][] {
    if (size === 0) return [[]];
    return content.troopTypes.slice(start).flatMap((type, index) =>
      formations(size - 1, start + index).map(rest => [type, ...rest]));
  }

  const teams = formations(content.battleSettings.maximumUnitsPerSide).map(types => ({
    types, attacker: deploy(content, types, '攻'), defender: deploy(content, types, '守'),
    wins: 0, games: 0,
    singleType: types.every(type => type === types[0]) ? types[0] : undefined,
  }));

  function play(attacking: typeof teams[number], defending: typeof teams[number], seed: number) {
    return playBattle(content, attacking.attacker, defending.defender, seed).attackerWon ? attacking : defending;
  }

  function record(attacking: typeof teams[number], defending: typeof teams[number], seed: number) {
    play(attacking, defending, seed).wins++;
    attacking.games++;
    defending.games++;
  }

  function percentage(wins: number, games: number) {
    return (100 * wins / games).toFixed(2) + '%';
  }

  const lines: string[] = [];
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

  lines.push('起始種子 ' + initialSeed + '，每組對戰攻守各 ' + repetitions + ' 場，共 ' + (seed - initialSeed) * 2 + ' 場');
  lines.push('各編隊對其他編隊的平均勝率');
  for (const team of teams) {
    lines.push(team.types.map(type => type.name).join('、') + ' ' + percentage(team.wins, team.games));
  }
  lines.push('含該兵種的編隊平均勝率');
  for (const type of content.troopTypes) {
    const group = teams.filter(team => team.types.includes(type));
    const wins = group.reduce((sum, team) => sum + team.wins, 0);
    const games = group.reduce((sum, team) => sum + team.games, 0);
    lines.push(type.name + ' ' + percentage(wins, games));
  }
  lines.push('同兵種編隊對被剋制兵種的勝率，每組攻守各 ' + counterRepetitions + ' 場');
  for (const team of teams) {
    if (!team.singleType) continue;
    const opponent = teams.find(other => other.singleType?.id === team.singleType?.strongAgainst);
    if (!opponent?.singleType) continue;
    let wins = 0;
    for (let round = 0; round < counterRepetitions; round++) {
      if (play(team, opponent, initialSeed + round) === team) wins++;
      if (play(opponent, team, initialSeed + round) === team) wins++;
    }
    lines.push(team.singleType.name + ' 對 ' + opponent.singleType.name + ' ' + percentage(wins, counterRepetitions * 2));
  }
  return lines;
}

function* summarize(content: GameContent, battleCount: number, teams: (seed: number) => BattleUnitSetup[][]) {
  let wins = 0;
  let remaining = 0;
  let actions = 0;
  for (let index = 0; index < battleCount; index++) {
    const seed = initialSeed + index;
    const [attacker, defender] = teams(seed);
    const result = playBattle(content, attacker!, defender!, seed);
    if (result.attackerWon) wins++;
    remaining += result.remainingShare;
    actions += result.actions;
    yield;
  }
  return {
    attackerWinShare: wins / battleCount,
    averageRemainingShare: remaining / battleCount,
    averageActionCount: actions / battleCount,
  };
}

export function simulateBattles(content: GameContent): BattleSimulation {
  return finishSimulation(simulateBattlesInSteps(content));
}

export function* simulateBattlesInSteps(content: GameContent): SimulationSteps<BattleSimulation> {
  const battleCount = 1000;
  const matchupBattleCount = 200;
  const total = battleCount + content.troopTypes.length ** 2 * matchupBattleCount;
  let finished = 0;

  function* measure(count: number, teams: (seed: number) => BattleUnitSetup[][]) {
    const battles = summarize(content, count, teams);
    let battle = battles.next();
    while (!battle.done) {
      yield { finished: ++finished, total };
      battle = battles.next();
    }
    return battle.value;
  }

  const types = new Map(content.troopTypes.map(type => [type.id, type]));
  const summary = yield* measure(battleCount, seed => {
    const pool = [...content.characters];
    return ['攻', '守'].map(prefix => {
      const members = Array.from({ length: content.battleSettings.maximumUnitsPerSide }, () => {
        if (!pool.length) pool.push(...content.characters);
        const random = nextRandom(seed);
        seed = random.nextState;
        return pool.splice(Math.floor(random.value * pool.length), 1)[0]!;
      });
      const units = deploy(content, members.map(member => types.get(member.troopTypeId)!), prefix);
      return units.map((unit, index) => {
        const member = members[index]!;
        return { ...unit, characterId: member.id, name: member.name, abilities: member.abilities };
      });
    });
  });
  const matchups: BattleSimulation['matchups'] = [];
  for (const attacker of content.troopTypes) {
    for (const defender of content.troopTypes) {
      const teams = [deploy(content, [attacker], '攻'), deploy(content, [defender], '守')];
      const { attackerWinShare, averageRemainingShare } = yield* measure(matchupBattleCount, () => teams);
      matchups.push({ attackerTroopTypeId: attacker.id, defenderTroopTypeId: defender.id, attackerWinShare, averageRemainingShare });
    }
  }
  return { battleCount, ...summary, matchups };
}
