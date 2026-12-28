import { createDungeonEngine } from '../../../source/rules/dungeon/dungeon-engine.ts';
import { duelEngine } from '../../../source/rules/duel/duel-engine.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { StrategyCommand, StrategyState } from '../../../source/contracts/strategy.ts';
import type { DungeonRunState } from '../../../source/contracts/adventure.ts';
import { battleFor, content, engine, officerId, start, end, gather, march } from './support.ts';

const explore = { kind: 'explore', officerId, provinceId: 'owari' } as const;
const enter = { kind: 'enter-dungeon', dungeonId: 'abandoned-mine', officerIds: [officerId] } satisfies StrategyCommand;
const interact = { kind: 'interact', officerId } as const;
const equip = { kind: 'equip', officerId, itemId: 'fine-sword' } as const;
const remove = { kind: 'unequip', officerId, slot: 'single' } as const;
const toggle = { kind: 'set-permit-enabled', officerId, isEnabled: false } as const;
const buy = { kind: 'buy-item', itemId: 'strategy-book', currency: 'gold' } as const;
const use = { kind: 'use-item', officerId, itemId: buy.itemId, ability: 'attack' } as const;
const apply = (state: StrategyState, command: StrategyCommand) => engine.applyCommand(state, command, content).state;
function reject(state: StrategyState, ...commands: StrategyCommand[]) {
  for (const command of commands) {
    assert.equal(engine.checkCommand(state, command, content).isAllowed, false, JSON.stringify(command));
    assert.throws(() => apply(state, command), /[一-龥]/u);
  }
}

test('探索、零兵力入迷宮、戰敗耗藥及首次通關', () => {
  const state = start();
  state.randomState = 7;
  reject(state, enter, { ...explore, provinceId: 'mino' });
  const found = apply(state, explore);
  assert.deepEqual(found.knownDungeonIds, [enter.dungeonId]);
  reject(found, explore, enter);
  found.officers[0]!.hasActed = false;
  found.officers[0]!.troops = 0;
  found.inventory.push({ itemId: 'healing-salve', count: 1 });
  reject(found, { ...enter, officerIds: [] }, { ...enter, officerIds: [officerId, officerId] },
    { ...enter, officerIds: ['missing'] }, { ...enter, officerIds: ['a','b','c','d'] });
  const pending = apply(found, enter);
  const setup = engine.createDungeonSetup(pending, content);
  assert.deepEqual(setup.healingItems, found.inventory);
  assert.equal(setup.fighters[0]?.health, 120);
  const run: DungeonRunState = { ...setup, randomState: setup.seed, phase: 'finished', result: 'defeated',
    usedItems: setup.healingItems, floorIndex: 0, roomIndex: null, loot: [], defeatedEnemyIds: [], duel: null };
  for (const invalid of [{ phase: 'duel' as const }, { result: null }, { dungeonId: 'missing' },
    { fighters: [] }, { usedItems: [...run.usedItems, ...run.usedItems] }]) {
    assert.throws(() => engine.finishDungeon(pending, { ...run, ...invalid }, content));
  }
  assert.deepEqual(engine.finishDungeon(pending, run, content).state.inventory, []);
  const enemies = content.adventure!.duelEnemies;
  const reward = (ids: string[]) => ids.reduce((sum, id) => {
    const { health, attack } = enemies.find(entry => entry.id === id)!;
    return sum + Math.max(1, Math.round(health * attack / content.adventure!.settings.dungeonStrengthPerExperience));
  }, 0);
  const experience = (result: DungeonRunState['result'], defeatedEnemyIds: string[]) =>
    engine.finishDungeon(pending, { ...run, result, defeatedEnemyIds }, content).state.officers[0]!.experience;
  const before = pending.officers[0]!.experience;
  const weak = enemies[0]!.id;
  for (const result of ['left','defeated','cleared'] as const) {
    assert.equal(experience(result, []), before);
    assert.equal(experience(result, [weak]), before + reward([weak]));
    assert.equal(experience(result, [weak, weak]), before + 2 * reward([weak]));
  }
  assert.throws(() => experience('left', ['missing']));
  run.result = 'cleared';
  run.loot = [{ itemId: 'spirit-stone', count: 3 }];
  const cleared = engine.finishDungeon(pending, run, content).state;
  assert.deepEqual(cleared.inventory, run.loot);
  assert.equal(cleared.officers[0]!.familiarity, content.adventure!.settings.dungeonFamiliarity);
  assert.deepEqual(engine.listDelegableDungeonIds(found, content), []);
  assert.deepEqual(engine.listDelegableDungeonIds(cleared, content), [enter.dungeonId]);
  assert.deepEqual(engine.listDelegableDungeonIds({ ...cleared, provinces: [] }, content), []);
  assert.equal(cleared.officers[0]?.level, 2);
  assert.notEqual(cleared.randomState, pending.randomState);
  pending.clearedDungeonIds = cleared.clearedDungeonIds;
  assert.equal(engine.finishDungeon(pending, run, content).state.officers[0]?.level, 1);
});

test('消耗品、購買、換裝、永久裝備與能力上限', () => {
  const state = start();
  reject(state, equip, remove, toggle, use, { ...buy, currency: 'spirit-stone' });
  const bought = apply(state, buy);
  reject(bought, buy, { ...use, ability: null }, { ...use, officerId: null }, { ...equip, itemId: buy.itemId });
  const raised = apply(bought, use);
  assert.equal(raised.officers[0]!.abilities.attack, 8);
  raised.inventory = content.adventure!.items.map(item => ({ itemId: item.id, count: 2 }));
  raised.actionPoints = 0;
  reject(raised, explore, interact, enter, { ...equip, itemId: 'cavalry-permit' },
    { ...use, itemId: 'healing-salve', ability: null }, { ...use, itemId: 'ration-pills', ability: null });
  const equipped = apply(raised, equip);
  assert.equal(engine.calculateAbilities(equipped.officers[0]!, content).attack, 9);
  const bare = apply(equipped, remove);
  assert.deepEqual(bare.inventory, raised.inventory);
  assert.equal(engine.calculateAbilities(bare.officers[0]!, content).attack, 8);
  const locked = apply(equipped, { ...equip, itemId: 'ogre-mask' });
  assert.equal(engine.calculateAbilities(locked.officers[0]!, content).attack, 9);
  reject(locked, equip, remove);
  const twice = apply(raised, use);
  reject(twice, use, { ...use, ability: 'defense' });
  twice.officers[0]!.troops = 0;
  assert.equal(apply(twice, { ...use, itemId: 'ration-pills', ability: null }).officers[0]!.troops, 1000);
  assert.equal(apply(twice, { ...use, itemId: 'banquet', ability: null, officerId: null }).officers[0]!.familiarity, 5);
});

test('休息與已行動可互動，選項只能記錄一次，熟悉度達上限解鎖所有獎勵', () => {
  const state = start();
  const entry = state.officers[0]!;
  Object.assign(entry, { familiarity: 20, hasActed: true, availableFromTurn: 3 });
  const step = engine.applyCommand(state, interact, content);
  const offer = step.events.find(event => event.kind === 'choice-offered')!;
  const choice = { kind: 'record-choice', eventId: offer.eventId, choiceId: offer.choices[0]!.id } as const;
  reject(state, choice);
  reject(step.state, interact, { ...choice, choiceId: 'missing' });
  step.state.phase = 'battle';
  const chosen = apply(step.state, choice);
  reject(chosen, choice, interact, explore, enter, use, equip, remove, toggle, buy);
  chosen.phase = 'player-actions';
  chosen.turn++;
  chosen.officers[0]!.familiarity = 95;
  const full = apply(chosen, interact);
  assert.equal(full.unlockedPictureIds.length, 3);
  assert.deepEqual(full.officers[0]?.learnedSkillIds, ['demon-king-command']);
  assert.equal(full.officers[0]?.troopLimit, 1300);
  assert.equal(full.officers[0]?.familiarity, 100);
  full.turn++;
  reject(full, interact);
  entry.status = 'captive';
  reject(state, interact);
});

test('許可證只在符合條件且有可用敵軍時觸發', () => {
  const state = start();
  state.inventory = [{ itemId: 'spirit-stone', count: 5 }];
  const itemId = 'gunner-permit';
  const armed = apply(apply(state, { ...buy, itemId, currency: 'spirit-stone' }), { ...equip, itemId });
  const trigger = (data: StrategyState) => engine.applyCommand(data, end, content).events.find(event => event.kind === 'permit-triggered');
  assert.equal(trigger(armed), undefined);
  armed.officers[0]!.troops = 1100;
  assert.equal(trigger(armed)?.ownTroopsLost, 110);
  assert.equal(trigger(apply(armed, toggle)), undefined);
  for (const change of [{ hasActed: true }, { availableFromTurn: 2 }, { troopTypeId: 'ashigaru' }, { status: 'captive' }]) {
    const changed = structuredClone(armed);
    Object.assign(changed.officers[0]!, change);
    assert.equal(trigger(changed), undefined);
  }
  for (const entry of armed.officers) if (entry.factionId !== 'oda') entry.troops = 0;
  assert.equal(trigger(armed), undefined);
});

test('探索依序取得發現，失敗和找完後分別取得補償', () => {
  const data = structuredClone(content);
  const settings = data.adventure!.settings;
  settings.explorationBaseChance = 0;
  settings.explorationChancePerAbility = 0;
  let state = start();
  assert.equal(engine.calculateExplorationChance(state.officers[0]!, data), 0);
  const failure = engine.applyCommand(state, explore, data);
  assert.equal(failure.events[0]?.kind, 'exploration-failed');
  assert.equal(failure.state.officers[0]!.experience, data.campaign!.settings.civilExperience);
  assert.equal(failure.state.factions[0]?.gold, 550);
  assert.deepEqual(failure.state.discoveryProgress, []);
  settings.explorationChancePerAbility = 1;
  assert.equal(engine.calculateExplorationChance(state.officers[0]!, data), 1);
  for (const kind of ['dungeon-discovered', 'items-gained', 'gold-gained', 'gold-gained']) {
    state.officers[0]!.hasActed = false;
    const result = engine.applyCommand(state, explore, data);
    assert.equal(result.events[0]?.kind, kind);
    state = result.state;
  }
  assert.equal(state.actionPoints, 0);
  assert.equal(state.discoveryProgress[0]?.foundCount, 3);
  assert.equal(state.factions[0]?.gold, 950);
  assert.deepEqual(state.inventory, [{ itemId: 'healing-salve', count: 2 }]);
});

test('缺少冒險仍可進行戰略與記錄選項，遊戲結束後禁止選擇', () => {
  const data = { ...content, adventure: null };
  const state = engine.createCampaign(data, 7).state;
  assert.ok(engine.applyCommand(state, end, data).state.turn > 1);
  for (const command of [explore, interact, enter, equip, remove, buy, toggle, use]) {
    assert.throws(() => engine.applyCommand(state, command, data), /冒險/);
  }
  const eventId = 'nobunaga-acquaintance';
  state.finishedEventIds.push(eventId);
  const choice = { kind: 'record-choice', eventId, choiceId: 'open-roads' } as const;
  assert.equal(engine.applyCommand(state, choice, data).state.storyChoices.length, 1);
  state.phase = 'finished';
  reject(state, choice);
});

test('指令拒絕非我方目標、非法用途、缺少貨幣、休息和失去迷宮領國', () => {
  const state = start();
  const enemy = 'azai-nagamasa';
  reject(state, { ...buy, itemId: 'missing' }, { ...buy, itemId: equip.itemId, currency: 'spirit-stone' },
    { ...remove, slot: 'special' }, { ...interact, officerId: enemy });
  state.inventory = content.adventure!.items.map(item => ({ itemId: item.id, count: 1 }));
  reject(state, { ...equip, officerId: enemy }, { ...remove, officerId: enemy }, { ...toggle, officerId: enemy },
    { ...use, officerId: enemy }, { ...use, itemId: 'banquet', ability: null }, { ...use, itemId: 'fine-sword' });
  state.knownDungeonIds = [enter.dungeonId, 'fox-shrine'];
  reject(state, { ...enter, dungeonId: 'fox-shrine' }, { ...enter, officerIds: [enemy] });
  state.officers[0]!.availableFromTurn = 2;
  reject(state, enter, explore);
  assert.throws(() => engine.createDungeonSetup(state, content));
  const armed = apply(state, { ...equip, itemId: 'gunner-permit' });
  const replaced = apply(armed, { ...equip, itemId: 'war-fan' });
  assert.ok(replaced.inventory.some(stack => stack.itemId === 'gunner-permit'));
  const bare = apply(replaced, { ...remove, slot: 'special' });
  assert.equal(bare.officers[0]!.equipment.specialItemId, null);
  reject(bare, toggle);
});

test('全軍加成各算一次，裝備影響戰力、合戰和迷宮，軍略書與裝備不增加負擔', () => {
  let state = start();
  const leader = state.officers[0]!;
  const cost = engine.calculateOfficerCost(leader, content);
  const summary = engine.summarizeFaction(state, 'oda', content);
  state.inventory = content.adventure!.items.map(item => ({ itemId: item.id, count: 2 }));
  state = apply(apply(state, use), equip);
  assert.equal(engine.calculateOfficerCost(state.officers[0]!, content), cost);
  assert.ok(engine.summarizeFaction(state, 'oda', content).strength > summary.strength);
  state.knownDungeonIds = [enter.dungeonId];
  assert.equal(engine.createDungeonSetup(apply(state, enter), content).fighters[0]?.attack, 30);
  for (const entry of state.officers.slice(0, 2)) {
    state = apply(state, { ...equip, officerId: entry.officerId, itemId: 'treasure-bowl' });
  }
  assert.equal(engine.summarizeFaction(state, 'oda', content).expectedIncome, 275);
  for (const entry of state.officers.slice(0, 2)) {
    state = apply(state, { ...equip, officerId: entry.officerId, itemId: 'war-fan' });
  }
  state.officers[0]!.familiarity = 23;
  const pending = march(state);
  const placements = engine.suggestPlacements(pending, 'attacker', content);
  assert.equal(engine.createBattleSetup(pending, placements, content).attacker[0]?.abilities.attack, 9);
  const battle = battleFor(pending);
  battle.outcome = { winner: 'attacker', reason: 'all-routed' };
  for (const unit of battle.units) if (unit.side === 'defender') unit.troops = 0;
  const victory = engine.finishBattle(pending, battle, content);
  assert.equal(victory.state.officers[0]?.experience, 20);
  assert.equal(victory.state.officers[0]?.familiarity, 26);
  assert.equal(victory.state.officers[1]?.familiarity, 0);
  assert.ok(victory.events.some(event => event.kind === 'choice-offered'));
});

test('選項觸發後續事件、對話背景與道具獎勵，使用道具和離開迷宮也檢查事件', () => {
  const data = structuredClone(content);
  const eventId = 'nobunaga-acquaintance';
  const choiceId = 'open-roads';
  data.campaign!.events.push({ id: 'choice-reward', name: '獎勵', conditions: [{ kind: 'choice-made', eventId, choiceId }],
    results: [{ kind: 'show-dialogue', lines: [], background: 'road.png' },
      { kind: 'gain-item', itemId: 'banquet', count: 1 }] });
  const state = start();
  state.finishedEventIds.push(eventId);
  state.officers[1]!.familiarity = 20;
  const choice = engine.applyCommand(state, { kind: 'record-choice', eventId, choiceId }, data);
  assert.ok(choice.events.some(event => event.kind === 'dialogue-shown' && event.background === 'road.png'));
  assert.deepEqual(choice.state.inventory, [{ itemId: 'banquet', count: 1 }]);
  const after = apply(choice.state, { ...use, itemId: 'banquet', officerId: null, ability: null });
  assert.ok(after.finishedEventIds.includes('hideyoshi-acquaintance'));
  after.knownDungeonIds = [enter.dungeonId];
  const pending = apply(after, enter);
  pending.officers[1]!.familiarity = 60;
  const setup = engine.createDungeonSetup(pending, content);
  const result = engine.finishDungeon(pending, { ...setup, randomState: setup.seed, phase: 'finished', result: 'left',
    usedItems: [], floorIndex: 0, roomIndex: null, loot: [], defeatedEnemyIds: [], duel: null }, content);
  assert.ok(result.state.finishedEventIds.includes('hideyoshi-trust'));
  assert.deepEqual(result.state.clearedDungeonIds, []);
});

test('許可證選相鄰敵城最強的可用敵將，無相鄰敵國不觸發', () => {
  const state = gather(start(), 'azai', 'mino');
  const leader = state.officers[0]!;
  leader.equipment.specialItemId = 'gunner-permit';
  leader.troops = leader.troopLimit = 1109;
  const target = state.officers.find(entry => entry.officerId === 'azai-nagamasa')!;
  target.troops = target.troopLimit = 4001;
  const result = engine.applyCommand(state, end, content);
  assert.deepEqual(result.events[0], { kind: 'permit-triggered', officerId, targetOfficerId: target.officerId,
    targetTroopsLost: 2000, ownTroopsLost: 110 });
  assert.equal(result.state.officers[0]!.level, 2);
  target.availableFromTurn = 9;
  assert.ok(engine.applyCommand(state, end, content).events.some(event =>
    event.kind === 'permit-triggered' && event.targetOfficerId !== target.officerId));
  for (const province of state.provinces) province.factionId = 'oda';
  assert.ok(!engine.applyCommand(state, end, content).events.some(event => event.kind === 'permit-triggered'));
});

test('四項內政由執行者得到經驗', () => {
  const state = start();
  const captive = state.officers[1]!;
  captive.status = 'captive';
  for (const command of [explore, { ...explore, kind: 'search-talent' }, { kind: 'construct', officerId },
    { kind: 'persuade', officerId, captiveId: captive.officerId }] as const) {
    assert.equal(apply(state, command).officers[0]!.experience, content.campaign!.settings.civilExperience);
  }
});

test('鍛鍊扣款並達到滿級，拒絕資源不足、已行動與滿級', () => {
  const state = start();
  const settings = content.campaign!.settings;
  const command = { kind: 'train', officerId } as const;
  const entry = state.officers[0]!;
  entry.level = settings.maximumLevel - 1;
  entry.experience = settings.experiencePerLevel - settings.trainingExperience;
  const step = engine.applyCommand(state, command, content);
  assert.deepEqual(step.events.map(event => event.kind), ['officer-trained','experience-gained','level-gained']);
  assert.equal(step.state.actionPoints, state.actionPoints - 1);
  assert.equal(step.state.factions[0]!.gold, state.factions[0]!.gold - settings.trainingGold);
  assert.ok(step.state.officers[0]!.hasActed);
  step.state.officers[0]!.hasActed = false;
  assert.throws(() => apply(step.state, command), /武將已達等級上限/);
  reject({ ...state, actionPoints: 0 }, command);
  entry.hasActed = true;
  reject(state, command);
  entry.hasActed = false;
  state.factions[0]!.gold = 0;
  reject(state, command);
});

test('跨過一或兩個門檻，劇情不重複學習', () => {
  const data = structuredClone(content);
  const skills = data.adventure!.personalSkills.slice(2, 4);
  data.characters[0]!.personalSkills = skills.map((skill, index) =>
    ({ personalSkillId: skill.id, familiarity: index + 1 })).reverse();
  const event = data.campaign!.events[0]!;
  event.id = 'learn-twice';
  event.conditions = [];
  event.results = Array(2).fill({ kind: 'learn-skill', characterId: officerId, personalSkillId: 'demon-king-command' });
  for (const count of [1, 2]) {
    data.adventure!.settings.interactionFamiliarity = count;
    const step = engine.applyCommand(start(), interact, data);
    assert.equal(step.events.filter(entry => entry.kind === 'skill-unlocked').length, count);
    assert.equal(step.events.filter(entry => entry.kind === 'skill-learned').length, 1);
    assert.deepEqual(engine.listPersonalSkills(step.state.officers[0]!, data).map(entry => entry.requiredFamiliarity), [1,2,0]);
  }
});

test('委任和手動走同一路線的結算、經驗與行動點數相同', () => {
  const data = structuredClone(content);
  const dungeon = data.adventure!.dungeons.find(entry => entry.id === enter.dungeonId)!;
  dungeon.floors = [{ rooms: [{ kind: 'treasure', name: '寶箱', loot: [
    { itemId: 'spirit-stone', count: 1, chance: 1 },
  ] }] }];
  const state = start();
  state.clearedDungeonIds = [enter.dungeonId];
  assert.deepEqual(engine.listDelegableDungeonIds(state, data), []);
  state.knownDungeonIds = [enter.dungeonId];
  const pending = engine.applyCommand(state, enter, data).state;
  const dungeonEngine = createDungeonEngine(duelEngine);
  const run = dungeonEngine.startRun(engine.createDungeonSetup(pending, data), data);
  const manual = dungeonEngine.applyCommand(run, { kind: 'enter-room', roomIndex: 0 }, data);
  const automatic = dungeonEngine.runAutomatically(run, data);
  assert.deepEqual(automatic, manual);
  const finished = engine.finishDungeon(pending, automatic.state, data);
  assert.deepEqual(finished, engine.finishDungeon(pending, manual.state, data));
  assert.equal(finished.state.actionPoints, state.actionPoints - 1);
  assert.equal(finished.state.officers[0]!.experience, 0);
  assert.deepEqual(finished.state.inventory, [{ itemId: 'spirit-stone', count: 1 }]);
});

test('迷宮只帶已解鎖技能，忽略重複和不存在的技能，無名武將沒有技能', () => {
  const data = structuredClone(content);
  const state = start();
  state.knownDungeonIds = [enter.dungeonId];
  const pending = apply(state, enter);
  const entry = pending.officers[0]!;
  const skills = data.characters[0]!.personalSkills;
  skills.push({ personalSkillId: data.adventure!.personalSkills[2]!.id, familiarity: 30 });
  entry.learnedSkillIds = ['missing', 'demon-king-command', 'demon-king-command'];
  const setup = engine.createDungeonSetup(pending, data);
  assert.deepEqual(setup.fighters[0]!.skills.map(skill => skill.id), ['triple-volley', 'demon-king-command']);
  assert.deepEqual(engine.listPersonalSkills({ ...entry, isAnonymous: true }, data), []);
});
