import assert from 'node:assert/strict';
import test from 'node:test';
import type { StrategyState } from '../../../source/contracts/strategy.ts';
import { attack, battleFor, content, end, engine, officerId, start } from './support.ts';

function finished(state: StrategyState, reason: string) {
  assert.equal(state.phase, 'finished');
  assert.equal(state.outcome?.reason, reason);
  assert.equal(state.pendingBattle, null);
  for (const command of [attack, end, { kind: 'choose-defenders' as const, officerIds: [] },
    { kind: 'construct' as const, officerId }, { kind: 'persuade' as const, officerId, captiveId: '' },
    { kind: 'replenish' as const, officerId, troops: 1 }]) {
    assert.throws(() => engine.applyCommand(state, command, content));
  }
}

function threatened() {
  const state = start();
  state.turn = 3;
  for (const officer of state.officers) if (officer.factionId === 'oda') officer.troops = 1;
  return state;
}

test('防守後第二個勢力仍進攻，無人可守立即失敗，放棄亦同', () => {
  const state = threatened();
  const officerIds = engine.listAvailableOfficerIds(state, 'oda');
  const waiting = engine.applyCommand(state, end, content).state;
  assert.equal(waiting.phase, 'choosing-defenders');
  assert.deepEqual(waiting.waitingEnemyFactionIds, ['azai']);
  assert.deepEqual(waiting.pendingBattle!.defenderIds, []);
  assert.throws(() => engine.applyCommand(waiting, end, content));
  finished(engine.applyCommand(waiting, { kind: 'choose-defenders', officerIds: [] }, content).state, 'no-provinces');
  const defending = engine.applyCommand(waiting, { kind: 'choose-defenders', officerIds }, content).state;
  const battle = battleFor(defending);
  battle.outcome = { winner: 'defender', reason: 'remaining-troops' };
  const result = engine.finishBattle(defending, battle, content);
  assert.ok(result.events.some(event => event.kind === 'attack-declared' && event.attackerFactionId === 'azai'));
  assert.equal(result.state.phase, 'choosing-defenders');
  assert.ok(engine.listDefenderChoices(result.state, 'oda').every(entry => entry.isTired));
  for (const officer of state.officers) if (officer.factionId === 'oda') officer.hasActed = true;
  const tired = engine.applyCommand(state, end, content).state;
  const second = engine.applyCommand(tired, { kind: 'choose-defenders', officerIds }, content).state;
  finished(engine.finishBattle(second, battle, content).state, 'no-provinces');
  for (const officer of state.officers) if (officer.factionId === 'oda') officer.troops = 0;
  state.factions.find(entry => entry.factionId === 'oda')!.gold = 0;
  finished(engine.applyCommand(state, end, content).state, 'no-provinces');
});

test('敵方先補兵再建設，最後回合結束即敗', () => {
  const state = start();
  state.officers.find(entry => entry.factionId === 'imagawa')!.troops = 0;
  Object.assign(state.factions.find(entry => entry.factionId === 'imagawa')!, { power: 10, gold: 5000 });
  const result = engine.applyCommand(state, end, content);
  assert.ok(result.events.some(event => event.kind === 'troops-replenished'));
  assert.ok(result.events.some(event => event.kind === 'power-increased'));
  assert.equal(result.state.factions[0]!.gold, 750);
  const data = structuredClone(content);
  data.campaign!.settings.enemyFirstAttackTurn = 31;
  state.turn = 30;
  finished(engine.applyCommand(state, end, data).state, 'time-limit');
});

test('敵方互攻自動結算，滅亡後收編具名武將並移除無名武將', () => {
  const state = start();
  state.turn = 3;
  state.provinces.find(entry => entry.provinceId === 'omi')!.factionId = 'oda';
  for (const officer of state.officers) if (officer.factionId === 'azai') officer.troops = 1;
  const result = engine.applyCommand(state, end, content);
  assert.ok(result.events.some(event => event.kind === 'battle-resolved' && event.isAutomatic));
  assert.ok(result.state.factions[2]!.isDefeated);
  const survivors = result.state.officers.filter(entry => entry.originalFactionId === 'azai');
  assert.equal(survivors.length, 2);
  assert.ok(survivors.every(entry => entry.factionId === 'imagawa'));
});

test('無守軍只得出戰經驗，佔領觸發連鎖且不重複，統一時停止', () => {
  const state = start();
  const data = structuredClone(content);
  data.campaign!.events.push({ id: 'chain', name: '連鎖', conditions: [
    { kind: 'event-finished', eventId: data.campaign!.events[1]!.id },
    { kind: 'province-owned', provinceId: 'mino' },
    { kind: 'character-in-service', characterId: 'akechi-mitsuhide' },
  ], results: [{ kind: 'character-joins', characterId: officerId }, { kind: 'gain-gold', amount: 7 }] });
  for (const officer of state.officers) if (officer.factionId !== 'oda') officer.troops = 0;
  for (const entry of state.factions) if (entry.factionId !== 'oda') entry.gold = 0;
  const result = engine.applyCommand(state, attack, data).state;
  assert.equal(result.officers[0]!.experience, 50);
  assert.equal(result.factions[0]!.gold, 507);
  assert.ok(engine.listAvailableOfficerIds(result, 'oda').includes('akechi-mitsuhide'));
  assert.ok(result.officers[0]!.hasActed);
  const next = engine.applyCommand(result, end, data).state;
  assert.equal(next.factions[0]!.gold, 857);
  for (const province of next.provinces) if (province.provinceId !== 'omi') province.factionId = 'oda';
  for (const officer of next.officers) if (officer.factionId === 'azai') officer.troops = 0;
  next.factions.find(entry => entry.factionId === 'azai')!.gold = 0;
  const final = engine.applyCommand(next, { ...attack, provinceId: 'omi' }, data).state;
  finished(final, 'unified');
  assert.equal(final.officers.filter(entry => entry.status === 'captive').length, 2);
  assert.equal(final.officers.filter(entry => entry.originalFactionId === 'azai').length, 2);
  assert.deepEqual(final.finishedEventIds, next.finishedEventIds);
});

test('布陣與合戰名單、俘虜、延遲返回及滿級', () => {
  const state = engine.applyCommand(start(), attack, content).state;
  assert.throws(() => engine.createBattleSetup(state, [], content));
  const battle = battleFor(state);
  assert.deepEqual(battle, battleFor(JSON.parse(JSON.stringify(state))));
  assert.throws(() => engine.finishBattle(state, battle, content));
  battle.outcome = { winner: 'attacker', reason: 'all-routed' };
  assert.throws(() => engine.finishBattle(state, { ...battle, units: battle.units.slice(1) }, content));
  for (const unit of battle.units) if (unit.side === 'defender') unit.troops = 0;
  const data = structuredClone(content);
  const settings = data.campaign!.settings;
  settings.captureChance = 1;
  settings.victoryExperience = 400;
  settings.maximumLevel = 4;
  state.officers[0]!.abilities.attack = 9;
  const result = engine.finishBattle(state, battle, data);
  const leader = result.state.officers[0]!;
  assert.equal(leader.level, 4);
  assert.equal(leader.experience, 0);
  assert.equal(leader.troopLimit, 1300);
  assert.equal(leader.troops, 1000);
  assert.equal(leader.abilities.intellect, 8);
  assert.equal(result.state.officers.filter(entry => entry.status === 'captive').length, 2);
  settings.captureChance = 0;
  settings.enemyFirstAttackTurn = 10;
  let step = engine.finishBattle(state, battle, data);
  assert.equal(step.state.officers.find(entry => entry.officerId === 'azai-nagamasa')!.availableFromTurn, 4);
  for (let turn = 2; turn <= 4; turn++) step = engine.applyCommand(step.state, end, data);
  assert.equal(step.events.filter(event => event.kind === 'officer-returned').length, 2);
});

test('撤退保留剩餘兵力，潰敗者休息結束仍需補兵', () => {
  const initial = start();
  const officerIds = engine.listAvailableOfficerIds(initial, 'oda');
  const pending = engine.applyCommand(initial, { ...attack, officerIds }, content).state;
  const battle = battleFor(pending);
  battle.units[0]!.troops = 0;
  battle.units[1]!.troops = 350;
  battle.outcome = { winner: 'defender', reason: 'retreat' };
  const result = engine.finishBattle(pending, battle, content).state;
  assert.equal(result.officers[0]!.availableFromTurn, 3);
  assert.equal(result.officers[1]!.troops, 350);
  assert.equal(result.officers[0]!.experience, 50);
  assert.notEqual(result.randomState, pending.randomState);
  assert.deepEqual(result.provinces, initial.provinces);
  const rested = engine.applyCommand(engine.applyCommand(result, end, content).state, end, content).state;
  assert.equal(rested.officers[0]!.troops, 0);
  assert.ok(!engine.listAvailableOfficerIds(rested, 'oda').includes(officerId));
  const ready = engine.applyCommand(rested, { kind: 'replenish', officerId, troops: 1 }, content).state;
  assert.ok(engine.listAvailableOfficerIds(ready, 'oda').includes(officerId));
});

test('前排滿時改放後排，拒絕重複布陣及交換陣營', () => {
  const initial = start();
  const officerIds = engine.listAvailableOfficerIds(initial, 'oda');
  const extra = initial.officers.find(entry => entry.status === 'absent')!;
  extra.status = 'serving';
  extra.factionId = 'oda';
  officerIds.push(extra.officerId);
  for (const entry of initial.officers) entry.troopTypeId = 'ashigaru';
  const state = engine.applyCommand(initial, { ...attack, officerIds }, content).state;
  const placements = engine.suggestPlacements(state, 'attacker', content);
  assert.deepEqual(placements.map(entry => entry.position.row), ['front', 'front', 'front', 'back']);
  assert.throws(() => engine.createBattleSetup(state, placements.map(() => placements[0]!), content));
  const battle = battleFor(state);
  battle.outcome = { winner: 'defender', reason: 'remaining-troops' };
  for (const unit of battle.units) unit.side = unit.side === 'attacker' ? 'defender' : 'attacker';
  assert.throws(() => engine.finishBattle(state, battle, content));
});

test('雙數等級的能力已滿時保留餘額並回報無成長', () => {
  const initial = start();
  initial.officers[0]!.experience = 65;
  initial.officers[0]!.abilities = { attack: 9, defense: 9, intellect: 9, speed: 9 };
  const state = engine.applyCommand(initial, attack, content).state;
  const battle = battleFor(state);
  battle.outcome = { winner: 'defender', reason: 'remaining-troops' };
  const step = engine.finishBattle(state, battle, content);
  assert.equal(step.state.officers[0]!.experience, 15);
  assert.ok(step.events.some(event => event.kind === 'level-gained' && event.ability === null));
});

for (const winner of ['attacker', 'defender'] as const) {
  test('疲勞防守後休息且不能再次上陣，勝方為' + winner, () => {
    const state = threatened();
    state.officers[0]!.hasActed = true;
    assert.deepEqual(engine.listDefenderChoices(state, 'oda').map(entry => entry.isTired), [false, false, true]);
    const waiting = engine.applyCommand(state, end, content).state;
    const defending = engine.applyCommand(waiting, { kind: 'choose-defenders', officerIds: [officerId] }, content).state;
    const battle = battleFor(defending);
    battle.outcome = { winner, reason: 'remaining-troops' };
    const result = engine.finishBattle(defending, battle, content).state;
    assert.equal(result.officers[0]!.availableFromTurn, 5);
    assert.ok(!engine.listDefenderChoices(result, 'oda').some(entry => entry.officerId === officerId));
    if (winner === 'defender') {
      assert.equal(result.phase, 'choosing-defenders');
      assert.throws(() => engine.applyCommand(result, { kind: 'choose-defenders', officerIds: [officerId] }, content));
    }
  });
}

test('失去開局領國後仍有收入並能探索及反攻', () => {
  const state = threatened();
  state.provinces.find(entry => entry.provinceId === 'mino')!.factionId = 'oda';
  const waiting = engine.applyCommand(state, end, content).state;
  waiting.waitingEnemyFactionIds = [];
  const result = engine.applyCommand(waiting, { kind: 'choose-defenders', officerIds: [] }, content);
  assert.equal(result.state.outcome, null);
  assert.ok(result.state.factions[0]!.gold > state.factions[0]!.gold);
  engine.applyCommand(result.state, { kind: 'explore', officerId, provinceId: 'mino' }, content);
  engine.applyCommand(result.state, { ...attack, provinceId: 'owari' }, content);
});

test('玩家失去一個領國後，其他勢力本回合不再進攻', () => {
  const state = threatened();
  state.provinces.find(entry => entry.provinceId === 'mino')!.factionId = 'oda';
  const waiting = engine.applyCommand(state, end, content).state;
  assert.deepEqual(waiting.waitingEnemyFactionIds, ['azai']);
  const result = engine.applyCommand(waiting, { kind: 'choose-defenders', officerIds: [] }, content);
  assert.equal(result.events.filter(event => event.kind === 'attack-declared').length, 0);
  assert.equal(result.state.phase, 'player-actions');
  assert.equal(result.state.turn, state.turn + 1);
  assert.equal(result.state.provinces.filter(entry => entry.factionId === 'oda').length, 1);
});

test('敵軍兵力加成只在敵方時有效，登用後回到自身上限', () => {
  const data = structuredClone(content);
  data.campaign!.settings.enemyTroopBonusShare = 0.5;
  data.campaign!.settings.enemyFirstAttackTurn = 99;
  const state = engine.createCampaign(data, 7).state;
  const id = 'azai-nagamasa';
  const find = (value: typeof state, officerId: string) => value.officers.find(entry => entry.officerId === officerId)!;
  const { troopLimit } = find(state, id);
  assert.equal(find(state, id).troops, troopLimit * 1.5);
  assert.equal(find(state, 'oda-nobunaga').troops, find(state, 'oda-nobunaga').troopLimit);
  find(state, id).troops = 1;
  state.factions.find(entry => entry.factionId === 'azai')!.gold = 9999;
  const replenished = engine.applyCommand(state, end, data).state;
  assert.equal(find(replenished, id).troops, troopLimit * 1.5);
  Object.assign(find(state, id), { status: 'captive', factionId: 'oda' });
  state.factions.find(entry => entry.factionId === 'oda')!.gold = 9999;
  const recruited = engine.applyCommand(state,
    { kind: 'persuade', officerId: 'oda-nobunaga', captiveId: id }, data).state;
  assert.equal(find(recruited, id).troopLimit, troopLimit);
  assert.equal(find(recruited, id).troops, troopLimit * data.campaign!.settings.recruitTroopShare);
});
