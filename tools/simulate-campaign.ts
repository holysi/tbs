import { readFile } from 'node:fs/promises';
import { loadContent } from '../source/content/load-content.ts';
import type { GameContent } from '../source/contracts/content.ts';
import type { StrategyCommand, StrategyEvent, StrategyState } from '../source/contracts/strategy.ts';
import { duelEngine } from '../source/rules/duel/duel-engine.ts';
import { createDungeonEngine } from '../source/rules/dungeon/dungeon-engine.ts';
import { battleEngine } from '../source/rules/battle/battle-engine.ts';
import { createStrategyEngine } from '../source/rules/strategy/strategy-engine.ts';
import { strongest } from '../source/rules/strategy/forces.ts';

const loaded = await loadContent(path => readFile(new URL('../content/sengoku/' + path, import.meta.url), 'utf8'));
if (!loaded.content?.campaign || loaded.problems.length) throw new Error('內容包錯誤：' + JSON.stringify(loaded.problems));
const content: GameContent = loaded.content;
const engine = createStrategyEngine(battleEngine);
const dungeonEngine = createDungeonEngine(duelEngine);
const player = content.campaign!.scenario.playerFactionId;

const defendersToKeep = 3;
const acceptableIncomeShare = 0.8;
const enoughStrengthShare = 1.3;
const enoughAdvantage = 1.05;

function chooseAction(state: StrategyState): StrategyCommand {
  if (state.phase === 'choosing-defenders') {
    const gold = engine.summarizeFaction(state, player, content).gold;
    const affordable = engine.calculateAffordableTroops(gold, content, true);
    const chosen = engine.listDefenderChoices(state, player).slice(0, content.battleSettings.maximumUnitsPerSide)
      .map(({ officerId }) => state.officers.find(entry => entry.officerId === officerId)!);
    const wounded = chosen.find(entry => entry.troops < entry.troopLimit);
    if (wounded && affordable > 0) {
      return { kind: 'replenish', officerId: wounded.officerId, troops: Math.min(affordable, wounded.troopLimit - wounded.troops) };
    }
    const officerIds = chosen.filter(entry => entry.troops > 0).map(entry => entry.officerId);
    return { kind: 'choose-defenders', officerIds };
  }
  for (const { itemId } of state.inventory) {
    const item = content.adventure?.items.find(entry => entry.id === itemId);
    if (!item || !['equipment','army-equipment','permit'].includes(item.category)) continue;
    for (const entry of state.officers) {
      if (item.category === 'equipment' ? entry.equipment.singleItemId : entry.equipment.specialItemId) continue;
      const command = { kind: 'equip', itemId, officerId: entry.officerId } as const;
      if (engine.checkCommand(state, command, content).isAllowed) return command;
    }
  }
  for (const item of content.adventure?.items ?? []) {
    if (item.category !== 'equipment' || item.effect.kind !== 'equip-abilities' || item.effect.isPermanent) continue;
    const isWanted = state.officers.some(entry => engine.checkCommand({ ...state, inventory: [{ itemId: item.id, count: 1 }] },
      { kind: 'equip', itemId: item.id, officerId: entry.officerId }, content).isAllowed && !entry.equipment.singleItemId);
    const command = { kind: 'buy-item', itemId: item.id, currency: 'spirit-stone' } as const;
    if (isWanted && engine.checkCommand(state, command, content).isAllowed) return command;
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
  const isSafe = state.turn < settings.enemyFirstAttackTurn;
  const spare = isSafe || available.length > defendersToKeep ? available.at(-1)!.officerId : null;
  if (spare) {
    for (const provinceId of summary.incomeShare > acceptableIncomeShare ? summary.provinceIds : []) {
      const { settled, roaming } = engine.countTalents(state, provinceId);
      if (settled || roaming) return { kind: 'search-talent', officerId: spare, provinceId };
    }
    for (const captive of state.officers.filter(entry => entry.status === 'captive')) {
      const command: StrategyCommand = { kind: 'persuade', officerId: spare, captiveId: captive.officerId };
      if (engine.checkCommand(state, command, content).isAllowed) return command;
    }
  }
  const targets = engine.listAttackableProvinceIds(state, content);
  const observed = targets.map(provinceId => engine.inspectProvince(state, provinceId, content))
    .filter(report => report !== null);
  const weakest = observed.sort((first, second) => first.strength - second.strength)[0];
  const attackStrength = available.slice(0, content.battleSettings.maximumUnitsPerSide)
    .reduce((sum, entry) => sum + entry.strength, 0);
  if (weakest && attackStrength >= weakest.strength * enoughAdvantage) {
    const team: string[] = [];
    let strength = 0;
    for (const entry of available.slice(0, content.battleSettings.maximumUnitsPerSide)) {
      if (team.length && strength >= weakest.strength * enoughStrengthShare) break;
      team.push(entry.officerId);
      strength += entry.strength;
    }
    return { kind: 'attack', provinceId: weakest.provinceId, officerIds: team };
  }
  for (const provinceId of targets) {
    const command = { kind: 'scout', provinceId } as const;
    if (engine.checkCommand(state, command, content).isAllowed) return command;
  }
  if (isSafe || available.length >= defendersToKeep + 3) {
    const party = available.slice(isSafe ? 0 : -3).slice(0, 3).map(entry => entry.officerId);
    for (const dungeon of content.adventure?.dungeons ?? []) {
      const command = { kind: 'enter-dungeon', dungeonId: dungeon.id, officerIds: party } as const;
      const isReady = party.length === 3 && !state.clearedDungeonIds.includes(dungeon.id);
      if (isReady && engine.checkCommand(state, command, content).isAllowed) return command;
    }
    const dungeonId = engine.listDelegableDungeonIds(state, content)[0];
    if (dungeonId && party.length === 3) {
      const command = { kind: 'enter-dungeon', dungeonId, officerIds: party } as const;
      if (engine.checkCommand(state, command, content).isAllowed) return command;
    }
    const explorer = spareAction(state, spare);
    if (explorer.kind === 'explore') return explorer;
  }
  if (spare && summary.incomeShare >= acceptableIncomeShare) {
    const command = { kind: 'train', officerId: spare } as const;
    if (engine.checkCommand(state, command, content).isAllowed) return command;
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

function findConquerors(events: StrategyEvent[]) {
  return events.flatMap(event => event.kind === 'province-taken' && event.previousFactionId === player ? [event.factionId] : []);
}

function play(seed: number) {
  let state = engine.createCampaign(content, seed).state;
  let scouting = 0;
  let actionPoints = state.actionPoints;
  let delegations = 0;
  let recruited = 0;
  let defended = 0;
  let rallies = 0;
  let provincesLost = 0;
  const conquerors: string[] = [];
  while (!state.outcome) {
    const previousTurn = state.turn;
    if (state.phase === 'battle') {
      const placements = engine.suggestPlacements(state, state.pendingBattle!.playerSide, content);
      let battle = battleEngine.createBattle(engine.createBattleSetup(state, placements, content), content);
      while (!battle.outcome) {
        battle = battleEngine.applyCommand(battle, battleEngine.chooseCommand(battle, content), content).state;
      }
      const step = engine.finishBattle(state, battle, content);
      const taken = findConquerors(step.events);
      provincesLost += taken.length;
      conquerors.push(...taken);
      state = step.state;
    } else if (state.phase === 'dungeon') {
      const setup = engine.createDungeonSetup(state, content);
      if (engine.listDelegableDungeonIds(state, content).includes(setup.dungeonId)) delegations++;
      const run = dungeonEngine.runAutomatically(dungeonEngine.startRun(setup, content), content).state;
      state = engine.finishDungeon(state, run, content).state;
    } else {
      const step = engine.applyCommand(state, chooseAction(state), content);
      if (step.events.some(event => event.kind === 'province-scouted')) scouting++;
      if (step.events.some(event => event.kind === 'talent-recruited')) recruited++;
      if (state.phase === 'choosing-defenders' && step.state.phase !== 'choosing-defenders') defended++;
      if (step.events.some(event => event.kind === 'troops-replenished' && event.factionId === player && event.isEmergency)) rallies++;
      const taken = findConquerors(step.events);
      provincesLost += taken.length;
      conquerors.push(...taken);
      state = step.state;
    }
    if (state.turn !== previousTurn) actionPoints = state.actionPoints;
  }
  const serving = state.officers.filter(entry => entry.factionId === player && entry.status === 'serving');
  const rivals = state.officers.filter(entry => entry.factionId !== player && entry.status === 'serving');
  const rivalLevels = rivals.reduce((sum, entry) => sum + entry.level, 0);
  const levels = serving.reduce((sum, entry) => sum + entry.level, 0);
  const provinces = state.provinces.filter(entry => entry.factionId === player).length;
  return { provinces, conquerors, scouting, actionPoints, delegations, levels, officers: serving.length, rivalLevels, rivals: rivals.length, recruited, defended, rallies, provincesLost, turn: state.turn, reason: state.outcome.reason, cleared: state.clearedDungeonIds.length,
    pictures: state.unlockedPictureIds.length };
}

const started = performance.now();
const games = 200;
const initialSeed = 20261228;
const counts = { unified: 0, 'no-provinces': 0, 'time-limit': 0 };
let totalScouting = 0;
let totalActionPoints = 0;
let totalLevels = 0;
let totalOfficers = 0;
let totalRivalLevels = 0;
let totalRivals = 0;
let totalDelegations = 0;
let recruits = 0;
let defences = 0;
let rallies = 0;
let losses = 0;
let provinces = 0;
let provincesAtTimeLimit = 0;
let unifiedTurns = 0;
const fatalAttackers = new Map<string, number>();
let earlyDefeats = 0;
let turns = 0;
let cleared = 0;
let pictures = 0;
for (let index = 0; index < games; index++) {
  const result = play(initialSeed + index);
  counts[result.reason]++;
  totalScouting += result.scouting;
  totalActionPoints += result.actionPoints;
  totalLevels += result.levels;
  totalOfficers += result.officers;
  totalRivalLevels += result.rivalLevels;
  totalRivals += result.rivals;
  totalDelegations += result.delegations;
  recruits += result.recruited;
  defences += result.defended;
  rallies += result.rallies;
  losses += result.provincesLost;
  provinces += result.provinces;
  if (result.reason === 'time-limit') provincesAtTimeLimit += result.provinces;
  if (result.reason === 'unified') unifiedTurns += result.turn;
  const fatal = result.reason === 'no-provinces' ? result.conquerors.at(-1) : undefined;
  if (fatal) fatalAttackers.set(fatal, (fatalAttackers.get(fatal) ?? 0) + 1);
  if (result.turn < 10 && result.reason !== 'unified') earlyDefeats++;
  turns += result.turn;
  cleared += result.cleared;
  pictures += result.pictures;
}

function percentage(count: number) {
  return (100 * count / games).toFixed(1) + '%（' + count + ' 局）';
}

console.log('模擬局數：' + games + '，起始種子：' + initialSeed);
console.log('勝率：' + percentage(counts.unified));
console.log('平均結束回合：' + (turns / games).toFixed(2));
console.log('失去所有領國：' + percentage(counts['no-provinces']));
console.log('超過回合限制：' + percentage(counts['time-limit']));
console.log('獲勝時平均回合：' + (counts.unified ? unifiedTurns / counts.unified : 0).toFixed(2));
console.log('結束時平均領國：' + (provinces / games).toFixed(2) + ' 國');
console.log('超過回合限制時平均領國：' + (counts['time-limit'] ? provincesAtTimeLimit / counts['time-limit'] : 0).toFixed(2) + ' 國');
for (const [id, count] of [...fatalAttackers].sort((first, second) => second[1] - first[1])) {
  console.log('最後被' + (content.factions.find(entry => entry.id === id)?.name ?? id) + '消滅：' + percentage(count));
}
console.log('平均通關迷宮：' + (cleared / games).toFixed(2) + ' 座');
console.log('結束時我方在役武將平均等級：' + (totalLevels / totalOfficers).toFixed(2));
console.log('結束時敵方在役武將平均等級：' + (totalRivals ? totalRivalLevels / totalRivals : 0).toFixed(2));
console.log('平均委任次數：' + (totalDelegations / games).toFixed(2) + ' 次');
console.log('平均解鎖圖片：' + (pictures / games).toFixed(2) + ' 張');
console.log('平均尋才登用人數：' + (recruits / games).toFixed(2) + ' 人');
console.log('平均防守次數：' + (defences / games).toFixed(2) + ' 次');
console.log('平均緊急補兵次數：' + (rallies / games).toFixed(2) + ' 次');
console.log('平均失去領國：' + (losses / games).toFixed(2) + ' 次');
console.log('第 10 回合前失敗：' + percentage(earlyDefeats));
console.log('平均偵查次數：' + (totalScouting / games).toFixed(2) + ' 次');
console.log('結束時平均行動點（末回合配額）：' + (totalActionPoints / games).toFixed(2) + ' 點');
console.log('耗時：' + ((performance.now() - started) / 1000).toFixed(3) + ' 秒');
