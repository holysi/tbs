import assert from 'node:assert/strict';
import test from 'node:test';
import type { StrategyCommand, StrategyState } from '../../../source/contracts/strategy.ts';
import { content, end, engine, gather, officerId, own, start } from './support.ts';

const oda = ['oda-nobunaga', 'kinoshita-hideyoshi', 'maeda-toshiie'];
const find = (state: StrategyState, id: string) => state.officers.find(entry => entry.officerId === id)!;
const at = (state: StrategyState, id: string) => state.provinces.find(entry => entry.provinceId === id)!;
const peaceful = structuredClone(content);
peaceful.campaign!.settings.enemyFirstAttackTurn = 99;
const station = (provinceId: string, officerIds = [officerId]) => ({ kind: 'station', provinceId, officerIds }) as const;

function reasonFor(state: StrategyState, command: StrategyCommand) {
  const check = engine.checkCommand(state, command, content);
  return check.isAllowed ? '' : check.reason;
}

test('開局武將分駐自己的領國，前線都有人', () => {
  const state = start();
  for (const entry of state.officers.filter(value => value.status === 'serving')) {
    assert.equal(at(state, entry.locationProvinceId).factionId, entry.factionId);
  }
  for (const { provinceId } of state.provinces) assert.ok(engine.summarizeProvince(state, provinceId, content).officerIds.length);
});

test('武將和預備兵上限隨連接的道路增加，主城另有保底', () => {
  const state = start();
  const { baseOfficerSeats, officerSeatsPerPath, baseReserveLimit, reserveLimitPerPath } = content.campaign!.settings;
  const mino = engine.summarizeProvince(state, 'mino', content);
  const owari = engine.summarizeProvince(state, 'owari', content);
  assert.equal(mino.officerSeats, baseOfficerSeats + 3 * officerSeatsPerPath);
  assert.equal(mino.reserveLimit, baseReserveLimit + 3 * reserveLimitPerPath);
  assert.deepEqual([owari.isCapital, owari.officerSeats], [true, 8]);
  const data = structuredClone(content);
  data.campaign!.settings.maximumOfficerSeats = 5;
  assert.equal(engine.summarizeProvince(state, 'mino', data).officerSeats, 5);
});

test('派駐下回合抵達，出發前仍守原本的城，不花行動點', () => {
  const state = start();
  own(state, 'mino');
  gather(state, 'azai', 'omi');
  const ordered = engine.applyCommand(state, station('mino', oda.slice(0, 2)), content).state;
  assert.equal(ordered.actionPoints, state.actionPoints);
  assert.deepEqual(engine.summarizeProvince(ordered, 'mino', content).arrivingOfficerIds, oda.slice(0, 2));
  assert.equal(find(ordered, officerId).locationProvinceId, 'owari');
  assert.match(reasonFor(ordered, station('mino')), /無法派駐/);
  const next = engine.applyCommand(ordered, end, peaceful);
  assert.deepEqual([find(next.state, officerId).locationProvinceId, find(next.state, officerId).destinationProvinceId], ['mino', '']);
  assert.ok(next.events.some(event => event.kind === 'officer-arrived' && event.officerId === officerId));
});

test('不能派駐到沒有相連、沒有空位、敵方或原本的城', () => {
  const state = start();
  own(state, 'omi');
  assert.match(reasonFor(state, station('omi')), /相連/);
  assert.match(reasonFor(state, station('mino')), /我方/);
  assert.match(reasonFor(state, station('owari')), /相連/);
  assert.match(reasonFor(state, station('owari', [])), /選擇/);
  own(state, 'mino');
  for (const entry of state.officers.filter(value => value.factionId === 'azai')) {
    Object.assign(entry, { factionId: 'oda', locationProvinceId: 'omi' });
  }
  assert.match(reasonFor(state, station('omi')), /空位/);
});

test('後方待命的武將可以派駐到任何有空位的城，也能建設但不能出戰', () => {
  const state = start();
  own(state, 'omi');
  gather(state, 'azai', 'mino');
  find(state, officerId).locationProvinceId = '';
  assert.deepEqual(engine.listStationableProvinceIds(state, [officerId], content).sort(), ['omi', 'owari']);
  assert.equal(reasonFor(state, { kind: 'construct', officerId }), '');
  assert.ok(!engine.listAttackerIds(state, 'mino', content).includes(officerId));
});

test('預備兵每回合增加，超過上限時不增加並減少一半的超額', () => {
  const state = start();
  at(state, 'owari').reserves = 0;
  const { reserveLimit, reserveGrowth } = engine.summarizeProvince(state, 'owari', content);
  assert.equal(reserveGrowth, state.factions[0]!.power * content.campaign!.settings.reserveGrowthPerPower);
  assert.equal(at(engine.applyCommand(state, end, peaceful).state, 'owari').reserves, reserveGrowth);
  at(state, 'owari').reserves = reserveLimit + 301;
  const step = engine.applyCommand(state, end, peaceful);
  assert.equal(at(step.state, 'owari').reserves, reserveLimit + 150);
  assert.ok(step.events.some(event => event.kind === 'reserves-dismissed' && event.troops === 151));
});

test('補兵先用駐地的預備兵，不夠的部分才募兵', () => {
  const state = start();
  at(state, 'owari').reserves = 40;
  find(state, officerId).troops -= 100;
  assert.deepEqual(engine.quoteReplenishment(state, officerId, 100, content), { troops: 100, reserveTroops: 40, gold: 4 + 18 });
  const plan = engine.planReplenishment(state, content);
  assert.deepEqual([plan.totalTroops, plan.totalReserveTroops, plan.totalGold], [100, 40, 22]);
  const next = engine.applyCommand(state, { kind: 'replenish', officerId, troops: 100 }, content).state;
  assert.equal(at(next, 'owari').reserves, 0);
  assert.equal(next.factions[0]!.gold, state.factions[0]!.gold - 22);
  find(state, oda[1]!).troops -= 100;
  assert.equal(engine.planReplenishment(state, content).totalReserveTroops, 40);
});

test('探索和尋才限於駐守的城', () => {
  const state = start();
  own(state, 'mino');
  assert.match(reasonFor(state, { kind: 'explore', officerId, provinceId: 'mino' }), /駐守/);
  assert.match(reasonFor(state, { kind: 'search-talent', officerId, provinceId: 'mino' }), /駐守/);
  assert.equal(reasonFor(state, { kind: 'explore', officerId, provinceId: 'owari' }), '');
});

test('電腦把內地多餘的武將派往沒有人的前線', () => {
  const state = gather(start(), 'azai', 'omi');
  const next = engine.applyCommand(state, end, peaceful).state;
  assert.ok(engine.summarizeProvince(next, 'mino', content).officerIds.length > 0);
});
