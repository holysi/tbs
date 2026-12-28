import assert from 'node:assert/strict';
import test from 'node:test';
import type { StrategyState } from '../../../source/contracts/strategy.ts';
import { battleFor, content, end, engine, gather, march, start } from './support.ts';

const enemyId = 'imagawa';

function peaceful() {
  const data = structuredClone(content);
  const { settings } = data.campaign!;
  Object.assign(settings, { enemyFirstAttackTurn: 99, enemyMaximumOfficers: 1, baseActionPoints: 2,
    maximumActionPoints: 2, enemyTroopBonusShare: 0, enemyGoldReserveShare: 0, enemyPowerTargetShare: 1 });
  return { data, settings };
}

function serving(state: StrategyState, factionId = enemyId) {
  return state.officers.filter(entry => entry.factionId === factionId && entry.status === 'serving');
}

function treasury(state: StrategyState, factionId = enemyId) {
  return state.factions.find(entry => entry.factionId === factionId)!;
}

test('敵方依行動點鍛鍊、付費並領取收入，經驗與升級不出現在紀錄', () => {
  const { data, settings } = peaceful();
  const state = engine.createCampaign(data, 7).state;
  Object.assign(treasury(state), { gold: 1000, power: 1000 });
  settings.trainingExperience = 100;
  const result = engine.applyCommand(state, end, data);
  assert.deepEqual(serving(result.state).map(entry => entry.level).sort(), [1, 1, 2, 2].slice(-serving(state).length));
  const income = engine.summarizeFaction(result.state, enemyId, data).expectedIncome;
  assert.equal(treasury(result.state).gold, 1000 - 2 * settings.trainingGold + income);
  assert.ok(!result.events.some(event => event.kind === 'experience-gained' || event.kind === 'level-gained'));
});

test('養兵負擔超過國力時改為建設，沒有金錢時停止', () => {
  const { data } = peaceful();
  const state = engine.createCampaign(data, 7).state;
  Object.assign(treasury(state), { gold: 1000, power: 0 });
  const built = engine.applyCommand(state, end, data);
  assert.ok(treasury(built.state).power > 0);
  assert.ok(built.events.some(event => event.kind === 'power-increased' && event.factionId === enemyId));
  treasury(state).gold = 0;
  const poor = engine.applyCommand(state, end, data).state;
  assert.equal(treasury(poor).power, 0);
  assert.ok(serving(poor).every(entry => entry.level === 1 && entry.experience === 0));
});

test('敵方補兵要付費，錢不夠時只補一部分', () => {
  const { data, settings } = peaceful();
  const state = engine.createCampaign(data, 7).state;
  const [first] = serving(state);
  first!.troops = 0;
  for (const entry of state.provinces) entry.reserves = 0;
  treasury(state).gold = settings.replenishGoldPerPurchase * 2;
  const step = engine.applyCommand(state, end, data);
  const troops = settings.replenishTroopsPerPurchase * 2;
  assert.equal(step.state.officers.find(entry => entry.officerId === first!.officerId)!.troops, troops);
  assert.ok(step.events.some(event => event.kind === 'troops-replenished' && event.factionId === enemyId &&
    event.troops === troops && event.gold === settings.replenishGoldPerPurchase * 2));
});

test('敵方登用自己領國的在野武將，達到人數上限後停止，不顯示玩家的登用成功', () => {
  const { data, settings } = peaceful();
  settings.talentBaseChance = 1;
  const state = engine.createCampaign(data, 7).state;
  const provinceId = state.provinces.find(entry => entry.factionId === enemyId)!.provinceId;
  const talent = state.officers.find(entry => entry.status === 'free')!;
  Object.assign(talent, { locationProvinceId: provinceId, isRoaming: false });
  settings.enemyMaximumOfficers = serving(state).length;
  assert.equal(serving(engine.applyCommand(state, end, data).state).length, serving(state).length);
  settings.enemyMaximumOfficers++;
  const step = engine.applyCommand(state, end, data);
  assert.equal(serving(step.state).length, serving(state).length + 1);
  assert.ok(step.events.some(event => event.kind === 'officer-joined' && event.factionId === enemyId));
  assert.ok(!step.events.some(event => event.kind === 'talent-recruited'));
});

test('敵將參戰得到經驗值，被俘虜的不得', () => {
  const state = march(gather(start(), 'azai', 'mino'));
  const data = structuredClone(content);
  const { settings } = data.campaign!;
  Object.assign(settings, { captureChance: 1, sortieExperience: 30, victoryExperience: 40 });
  const battle = battleFor(state);
  const defenderIds = battle.units.filter(unit => unit.side === 'defender').map(unit => unit.unitId);
  battle.outcome = { winner: 'defender', reason: 'remaining-troops' };
  const held = engine.finishBattle(state, battle, data).state;
  assert.ok(defenderIds.every(id => held.officers.find(entry => entry.officerId === id)!.experience === 70));
  battle.outcome = { winner: 'attacker', reason: 'all-routed' };
  for (const unit of battle.units) if (unit.unitId === defenderIds[0]) unit.troops = 0;
  const lost = engine.finishBattle(state, battle, data).state;
  const experience = (id: string) => lost.officers.find(entry => entry.officerId === id)!.experience;
  assert.equal(experience(defenderIds[0]!), 0);
  assert.equal(experience(defenderIds[1]!), 30);
});

test('敵方國力足夠但金錢低於補兵金時存錢，不鍛鍊', () => {
  const { data, settings } = peaceful();
  settings.enemyGoldReserveShare = 1;
  const state = engine.createCampaign(data, 7).state;
  Object.assign(treasury(state), { gold: settings.trainingGold * 2, power: 1000 });
  const saved = engine.applyCommand(state, end, data).state;
  assert.equal(treasury(saved).gold, settings.trainingGold * 2 + engine.summarizeFaction(saved, enemyId, data).expectedIncome);
  assert.ok(serving(saved).every(entry => entry.level === 1 && entry.experience === 0));
});

test('敵方國力低於目標時先建設，不受補兵金限制', () => {
  const { data, settings } = peaceful();
  settings.enemyGoldReserveShare = 1;
  settings.enemyPowerTargetShare = 100;
  const state = engine.createCampaign(data, 7).state;
  Object.assign(treasury(state), { gold: settings.constructionGold, power: 100 });
  assert.ok(treasury(engine.applyCommand(state, end, data).state).power > 100);
});

test('敵方缺補兵金或主力兵力不足時不進攻，條件足夠時進攻', () => {
  const { data, settings } = peaceful();
  Object.assign(settings, { enemyFirstAttackTurn: 1, enemyAttackStrengthShare: 100, enemyGoldReserveShare: 1, enemyMarchTroopShare: 1 });
  function isAttacking(gold: number, change: (state: StrategyState) => void = () => {}) {
    const state = gather(engine.createCampaign(data, 7).state, enemyId, 'mikawa');
    treasury(state).gold = gold;
    for (const entry of state.factions) if (entry.factionId !== enemyId) entry.gold = 0;
    change(state);
    return engine.applyCommand(state, end, data).events.some(event =>
      event.kind === 'attack-declared' && event.attackerFactionId === enemyId);
  }
  assert.equal(isAttacking(100000), true);
  assert.equal(isAttacking(0), false);
  assert.equal(isAttacking(100000, state => {
    for (const entry of serving(state)) entry.troops = 1;
    for (const entry of state.provinces) entry.reserves = 0;
    settings.replenishGoldPerPurchase = 1000000;
  }), false);
});
