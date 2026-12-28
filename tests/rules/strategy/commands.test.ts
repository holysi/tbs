import assert from 'node:assert/strict';
import test from 'node:test';
import type { StrategyCommand, StrategyState } from '../../../source/contracts/strategy.ts';
import { attack, content, end, engine, officerId, start } from './support.ts';

const construct = { kind: 'construct', officerId } as const;
const replenish = { kind: 'replenish', officerId, troops: 11 } as const;
const persuade = { kind: 'persuade', officerId, captiveId: 'azai-nagamasa' } as const;
const defense = { kind: 'choose-defenders' as const, teams: [[officerId]] };

function reject(state: StrategyState, ...commands: StrategyCommand[]) {
  for (const command of commands) {
    const check = engine.checkCommand(state, command, content);
    assert.ok(!check.isAllowed);
    assert.match(check.reason, /[一-鿿]/);
    assert.throws(() => engine.applyCommand(state, command, content), { message: check.reason });
  }
}

test('開局、國力、建設、休息中補兵和超額收入', () => {
  assert.throws(() => engine.createCampaign({ ...content, campaign: null }, 1), /戰略/);
  const initial = start();
  assert.equal(initial.officers.find(entry => entry.status === 'absent')!.originalFactionId, '');
  assert.equal(engine.summarizeFaction(initial, 'oda', content).totalCost, 23);
  const state = engine.applyCommand(initial, construct, content).state;
  assert.equal(initial.factions[0]!.gold, 500);
  assert.equal(state.factions[0]!.power, 29);
  assert.equal(state.actionPoints, 3);
  reject(state, construct, attack, persuade);
  state.officers[0]!.troops -= 11;
  state.provinces[0]!.reserves = 0;
  state.officers[0]!.availableFromTurn = 3;
  state.factions[0]!.power = 21;
  state.actionPoints = 0;
  const restored = engine.applyCommand(state, replenish, content).state;
  assert.equal(restored.factions[0]!.gold, 294);
  assert.equal(restored.actionPoints, 0);
  assert.equal(restored.officers[0]!.troops, 1000);
  assert.equal(engine.applyCommand(restored, end, content).state.factions[0]!.gold, 483);
});

test('拒絕錯誤階段、目標、名單、兵數、金錢及行動點', () => {
  const state = start();
  reject(state, defense, persuade, replenish, { ...construct, officerId: '不存在' },
    { ...replenish, officerId: persuade.captiveId }, { ...persuade, captiveId: '' });
  for (const provinceId of ['omi', 'owari', '']) reject(state, { ...attack, provinceId });
  reject(state, { ...attack, teams: [] }, { ...attack, teams: [[]] });
  state.officers[0]!.troops -= 11;
  for (const troops of [-1, 0, 1.5, 12]) reject(state, { ...replenish, troops });
  const pending = engine.applyCommand(state, attack, content).state;
  reject(pending, end, defense, construct, replenish, attack, persuade);
  for (const officerIds of [[officerId, officerId], [''], [persuade.captiveId], Array(5).fill(officerId)]) {
    reject(state, { ...attack, teams: [officerIds] });
    reject({ ...pending, phase: 'choosing-defenders' }, { ...defense, teams: [officerIds] });
  }
  state.actionPoints = 0;
  reject(state, construct, attack, persuade);
  state.actionPoints = 1;
  state.factions[0]!.gold = 0;
  reject(state, construct, replenish);
});

test('勸誘檢查歸屬、現在與加入後的負擔和金錢', () => {
  const state = start();
  const captive = state.officers.find(entry => entry.officerId === persuade.captiveId)!;
  captive.status = 'captive';
  reject(state, persuade);
  captive.factionId = 'oda';
  assert.ok(engine.checkCommand(state, persuade, content).isAllowed);
  state.factions[0]!.power = 20;
  assert.ok(engine.checkCommand(state, persuade, content).isAllowed);
  state.factions[0]!.power = 31;
  state.factions[0]!.gold = 89;
  reject(state, persuade);
  state.factions[0]!.gold++;
  const result = engine.applyCommand(state, persuade, content).state;
  assert.equal(result.factions[0]!.gold, 0);
  assert.equal(result.actionPoints, 3);
  assert.equal(result.officers.find(entry => entry.officerId === persuade.captiveId)!.troops, 500);
  assert.equal(engine.listAvailableOfficerIds(result, 'oda').length, 2);
});
