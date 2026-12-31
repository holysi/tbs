import { loadContent } from '../source/content/load-content.ts';
import type { GameContent } from '../source/contracts/content.ts';
import type { StrategyEvent, StrategyState } from '../source/contracts/strategy.ts';
import { battleEngine } from '../source/rules/battle/battle-engine.ts';
import { duelEngine } from '../source/rules/duel/duel-engine.ts';
import { createDungeonEngine } from '../source/rules/dungeon/dungeon-engine.ts';
import { createStrategyEngine } from '../source/rules/strategy/strategy-engine.ts';
import { createCampaignPlayer, playStyles, type PlayStyle } from './campaign-player.ts';
import { findContentFolder, readContentText } from './content-folder.ts';

const { folder } = findContentFolder(process.env['TBS_CONTENT']);
const loaded = await loadContent(path => readContentText(folder, path));
if (!loaded.content?.campaign || loaded.problems.length) throw new Error('內容包錯誤：' + JSON.stringify(loaded.problems));
const content: GameContent = loaded.content;
const { settings, scenario } = loaded.content.campaign;
const player = scenario.playerFactionId;
const engine = createStrategyEngine(battleEngine);
const dungeonEngine = createDungeonEngine(duelEngine);

const options = process.argv.slice(2);
const isStyle = (value: string): value is PlayStyle => Object.hasOwn(playStyles, value);
const style = options.find(isStyle) ?? 'eager';
const games = Number(options.find(option => /^\d+$/.test(option)) ?? 200);
for (const option of options) {
  const [name, value] = option.split('=');
  if (value === undefined) continue;
  if (!Object.hasOwn(settings, name!) || !Number.isFinite(Number(value))) throw new Error('無法覆寫設定：' + option);
  Object.assign(settings, { [name!]: Number(value) });
}
const initialSeed = 20261228;
const middleTurn = 20;

function play(seed: number) {
  const chooseAction = createCampaignPlayer(engine, content, style);
  let state: StrategyState = engine.createCampaign(content, seed).state;
  const counts = { sieges: 0, conquests: 0, undefended: 0, rounds: 0, attacked: 0, held: 0, lost: 0, rivalSieges: 0, rivalConquests: 0 };
  const middle: { rivals: number; gold: number }[] = [];
  let lastConqueror = '';
  while (!state.outcome) {
    const { turn } = state;
    let events: StrategyEvent[];
    if (state.phase === 'dungeon') {
      const run = dungeonEngine.runAutomatically(dungeonEngine.startRun(engine.createDungeonSetup(state, content), content), content).state;
      ({ state, events } = engine.finishDungeon(state, run, content));
    } else {
      ({ state, events } = engine.applyCommand(state, chooseAction(state), content));
    }
    for (const event of events) {
      if (event.kind === 'attack-declared') {
        if (event.attackerFactionId === player) counts.sieges++;
        else if (event.defenderFactionId === player) counts.attacked++;
        else counts.rivalSieges++;
      } else if (event.kind === 'battle-resolved' && event.attackerFactionId === player) counts.rounds++;
      else if (event.kind === 'province-held' && event.factionId === player) counts.held++;
      else if (event.kind === 'province-taken') {
        if (event.factionId === player) {
          counts.conquests++;
          if (event.isUndefended) counts.undefended++;
        } else if (event.previousFactionId === player) {
          counts.lost++;
          lastConqueror = event.factionId;
        } else counts.rivalConquests++;
      }
    }
    if (state.turn !== turn && state.turn === middleTurn) {
      const rivals = state.factions.filter(entry => entry.factionId !== player && !entry.isDefeated);
      middle.push({ rivals: rivals.length, gold: rivals.reduce((sum, entry) => sum + entry.gold, 0) / rivals.length });
    }
  }
  const { reason } = state.outcome;
  return { ...counts, middle, reason, turn: state.turn, conqueror: reason === 'no-provinces' ? lastConqueror : '',
    provinces: state.provinces.filter(entry => entry.factionId === player).length,
    officers: state.officers.filter(entry => entry.factionId === player && entry.status === 'serving').length };
}

const started = performance.now();
const results = Array.from({ length: games }, (_, index) => play(initialSeed + index));
const percentage = (count: number, total: number) => (total ? 100 * count / total : 0).toFixed(1) + '%';
const average = (values: number[]) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0).toFixed(2);
const total = (key: 'sieges' | 'conquests' | 'undefended' | 'rounds' | 'attacked' | 'held') => results.reduce((sum, entry) => sum + entry[key], 0);
const ended = (reason: string) => results.filter(entry => entry.reason === reason);
const middle = results.flatMap(entry => entry.middle);

console.log('打法：' + playStyles[style] + '，' + games + ' 局，起始種子 ' + initialSeed);
console.log('勝率：' + percentage(ended('unified').length, games) + '，統一平均在第 ' + average(ended('unified').map(entry => entry.turn)) + ' 回合');
console.log('失去所有領國：' + percentage(ended('no-provinces').length, games) + '，平均在第 ' + average(ended('no-provinces').map(entry => entry.turn)) + ' 回合');
console.log('超過回合限制：' + percentage(ended('time-limit').length, games) + '，平均握有 ' + average(ended('time-limit').map(entry => entry.provinces)) + ' 國');
for (const { id, name } of content.factions) {
  const count = results.filter(entry => entry.conqueror === id).length;
  if (count) console.log('最後被' + name + '消滅：' + percentage(count, games));
}
console.log('我方攻城成功：' + percentage(total('conquests'), total('sieges')) + '，其中無人防守 ' + percentage(total('undefended'), total('conquests')) +
  '，每次平均 ' + (total('rounds') / Math.max(1, total('sieges'))).toFixed(2) + ' 輪，每局 ' + average(results.map(entry => entry.sieges)) + ' 次');
console.log('我方守城成功：' + percentage(total('held'), total('attacked')) + '，每局被攻 ' + average(results.map(entry => entry.attacked)) + ' 次，失守 ' + average(results.map(entry => entry.lost)) + ' 次');
console.log('敵方互攻：每局 ' + average(results.map(entry => entry.rivalSieges)) + ' 次，易主 ' + average(results.map(entry => entry.rivalConquests)) + ' 次');
console.log('第 ' + middleTurn + ' 回合存活敵方：' + average(middle.map(entry => entry.rivals)) + ' 家，平均金錢 ' + average(middle.map(entry => entry.gold)));
console.log('結束時我方武將：' + average(results.map(entry => entry.officers)) + ' 人');
console.log('耗時：' + ((performance.now() - started) / 1000).toFixed(1) + ' 秒');
