import { readFile } from 'node:fs/promises';
import { loadContent } from '../source/content/load-content.ts';
import type { GameContent } from '../source/contracts/content.ts';
import type { StrategyCommand, StrategyState } from '../source/contracts/strategy.ts';
import { battleEngine } from '../source/rules/battle/battle-engine.ts';
import { createStrategyEngine } from '../source/rules/strategy/strategy-engine.ts';
import { strongest } from '../source/rules/strategy/forces.ts';

const loaded = await loadContent(path => readFile(new URL('../content/sengoku/' + path, import.meta.url), 'utf8'));
if (!loaded.content?.campaign || loaded.problems.length) throw new Error('內容包錯誤：' + JSON.stringify(loaded.problems));
const content: GameContent = loaded.content;
const engine = createStrategyEngine(battleEngine);
const player = content.campaign!.scenario.playerFactionId;

const defendersToKeep = 3;
const enoughStrengthShare = 1.3;

function chooseAction(state: StrategyState): StrategyCommand {
  const officerIds = strongest(state, player, content).map(entry => entry.officerId);
  if (state.phase === 'choosing-defenders') return { kind: 'choose-defenders', officerIds };
  for (const { itemId } of state.inventory) {
    const item = content.adventure?.items.find(entry => entry.id === itemId);
    if (!item || !['equipment','army-equipment','permit'].includes(item.category)) continue;
    for (const entry of state.officers) {
      if (item.category === 'equipment' ? entry.equipment.singleItemId : entry.equipment.specialItemId) continue;
      const command = { kind: 'equip', itemId, officerId: entry.officerId } as const;
      if (engine.checkCommand(state, command, content).isAllowed) return command;
    }
  }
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
  if (!state.actionPoints) return { kind: 'end-turn' };
  if (!available.length) return spareAction(state);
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
  return spareAction(state, spare);
}

function spareAction(state: StrategyState, spare: string | null = null): StrategyCommand {
  if (spare) {
    for (const province of state.provinces) {
      const command = { kind: 'explore', officerId: spare, provinceId: province.provinceId } as const;
      const found = state.discoveryProgress.find(entry => entry.provinceId === province.provinceId)?.foundCount ?? 0;
      const group = content.adventure?.discoveries.find(entry => entry.provinceId === province.provinceId);
      if (group?.discoveries[found] && engine.checkCommand(state, command, content).isAllowed) return command;
    }
  }
  for (const entry of state.officers) {
    const command = { kind: 'interact', officerId: entry.officerId } as const;
    if (engine.checkCommand(state, command, content).isAllowed) return command;
  }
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
