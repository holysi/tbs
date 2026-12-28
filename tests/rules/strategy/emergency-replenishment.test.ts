import { calculateAffordableTroops, calculateReplenishGold } from '../../../source/rules/strategy/economy.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import type { StrategyCommand, StrategyState } from '../../../source/contracts/strategy.ts';
import { attack, content, end, engine, gather, send, start as begin } from './support.ts';

const { settings } = content.campaign!;
const maximumUnits = content.battleSettings.maximumUnitsPerSide;

function start() {
  const state = begin();
  for (const entry of state.provinces) entry.reserves = 0;
  gather(state, 'azai', 'mino');
  return gather(state, 'imagawa', 'mikawa');
}

function treasury(state: StrategyState, factionId: string) {
  return state.factions.find(entry => entry.factionId === factionId)!;
}

function serving(state: StrategyState, factionId: string) {
  return state.officers.filter(entry => entry.factionId === factionId && entry.status === 'serving');
}

function troopsOf(state: StrategyState, factionId: string) {
  return serving(state, factionId).reduce((sum, entry) => sum + entry.troops, 0);
}

function underAttack(troops: number, gold: number) {
  const data = structuredClone(content);
  data.campaign!.settings.enemyFirstAttackTurn = 1;
  data.campaign!.settings.enemyAttackStrengthShare = 100;
  const state = start();
  for (const entry of serving(state, 'oda')) entry.troops = troops;
  treasury(state, 'oda').gold = gold;
  return { data, step: engine.applyCommand(state, end, data) };
}

test('緊急補兵的費用是平時的倍率，負擔得起的人數不會超過金錢', () => {
  assert.equal(calculateReplenishGold(100, content), 30);
  assert.equal(calculateReplenishGold(100, content, true), 45);
  assert.equal(calculateReplenishGold(1, content, true), 5);
  for (const gold of [0, 4, 5, 9, 10, 44, 45, 1000]) {
    const troops = calculateAffordableTroops(gold, content, true);
    assert.ok(calculateReplenishGold(troops, content, true) <= gold);
    assert.ok(calculateReplenishGold(troops + settings.replenishTroopsPerPurchase, content, true) > gold);
  }
});

test('電腦被攻打時自動花錢補滿出戰部隊，再開始合戰', () => {
  const state = start();
  const { factionId } = state.provinces.find(entry => entry.provinceId === attack.provinceId)!;
  for (const entry of serving(state, factionId)) entry.troops = 0;
  treasury(state, factionId).gold = 100000;
  const step = engine.applyCommand(state, attack, content);
  const event = step.events.find(entry => entry.kind === 'troops-replenished')!;
  assert.ok(event.kind === 'troops-replenished' && event.isEmergency && event.factionId === factionId);
  assert.equal(step.state.phase, 'choosing-team');
  assert.equal(step.state.pendingBattle!.defenderTeams[0]!.officerIds.length, Math.min(maximumUnits, serving(state, factionId).length));
  for (const id of step.state.pendingBattle!.defenderTeams[0]!.officerIds) {
    const entry = step.state.officers.find(value => value.officerId === id)!;
    assert.ok(entry.troops >= entry.troopLimit);
  }
  assert.equal(treasury(step.state, factionId).gold, 100000 - event.gold);
});

test('電腦錢不夠時補到付得起的程度，沒有錢就不補', () => {
  const state = start();
  const { factionId } = state.provinces.find(entry => entry.provinceId === attack.provinceId)!;
  for (const entry of serving(state, factionId)) entry.troops = 0;
  treasury(state, factionId).gold = 47;
  const partial = engine.applyCommand(state, attack, content).state;
  assert.equal(troopsOf(partial, factionId), 100);
  assert.equal(treasury(partial, factionId).gold, 2);
  treasury(state, factionId).gold = 0;
  const poor = engine.applyCommand(state, attack, content);
  assert.ok(!poor.events.some(event => event.kind === 'troops-replenished'));
  assert.ok(poor.events.some(event => event.kind === 'province-taken' && event.isUndefended));
});

test('休養中的敵將不會緊急補兵', () => {
  const state = start();
  const { factionId } = state.provinces.find(entry => entry.provinceId === attack.provinceId)!;
  for (const entry of serving(state, factionId)) Object.assign(entry, { troops: 0, availableFromTurn: state.turn + 1 });
  treasury(state, factionId).gold = 100000;
  const step = engine.applyCommand(state, attack, content);
  assert.equal(treasury(step.state, factionId).gold, 100000);
});

test('玩家被攻打時自己決定是否補兵，費用較高且不耗行動點', () => {
  const { data, step: { state } } = underAttack(10, 1000);
  assert.equal(state.phase, 'choosing-defenders');
  const [first] = serving(state, 'oda');
  assert.equal(first!.troops, 10);
  const command = { kind: 'replenish', officerId: first!.officerId, troops: 100 } as const;
  const { state: ready, events } = engine.applyCommand(state, command, data);
  assert.equal(treasury(ready, 'oda').gold, treasury(state, 'oda').gold - 45);
  assert.equal(ready.actionPoints, state.actionPoints);
  assert.equal(ready.phase, 'choosing-defenders');
  assert.ok(events.some(event => event.kind === 'troops-replenished' && event.isEmergency));
  const teams = [serving(ready, 'oda').map(entry => entry.officerId)];
  const siege = engine.applyCommand(ready, { kind: 'choose-defenders', teams }, data).state;
  assert.equal(siege.phase, 'choosing-team');
  assert.equal(engine.applyCommand(siege, send, data).state.phase, 'battle');
});

test('玩家全軍沒有兵但有錢時仍可補兵防守，沒有錢才直接失守', () => {
  const { data, step: { state } } = underAttack(0, 1000);
  assert.equal(state.phase, 'choosing-defenders');
  const choices = engine.listDefenderChoices(state, content);
  assert.ok(choices.length && choices.every(entry => entry.needsTroops));
  const { officerId } = choices[0]!;
  const defend = { kind: 'choose-defenders', teams: [[officerId]] } satisfies StrategyCommand;
  assert.equal(engine.checkCommand(state, defend, data).isAllowed, false);
  const ready = engine.applyCommand(state, { kind: 'replenish', officerId, troops: 100 }, data).state;
  assert.equal(engine.checkCommand(ready, defend, data).isAllowed, true);
  const { step: poor } = underAttack(0, 0);
  assert.ok(poor.events.some(event => event.kind === 'province-taken' && event.previousFactionId === 'oda' && event.isUndefended));
});
