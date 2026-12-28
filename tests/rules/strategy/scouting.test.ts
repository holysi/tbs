import assert from 'node:assert/strict';
import test from 'node:test';
import { attack, content, end, engine, gather, officerId, start } from './support.ts';

const scout = { kind: 'scout', provinceId: 'mino' } as const;

test('統御與等級分別增加兵力，國力跨過門檻要等下回合才增加行動點', () => {
  const data = structuredClone(content);
  Object.assign(data.campaign!.settings, { baseActionPoints: 2, maximumActionPoints: 5, powerPerActionPoint: 10,
    baseTroopLimit: 200, troopLimitPerLeadership: 30, troopLimitPerLevel: 40 });
  data.characters[0]!.leadership = 10;
  assert.equal(engine.calculateTroopLimit(10, 3, data), 580);
  for (let power = 0; power <= 40; power++) {
    const points = power < 10 ? 2 : power < 20 ? 3 : power < 30 ? 4 : 5;
    assert.deepEqual(engine.calculateActionPoints(power, data), { points, nextPower: points === 5 ? null : (points - 1) * 10 });
  }
  data.campaign!.scenario.startingFactions[0]!.power = 29;
  const state = engine.createCampaign(data, 7).state;
  assert.equal(state.officers[0]!.troopLimit, 500);
  assert.equal(state.actionPoints, 4);
  const built = engine.applyCommand(state, { kind: 'construct', officerId }, data).state;
  assert.ok(built.factions[0]!.power >= 30);
  assert.equal(built.actionPoints, 3);
  assert.equal(engine.applyCommand(built, end, data).state.actionPoints, 5);
});

test('偵查拒絕錯誤階段、未知或己方領國、重複偵查及資源不足', () => {
  const state = start();
  assert.throws(() => engine.applyCommand({ ...state, phase: 'battle' }, scout, content), /階段/);
  assert.throws(() => engine.applyCommand(state, { ...scout, provinceId: 'missing' }, content), /不存在/);
  assert.throws(() => engine.applyCommand(state, { ...scout, provinceId: 'owari' }, content), /我方/);
  assert.throws(() => engine.applyCommand({ ...state, actionPoints: 0 }, scout, content), /行動點/);
  const observed = engine.applyCommand(state, scout, content).state;
  assert.throws(() => engine.applyCommand(observed, scout, content), /有效/);
  state.factions[0]!.gold = 49;
  assert.throws(() => engine.applyCommand(state, scout, content), /金錢/);
});

test('偵查非相鄰領國，情報即時反映守軍、人才及國力，最後一回合仍有效', () => {
  const data = structuredClone(content);
  data.campaign!.settings.enemyFirstAttackTurn = 20;
  const provinceId = 'omi';
  const previous = gather(start(), 'azai', provinceId);
  assert.equal(engine.inspectProvince(previous, provinceId, data), null);
  const step = engine.applyCommand(previous, { ...scout, provinceId }, data);
  assert.deepEqual(step.events, [{ kind: 'province-scouted', provinceId, untilTurn: 3, gold: 50 }]);
  let state = step.state;
  assert.equal(state.actionPoints, 3);
  assert.equal(state.factions[0]!.gold, 450);
  assert.deepEqual(state.officers, previous.officers);
  const inspect = () => engine.inspectProvince(state, provinceId, data)!;
  const before = inspect();
  const enemies = state.officers.filter(entry => entry.factionId === 'azai');
  enemies[0]!.troops = 0;
  enemies[1]!.hasActed = true;
  state.factions[2]!.power++;
  const talents = state.officers.filter(entry => entry.status === 'free');
  for (const talent of talents) talent.locationProvinceId = provinceId;
  const current = inspect();
  assert.equal(current.power, before.power + 1);
  assert.ok(current.strength < before.strength);
  assert.equal(current.strength, engine.summarizeFaction(state, 'azai', data).strength);
  assert.deepEqual(current.talentIds, talents.map(entry => entry.officerId));
  assert.deepEqual(current.officers.map(entry => entry.officerId),
    enemies.sort((first, second) => second.troops - first.troops).map(entry => entry.officerId));
  assert.equal(current.officers.at(-1)!.isReady, false);
  assert.ok(current.officers.slice(0, -1).every(entry => entry.isReady));
  for (let turn = 2; turn <= 3; turn++) {
    state = engine.applyCommand(state, end, data).state;
    assert.ok(inspect());
  }
  state = engine.applyCommand(state, end, data).state;
  assert.equal(inspect(), null);
  assert.deepEqual(state.scoutedProvinces, []);
});

test('佔領後移除情報', () => {
  const state = engine.applyCommand(start(), scout, content).state;
  for (const entry of state.officers) if (entry.factionId === 'azai') entry.troops = 0;
  state.factions.find(entry => entry.factionId === 'azai')!.gold = 0;
  for (const entry of state.provinces) entry.reserves = 0;
  const taken = engine.applyCommand(state, attack, content).state;
  assert.deepEqual(taken.scoutedProvinces, []);
  assert.equal(engine.inspectProvince(taken, 'mino', content), null);
});
