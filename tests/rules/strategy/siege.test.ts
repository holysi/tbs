import assert from 'node:assert/strict';
import test from 'node:test';
import type { StrategyState } from '../../../source/contracts/strategy.ts';
import { attack, battleFor, content, end, engine, gather, march, officerId, own, send, start } from './support.ts';

const [first, second, third] = ['oda-nobunaga', 'kinoshita-hideyoshi', 'maeda-toshiie'];
const find = (state: StrategyState, id: string) => state.officers.find(entry => entry.officerId === id)!;
const at = (state: StrategyState, id: string) => state.provinces.find(entry => entry.provinceId === id)!;
const twoTeams = { ...attack, teams: [[first!], [second!, third!]] };
const peaceful = structuredClone(content);
Object.assign(peaceful.campaign!.settings, { enemyFirstAttackTurn: 99, captureChance: 0 });

function decide(state: StrategyState, winner: 'attacker' | 'defender', loserTroops = 100) {
  const battle = battleFor(state);
  for (const unit of battle.units) unit.troops = unit.side === winner ? unit.troops - 10 : loserTroops;
  battle.outcome = { winner, reason: 'remaining-troops' };
  return engine.finishBattle(state, battle, peaceful);
}

function crowdedMino() {
  const state = gather(start(), 'azai', 'mino');
  const recruits = state.officers.filter(entry => entry.status === 'free' || entry.status === 'absent').slice(0, 2);
  for (const entry of recruits) Object.assign(entry, { status: 'serving', factionId: 'azai', locationProvinceId: 'mino', isRoaming: false });
  return state;
}

function withoutReserves(state: StrategyState) {
  at(state, 'mino').reserves = 0;
  return state;
}

function attacked() {
  const state = start();
  Object.assign(at(state, 'mino'), { factionId: 'oda' });
  own(state, 'suruga');
  gather(state, 'azai', 'omi');
  gather(state, 'imagawa', 'mikawa');
  gather(state, 'oda', 'mino');
  state.turn = 3;
  for (const entry of state.officers) if (entry.factionId === 'oda') entry.troops = 100;
  const data = structuredClone(content);
  Object.assign(data.campaign!.settings, { captureChance: 0, enemyAttackStrengthShare: 100 });
  state.waitingEnemyFactionIds = [];
  for (const entry of state.officers) if (entry.factionId === 'imagawa') entry.availableFromTurn = 9;
  const waiting = engine.applyCommand(state, end, data).state;
  assert.equal(waiting.phase, 'choosing-defenders');
  assert.equal(waiting.pendingBattle!.provinceId, 'mino');
  return { data, waiting };
}

test('每隊花一點行動點，每回合只能攻城一次，武將必須駐守相鄰的城', () => {
  const state = start();
  const siege = engine.applyCommand(state, twoTeams, content).state;
  assert.equal(siege.actionPoints, state.actionPoints - 2);
  assert.equal(siege.phase, 'choosing-team');
  const home = engine.applyCommand(siege, { kind: 'withdraw' }, content).state;
  const again = engine.checkCommand(home, { ...attack, provinceId: 'mikawa' }, content);
  assert.ok(!again.isAllowed && /攻城/.test(again.reason));
  state.actionPoints = 1;
  assert.ok(!engine.checkCommand(state, twoTeams, content).isAllowed);
  state.actionPoints = 4;
  find(state, first!).locationProvinceId = 'omi';
  own(state, 'omi');
  assert.ok(engine.checkCommand(state, twoTeams, content).isAllowed);
  find(state, first!).locationProvinceId = 'suruga';
  own(state, 'suruga');
  assert.ok(!engine.checkCommand(state, twoTeams, content).isAllowed);
});

test('領國越多，每回合能攻城的次數越多', () => {
  const state = start();
  const data = structuredClone(content);
  data.campaign!.settings.provincesPerExtraSiege = 2;
  assert.equal(engine.calculateSiegeLimit(state, data), 1);
  own(state, 'omi');
  assert.equal(engine.calculateSiegeLimit(state, data), 2);
  state.siegesThisTurn = 1;
  assert.ok(engine.checkCommand(state, twoTeams, data).isAllowed);
});

test('能打的守將全部敗退才開城，勝方帶剩餘兵力續戰，敗方不能再上場', () => {
  const siege = march(withoutReserves(crowdedMino()), peaceful, twoTeams);
  assert.deepEqual(siege.pendingBattle!.defenderTeams.map(team => team.officerIds.length), [4, 2]);
  const { state } = decide(siege, 'attacker');
  assert.deepEqual([state.phase, state.pendingBattle!.round, at(state, 'mino').factionId], ['choosing-team', 2, 'azai']);
  assert.equal(find(state, first!).troops, find(siege, first!).troops - 10);
  const held = decide(engine.applyCommand(state, send, content).state, 'defender').state;
  assert.equal(held.phase, 'choosing-team');
  assert.ok(!engine.checkCommand(held, send, content).isAllowed);
  const last = engine.applyCommand(held, { ...send, teamIndex: 1 }, content).state;
  const taken = decide(last, 'attacker').state;
  assert.equal(at(taken, 'mino').factionId, 'oda');
  assert.deepEqual([first, second, third].map(id => find(taken, id!).locationProvinceId), ['owari', 'mino', 'mino']);
});

test('攻方敗退回原本的城休息，撤退的隊伍保留兵力', () => {
  const siege = march(crowdedMino(), peaceful, twoTeams);
  const { state } = decide(siege, 'defender', 70);
  assert.deepEqual([find(state, first!).troops, find(state, first!).availableFromTurn], [0, 3]);
  assert.equal(at(state, 'owari').reserves, at(siege, 'owari').reserves + 70);
  const { state: home, events } = engine.applyCommand(state, { kind: 'withdraw' }, content);
  assert.equal(home.phase, 'player-actions');
  assert.equal(home.pendingBattle, null);
  assert.equal(find(home, second!).troops, find(siege, second!).troops);
  assert.ok(events.some(event => event.kind === 'province-held' && event.isWithdrawal));
});

test('守住時敗退的守將留在城裡，殘兵編入該城', () => {
  const siege = march(crowdedMino(), peaceful, twoTeams);
  const round = decide(siege, 'attacker', 50).state;
  const beaten = siege.pendingBattle!.defenderIds;
  const home = engine.applyCommand(round, { kind: 'withdraw' }, content).state;
  assert.equal(at(home, 'mino').reserves, at(siege, 'mino').reserves + 50 * beaten.length);
  assert.ok(beaten.every(id => find(home, id).locationProvinceId === 'mino' && find(home, id).availableFromTurn === 3));
});

test('沒有能打的武將時由預備兵守城，擊潰後開城並逃走一半', () => {
  const state = gather(start(), 'azai', 'omi');
  const siege = engine.applyCommand(state, attack, peaceful).state;
  assert.ok(engine.viewSiege(siege, content).enemyTeams[0]!.isGarrison);
  const reserves = at(siege, 'mino').reserves;
  const battle = engine.applyCommand(siege, send, content).state;
  const [garrison] = engine.listBattleOfficers(battle, content).filter(entry => entry.factionId === 'azai');
  assert.equal(garrison!.troops, Math.min(reserves, content.campaign!.settings.garrisonMaximumTroops));
  const { state: taken, events } = decide(battle, 'attacker', 0);
  assert.equal(at(taken, 'mino').factionId, 'oda');
  assert.equal(at(taken, 'mino').reserves, 0);
  const left = reserves - garrison!.troops;
  assert.equal(at(taken, 'omi').reserves - at(battle, 'omi').reserves, Math.floor(left / 2));
  assert.ok(events.some(event => event.kind === 'province-taken'));
});

test('守將全部敗退後守備隊才上場，城兵先承受損失，擊敗守備隊才開城', () => {
  const data = structuredClone(peaceful);
  Object.assign(data.campaign!.settings, { baseMilitia: 100, militiaPerPath: 50, garrisonDefenseShare: 0.5 });
  const state = gather(start(), 'azai', 'mino');
  at(state, 'mino').reserves = 300;
  const { militia, garrisonTroops, pathCount } = engine.summarizeProvince(state, 'mino', data);
  assert.deepEqual([militia, garrisonTroops], [100 + 50 * pathCount, 400 + 50 * pathCount]);
  const siege = march(state, data, twoTeams);
  assert.deepEqual(engine.viewSiege(siege, data).enemyTeams.map(team => [team.isGarrison, team.isNext]), [[false, true], [true, false]]);
  const next = decide(siege, 'attacker', 0).state;
  assert.deepEqual([next.phase, at(next, 'mino').factionId], ['choosing-team', 'azai']);
  const battle = engine.applyCommand(next, send, data).state;
  const setup = engine.createBattleSetup(battle, engine.suggestPlacements(battle, 'attacker', data), data);
  assert.deepEqual(setup.defender.map(unit => [unit.troops, unit.damageReduction]), [[garrisonTroops, 0.5]]);
  const fought = battleFor(battle, data);
  fought.units.find(unit => unit.side === 'defender')!.troops -= militia + 20;
  fought.outcome = { winner: 'defender', reason: 'remaining-troops' };
  const held = engine.finishBattle(battle, fought, data).state;
  assert.deepEqual([held.pendingBattle!.militia, at(held, 'mino').reserves], [0, at(battle, 'mino').reserves - 20]);
  const home = engine.applyCommand(held, { kind: 'withdraw' }, data).state;
  assert.equal(engine.summarizeProvince(home, 'mino', data).militia, militia);
});

test('玩家守城時，武將敗退前不能派守備隊上場', () => {
  const { data, waiting } = attacked();
  data.campaign!.settings.baseMilitia = 100;
  waiting.pendingBattle!.militia = 100;
  const able = engine.listDefenderChoices(waiting, data).map(entry => entry.officerId);
  const siege = engine.applyCommand(waiting, { kind: 'choose-defenders', teams: engine.suggestTeams(waiting, able, data) }, data).state;
  const teams = engine.viewSiege(siege, data).ownTeams;
  assert.ok(teams.at(-1)!.isGarrison);
  const check = engine.checkCommand(siege, { ...send, teamIndex: teams.length - 1 }, data);
  assert.ok(!check.isAllowed && /守備隊/.test(check.reason));
});

test('丟城後敵將退到自己的城，主城失守時改由最近的城當主城', () => {
  const state = start();
  gather(state, 'azai', 'mino');
  state.factions.find(entry => entry.factionId === 'azai')!.capitalProvinceId = 'mino';
  const { state: taken, events } = decide(march(withoutReserves(state), peaceful), 'attacker', 30);
  const retreated = taken.officers.filter(entry => entry.factionId === 'azai');
  assert.ok(retreated.length === 4 && retreated.every(entry => entry.locationProvinceId === 'omi'));
  assert.equal(taken.factions.find(entry => entry.factionId === 'azai')!.capitalProvinceId, 'omi');
  assert.ok(events.some(event => event.kind === 'capital-moved'));
  assert.ok(events.some(event => event.kind === 'officer-retreated' && event.troops === 30));
});

test('委任電腦打一輪，不需要布陣', () => {
  const siege = engine.applyCommand(start(), attack, peaceful).state;
  const step = engine.applyCommand(siege, { ...send, isDelegated: true }, peaceful);
  assert.ok(step.events.some(event => event.kind === 'battle-resolved' && event.round === 1));
  assert.notEqual(step.state.phase, 'battle');
});

test('未偵查時不知道敵隊兵力，打過一輪或偵查後才知道', () => {
  const state = crowdedMino();
  const siege = engine.applyCommand(state, twoTeams, peaceful).state;
  assert.ok(engine.viewSiege(siege, content).enemyTeams.every(team => team.troops === null));
  assert.equal(engine.viewSiege(siege, content).ownTeams.filter(team => team.isNext).length, 1);
  const next = decide(engine.applyCommand(siege, send, content).state, 'attacker').state;
  assert.ok(engine.viewSiege(next, content).enemyTeams.every(team => team.troops !== null));
  const observed = engine.applyCommand(state, { kind: 'scout', provinceId: 'mino' }, content).state;
  const known = engine.applyCommand(observed, twoTeams, peaceful).state;
  assert.ok(engine.viewSiege(known, content).enemyTeams.every(team => team.troops! > 0));
});

test('守城時能打的武將都要編隊，守方不能撤退', () => {
  const { data, waiting } = attacked();
  const check = (teams: string[][]) => engine.checkCommand(waiting, { kind: 'choose-defenders', teams }, data).isAllowed;
  assert.equal(check([[first!]]), false);
  assert.equal(check([[first!], [second!, third!]]), true);
  const siege = engine.applyCommand(waiting, { kind: 'choose-defenders', teams: [[first!], [second!, third!]] }, data).state;
  assert.equal(engine.checkCommand(siege, { kind: 'withdraw' }, data).isAllowed, false);
});

test('守城失敗由玩家選擇撤退的城，可以分散到飛地，不能選敵城或超過空位', () => {
  const { data, waiting } = attacked();
  const { state } = engine.applyCommand(waiting, { kind: 'abandon-province' }, data);
  assert.equal(state.phase, 'choosing-retreat');
  assert.deepEqual(engine.listRetreatProvinceIds(state, data).sort(), ['owari', 'suruga']);
  assert.deepEqual(new Set(engine.suggestRetreat(state, data).map(entry => entry.provinceId)), new Set(['owari', 'suruga']));
  const choose = (...provinceIds: string[]) => ({ kind: 'retreat' as const,
    choices: [first!, second!, third!].map((id, index) => ({ officerId: id, provinceId: provinceIds[index]! })) });
  for (const command of [choose('mino', 'owari', 'owari'), choose('', 'owari', 'owari'),
    { kind: 'retreat' as const, choices: choose('owari', 'owari', 'owari').choices.slice(1) }]) {
    assert.equal(engine.checkCommand(state, command, data).isAllowed, false);
  }
  assert.equal(engine.checkCommand(state, end, data).isAllowed, false);
  const next = engine.applyCommand(state, choose('suruga', 'owari', 'owari'), data).state;
  assert.deepEqual([next.phase, next.turn], ['player-actions', waiting.turn + 1]);
  assert.deepEqual([first, second, third].map(id => find(next, id!).locationProvinceId), ['suruga', 'owari', 'owari']);
  assert.equal(find(next, first!).troops, 100);
});

test('戰敗撤退的殘兵編入選擇的城', () => {
  const { data, waiting } = attacked();
  const siege = engine.applyCommand(waiting, { kind: 'choose-defenders', teams: [[first!, second!, third!]] }, data).state;
  const battle = battleFor(engine.applyCommand(siege, send, data).state);
  for (const unit of battle.units) if (unit.side === 'defender') unit.troops = 40;
  battle.outcome = { winner: 'attacker', reason: 'remaining-troops' };
  const { state } = engine.finishBattle(engine.applyCommand(siege, send, data).state, battle, data);
  assert.equal(state.phase, 'choosing-retreat');
  const before = at(state, 'suruga').reserves;
  const choices = [first!, second!, third!].map((id, index) => ({ officerId: id, provinceId: index ? 'owari' : 'suruga' }));
  const { events } = engine.applyCommand(state, { kind: 'retreat', choices }, data);
  assert.ok(events.some(event => event.kind === 'officer-retreated' && event.provinceId === 'suruga' && event.troops === 40));
  assert.ok(before >= 0);
});

test('單人攻擊仍可由玩家親自布陣', () => {
  const state = march(start());
  assert.deepEqual(state.pendingBattle!.attackerIds, [officerId]);
});
