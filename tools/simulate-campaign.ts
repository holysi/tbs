import { readFileSync } from 'node:fs';
import type { GameContent } from '../source/contracts/content.ts';
import type { StrategyCommand, StrategyState } from '../source/contracts/strategy.ts';
import { battleEngine } from '../source/rules/battle/battle-engine.ts';
import { createStrategyEngine } from '../source/rules/strategy/strategy-engine.ts';
import { strongest } from '../source/rules/strategy/forces.ts';

function read(name: string) {
  return JSON.parse(readFileSync(new URL('../content/sengoku/' + name + '.json', import.meta.url), 'utf8'));
}

const content: GameContent = {
  ...read('content'), battleSettings: read('battle-settings'), troopTypes: read('troop-types'),
  characters: read('characters'), factions: read('factions'),
  campaign: { settings: read('strategy-settings'), scenario: read('scenario'), events: read('story-events') },
};
const engine = createStrategyEngine(battleEngine);
const player = content.campaign!.scenario.playerFactionId;

const defendersToKeep = 3;
const enoughStrengthShare = 1.3;

function chooseAction(state: StrategyState): StrategyCommand {
  const officerIds = strongest(state, player, content).map(entry => entry.officerId);
  if (state.phase === 'choosing-defenders') return { kind: 'choose-defenders', officerIds };
  const summary = engine.summarizeFaction(state, player, content);
  const settings = content.campaign!.settings;
  for (const entry of state.officers) {
    if (entry.factionId !== player || entry.status !== 'serving') continue;
    const affordable = settings.replenishGoldPerPurchase === 0 ? entry.troopLimit :
      Math.floor(summary.gold / settings.replenishGoldPerPurchase) * settings.replenishTroopsPerPurchase;
    const troops = Math.min(entry.troopLimit - entry.troops, affordable);
    if (troops > 0) return { kind: 'replenish', officerId: entry.officerId, troops };
  }
  const available = strongest(state, player, content, state.officers.length);
  if (!available.length || !state.actionPoints) return { kind: 'end-turn' };
  const isSafe = state.turn + 1 < settings.enemyFirstAttackTurn;
  const spare = isSafe || available.length > defendersToKeep ? available.at(-1)!.officerId : null;
  if (spare) {
    for (const captive of state.officers.filter(entry => entry.status === 'captive')) {
      const command: StrategyCommand = { kind: 'persuade', officerId: spare, captiveId: captive.officerId };
      if (engine.checkCommand(state, command, content).isAllowed) return command;
    }
  }
  const weakest = engine.listAttackableProvinceIds(state, content).map(provinceId => {
    const { factionId } = state.provinces.find(entry => entry.provinceId === provinceId)!;
    return { provinceId, strength: engine.summarizeFaction(state, factionId, content).strength };
  }).sort((first, second) => first.strength - second.strength)[0];
  if (weakest && summary.strength >= weakest.strength) {
    const team: string[] = [];
    let strength = 0;
    for (const entry of available.slice(0, content.battleSettings.maximumUnitsPerSide)) {
      if (team.length && strength >= weakest.strength * enoughStrengthShare) break;
      team.push(entry.officerId);
      strength += entry.strength;
    }
    return { kind: 'attack', provinceId: weakest.provinceId, officerIds: team };
  }
  if (spare && summary.gold >= settings.constructionGold) return { kind: 'construct', officerId: spare };
  return { kind: 'end-turn' };
}

function play(seed: number) {
  let state = engine.createCampaign(content, seed).state;
  while (!state.outcome) {
    if (state.phase === 'battle') {
      const placements = engine.suggestPlacements(state, state.pendingBattle!.playerSide, content);
      let battle = battleEngine.createBattle(engine.createBattleSetup(state, placements, content), content);
      while (!battle.outcome) {
        battle = battleEngine.applyCommand(battle, battleEngine.chooseCommand(battle, content), content).state;
      }
      state = engine.finishBattle(state, battle, content).state;
    } else {
      state = engine.applyCommand(state, chooseAction(state), content).state;
    }
  }
  return { turn: state.turn, reason: state.outcome.reason };
}

const started = performance.now();
const games = 200;
const initialSeed = 20261228;
const counts = { unified: 0, 'no-provinces': 0, 'time-limit': 0 };
let turns = 0;
for (let index = 0; index < games; index++) {
  const result = play(initialSeed + index);
  counts[result.reason]++;
  turns += result.turn;
}

function percentage(count: number) {
  return (100 * count / games).toFixed(1) + '%（' + count + ' 局）';
}

console.log('模擬局數：' + games + '，起始種子：' + initialSeed);
console.log('勝率：' + percentage(counts.unified));
console.log('平均結束回合：' + (turns / games).toFixed(2));
console.log('失去所有領國：' + percentage(counts['no-provinces']));
console.log('超過回合限制：' + percentage(counts['time-limit']));
console.log('耗時：' + ((performance.now() - started) / 1000).toFixed(3) + ' 秒');
