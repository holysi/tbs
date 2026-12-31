import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { loadContent } from '../../../source/content/load-content.ts';
import type { ScenarioGoals } from '../../../source/contracts/strategy.ts';
import { attack, battleFor, content, end, engine, gather, march, officerId, own, send, start } from './support.ts';

const otherId = 'maeda-toshiie';

function withGoals(goals: Partial<ScenarioGoals>, captureChance = 1) {
  const data = structuredClone(content);
  data.campaign!.scenario.goals = { provinceIds: [], protectedOfficerIds: [], ...goals };
  data.campaign!.settings.captureChance = captureChance;
  return data;
}

function fight(data: typeof content, reason: 'all-routed' | 'retreat' = 'all-routed') {
  const command = { ...attack, teams: [[officerId, otherId]] };
  const state = march(gather(start(), 'azai', 'mino'), data, command);
  const battle = battleFor(state, data);
  battle.outcome = { winner: 'defender', reason };
  for (const unit of battle.units) if (unit.side === 'attacker') unit.troops = 0;
  return engine.finishBattle(state, battle, data);
}

function takeUndefended(data: typeof content, ownedIds: string[], provinceId: string) {
  const state = start();
  for (const id of ownedIds) own(state, id);
  for (const officer of state.officers) {
    if (officer.factionId !== 'oda' && officer.locationProvinceId === provinceId) officer.troops = 0;
  }
  state.provinces.find(entry => entry.provinceId === provinceId)!.reserves = 0;
  data.campaign!.settings.baseMilitia = 0;
  data.campaign!.settings.militiaPerPath = 0;
  return engine.applyCommand(state, { ...attack, provinceId }, data);
}

test('佔領全部指定領國後獲勝，少一國則繼續', () => {
  const goals = { provinceIds: ['mino', 'mikawa'] };
  assert.equal(takeUndefended(withGoals(goals), [], 'mino').state.outcome, null);
  assert.deepEqual(takeUndefended(withGoals(goals), ['mikawa'], 'mino').state.outcome,
    { result: 'victory', reason: 'goal-reached' });
});

test('沒有指定領國時仍需佔領全部領國', () => {
  assert.equal(takeUndefended(withGoals({}), ['mikawa'], 'mino').state.outcome, null);
  assert.equal(takeUndefended(structuredClone(content), ['mikawa'], 'mino').state.outcome, null);
});

test('指定武將敗退時可能被俘，被俘後立即失敗', () => {
  const { state, events } = fight(withGoals({ protectedOfficerIds: [officerId] }));
  assert.deepEqual(state.outcome, { result: 'defeat', reason: 'officer-captured' });
  assert.equal(state.phase, 'finished');
  assert.equal(state.pendingBattle, null);
  assert.equal(state.officers.find(entry => entry.officerId === officerId)!.status, 'captive');
  assert.equal(state.officers.find(entry => entry.officerId === otherId)!.status, 'serving');
  assert.deepEqual(events.filter(event => event.kind === 'officer-captured' || event.kind === 'campaign-ended').map(event => event.kind),
    ['officer-captured', 'campaign-ended']);
  assert.throws(() => engine.applyCommand(state, end, content));
});

test('主動撤退、機率未中或沒有指定時不會被俘', () => {
  assert.equal(fight(withGoals({ protectedOfficerIds: [officerId] }), 'retreat').state.outcome, null);
  assert.equal(fight(withGoals({ protectedOfficerIds: [officerId] }, 0)).state.outcome, null);
  const plain = fight(withGoals({})).state;
  assert.equal(plain.outcome, null);
  assert.ok(plain.officers.every(entry => entry.status !== 'captive'));
});

test('沒有指定武將時，亂數與結果和原本相同', () => {
  const original = structuredClone(content);
  original.campaign!.settings.captureChance = 1;
  assert.deepEqual(fight(withGoals({})), fight(original));
});

test('最後據點失守時指定武將同時被俘，固定以被俘作為失敗原因', () => {
  const data = withGoals({ protectedOfficerIds: [officerId] });
  data.campaign!.settings.baseMilitia = 0;
  data.campaign!.settings.militiaPerPath = 0;
  const state = start();
  state.turn = 3;
  gather(state, 'imagawa', 'mikawa');
  for (const officer of state.officers) if (officer.factionId === 'oda') officer.troops = 1;
  const waiting = engine.applyCommand(state, end, data).state;
  const officerIds = engine.listAvailableOfficerIds(state, 'oda');
  waiting.provinces.find(entry => entry.provinceId === 'owari')!.reserves = 0;
  const chosen = engine.applyCommand(waiting, { kind: 'choose-defenders', teams: [officerIds] }, data).state;
  const defending = engine.applyCommand(chosen, send, data).state;
  const battle = battleFor(defending, data);
  battle.outcome = { winner: 'attacker', reason: 'all-routed' };
  for (const unit of battle.units) if (unit.side === 'defender') unit.troops = 0;
  assert.deepEqual(engine.finishBattle(defending, battle, data).state.outcome,
    { result: 'defeat', reason: 'officer-captured' });
});

async function loadGoals(goals: unknown) {
  return loadContent(async path => {
    const text = await readFile('content/sengoku/' + path, 'utf8');
    return path === 'scenario.json' ? JSON.stringify({ ...JSON.parse(text), goals }) : text;
  });
}

test('載入時檢查指定的領國與武將', async () => {
  const valid = await loadGoals({ provinceIds: ['mino'], protectedOfficerIds: [officerId] });
  assert.deepEqual(valid.problems, []);
  assert.deepEqual(valid.content!.campaign!.scenario.goals, { provinceIds: ['mino'], protectedOfficerIds: [officerId] });
  for (const [goals, field] of [
    [{ provinceIds: ['missing'], protectedOfficerIds: [] }, 'goals.provinceIds.1'],
    [{ provinceIds: ['mino', 'mino'], protectedOfficerIds: [] }, 'goals.provinceIds.2'],
    [{ provinceIds: ['owari'], protectedOfficerIds: [] }, 'goals.provinceIds'],
    [{ provinceIds: [], protectedOfficerIds: ['missing'] }, 'goals.protectedOfficerIds.1'],
    [{ provinceIds: [], protectedOfficerIds: ['takeda-shingen'] }, 'goals.protectedOfficerIds.1'],
    [{ provinceIds: 'mino', protectedOfficerIds: [] }, 'goals.provinceIds'],
  ] as const) {
    const { content: loaded, problems } = await loadGoals(goals);
    assert.equal(loaded!.campaign, null);
    assert.ok(problems.some(problem => problem.file === 'scenario.json' && problem.field === field), field);
  }
});
