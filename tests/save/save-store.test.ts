import { battleEngine } from '../../source/rules/battle/battle-engine.ts';
import { createStrategyEngine } from '../../source/rules/strategy/strategy-engine.ts';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { loadContent } from '../../source/content/load-content.ts';
import type { StrategyCommand, StrategyState } from '../../source/contracts/strategy.ts';
import { createCampaign } from '../../source/rules/strategy/create-campaign.ts';
import { distributeOfficers } from '../../source/rules/strategy/stationing.ts';
import { reserveLimit } from '../../source/rules/strategy/provinces.ts';
import { encode } from '../../source/save/save-format.ts';
import { createSaveStore } from '../../source/save/save-store.ts';

const { content } = await loadContent(path => readFile('content/sengoku/' + path, 'utf8'));
assert.ok(content?.campaign);
const { scenario } = content.campaign;
const engine = createStrategyEngine(battleEngine);
const state: StrategyState = {
  scoutedProvinces: [], scenarioId: scenario.id, turn: 2, phase: 'player-actions', randomState: 12345, actionPoints: 3,
  factions: scenario.startingFactions.map(({ factionId, power, gold, provinceIds }) =>
    ({ factionId, power, gold, isDefeated: false, capitalProvinceId: provinceIds[0]! })),
  provinces: scenario.startingFactions.flatMap(({ factionId, provinceIds }) =>
    provinceIds.map(provinceId => ({ provinceId, factionId,
      reserves: Math.floor(reserveLimit(provinceId, content!) * content!.campaign!.settings.startingReserveShare) }))),
  officers: content.characters.map(character => {
    const factionId = scenario.startingFactions.find(entry => entry.characterIds.includes(character.id))?.factionId ?? '';
    return {
      locationProvinceId: '', destinationProvinceId: '', isRoaming: false,
      officerId: character.id, name: character.name, factionId, originalFactionId: factionId,
      status: factionId ? 'serving' : 'absent', troopTypeId: character.troopTypeId, abilities: character.abilities, strategy: character.strategy,
      growthAbilities: character.growthAbilities, level: 1, experience: 0, troops: 500, troopLimit: engine.calculateTroopLimit(character.leadership, 1, content!),
      learnedSkillIds: [], familiarity: 0, lastInteractionTurn: 0, abilityItemUses: 0,
      equipment: { singleItemId: null, specialItemId: null, isPermitEnabled: true },
      hasActed: false, isAnonymous: false, availableFromTurn: 1,
    };
  }),
  pendingDungeon: null, inventory: [], discoveryProgress: [], knownDungeonIds: [], clearedDungeonIds: [],
  storyChoices: [], unlockedPictureIds: [],
  finishedEventIds: [], waitingEnemyFactionIds: [], pendingBattle: null, outcome: null, siegesThisTurn: 0, pendingRetreat: null,
};
for (const { factionId } of scenario.startingFactions) distributeOfficers(state, factionId, content);
function nextCommand(current: StrategyState): StrategyCommand {
  if (current.phase === 'choosing-defenders') return { kind: 'abandon-province' };
  if (current.phase === 'choosing-team') {
    return { kind: 'send-team', teamIndex: engine.viewSiege(current, content!).ownTeams.findIndex(team => team.isNext), isDelegated: true };
  }
  if (current.phase === 'choosing-retreat') return { kind: 'retreat', choices: engine.suggestRetreat(current, content!) };
  return { kind: 'end-turn' };
}
const slot = 'manual-1';
function setup() {
  const files = new Map<string, string>();
  let step = 0;
  let failure = 0;
  function check() {
    if (++step === failure) throw new Error('儲存空間不足');
  }
  const store = createSaveStore({
    read(name) { check(); return files.get(name) ?? null; },
    write(name, text) { check(); files.set(name, text); },
    remove(name) { check(); files.delete(name); },
  }, () => String(step));
  const initial = store.save(slot, state, '  備註  ', content!);
  assert.ok(initial.isSaved, JSON.stringify(initial));
  const key = [...files.keys()][0]!;
  return { store, files, key, fail(index: number) { failure = index; step = 0; } };
}

test('欄位順序、摘要、完整狀態、備註上限、匯出匯入及刪除', () => {
  const { store } = setup();
  assert.deepEqual(store.listSlots(content!).map(entry => entry.slotId),
    ['automatic', 'quick', ...Array.from({ length: 10 }, (_, index) => 'manual-' + (index + 1))]);
  const loaded = store.load(slot, content!);
  assert.ok(loaded.isLoaded && !loaded.isBackup);
  assert.deepEqual(loaded.state, state);
  assert.equal(loaded.summary.note, '備註');
  assert.equal(loaded.summary.provinceCount, 1);
  const text = store.exportText(slot, content!)!;
  assert.deepEqual(store.importText('automatic', text, content!),
    { isSaved:true, summary:{ ...loaded.summary, slotId: 'automatic' }});
  assert.equal(store.exportText('automatic', content!), text);
  const saved = store.save(slot, state, '字'.repeat(61), content!);
  assert.ok(saved.isSaved && saved.summary.note.length === 60);
  store.remove(slot, content!);
  assert.equal(store.listSlots(content!).find(entry => entry.slotId === slot)?.status, 'empty');
  assert.equal(store.save('manual-11', state, '', content!).isSaved, false);
});

test('暫存寫入、讀回、讀取舊檔、備份、正式寫入和清理失敗仍能讀檔', () => {
  for (let index = 1; index <= 6; index++) {
    const { store, fail } = setup();
    fail(index);
    const result = store.save(slot, { ...state, turn: 3 }, '', content!);
    assert.ok(!result.isSaved && result.reason);
    const loaded = store.load(slot, content!);
    assert.ok(loaded.isLoaded);
    assert.equal(loaded.state.turn, index === 6 ? 3 : 2);
  }
});

test('竄改數字、錯誤格式、內容包或引用不符時拒絕，正式檔損壞改讀備份', () => {
  const { store, files, key } = setup();
  const text = store.exportText(slot, content!)!;
  for (const invalid of ['{', text.replace('12345', '12346')]) {
    assert.equal(store.importText(slot, invalid, content!).isSaved, false);
  }
  for (const changed of [{ id: 'other' }, { formatVersion: 2 }, { troopTypes: [] }, { factions: [] },
    { campaign:{ ...content!.campaign!, scenario:{ ...scenario, provinces: [] }}}]) {
    assert.equal(store.load(slot, { ...content!, ...changed }).isLoaded, false);
  }
  assert.ok(store.save(slot, { ...state, turn: 3 }, '', content!).isSaved);
  files.set(key, text.replace('12345', '12346'));
  const loaded = store.load(slot, content!);
  assert.ok(loaded.isLoaded && loaded.isBackup);
  assert.deepEqual(loaded.state, state);
});

test('無戰略內容、狀態欄位缺失或巢狀型別不符時不覆寫', () => {
  const { store } = setup();
  const missing = { ...content!, campaign:null };
  assert.equal(store.load(slot, missing).isLoaded, false);
  assert.equal(store.save(slot, state, '', missing).isSaved, false);
  assert.equal(store.importText(slot, '{}', missing).isSaved, false);
  for (const field of Object.keys(state)) {
    assert.equal(store.save(slot, { ...state, [field]:undefined }, '', content!).isSaved, false);
  }
  for (const field of Object.keys(state.officers[0]!)) {
    assert.equal(store.save(slot, { ...state, officers: [{ ...state.officers[0]!, [field]:null }] }, '', content!).isSaved, false);
  }
  assert.ok(store.load(slot, content!).isLoaded);
});

test('暫存讀回不一致時匯入中止，不覆蓋舊檔', () => {
  const { store, files } = setup();
  const original = store.exportText(slot, content!)!;
  const failing = createSaveStore({
    read(name) { return name.endsWith('-temporary') ? '損壞' : files.get(name) ?? null; },
    write(name, text) { files.set(name, text); },
    remove(name) { files.delete(name); },
  }, () => '稍後');
  const result = failing.importText(slot, original, content!);
  assert.ok(!result.isSaved && result.reason.includes('不符'));
  assert.equal(store.exportText(slot, content!), original);
});

test('正式檔損壞後再次寫入失敗時仍保留可讀的備份', () => {
  const { store, files, key, fail } = setup();
  assert.ok(store.save(slot, { ...state, turn: 3 }, '', content!).isSaved);
  files.set(key, '{');
  fail(4);
  assert.equal(store.save(slot, { ...state, turn: 4 }, '', content!).isSaved, false);
  const result = store.load(slot, content!);
  assert.ok(result.isLoaded && result.isBackup);
  assert.deepEqual(result.state, state);
  files.set(key + '-backup', 'null');
  const damaged = store.load(slot, content!);
  assert.ok(!damaged.isLoaded && damaged.reason.includes('JSON'));
  assert.equal(store.listSlots(content!).find(entry => entry.slotId === slot)?.status, 'damaged');
});

test('檢查碼正確仍拒絕不同格式版本與錯誤的巢狀狀態', () => {
  const { store } = setup();
  const original = store.exportText(slot, content!)!;
  for (const change of [
    { formatVersion: 8 },
    { state: { ...state, pendingBattle: { playerSide: 'unknown' } } },
    { state: { ...state, outcome: { result: 'victory', reason: 0 } } },
    { state: { ...state, waitingEnemyFactionIds: ['missing'] } },
    { state: { ...state, factions: [{ ...state.factions[0], gold: '0' }] } },
  ]) {
    const data = { ...JSON.parse(original), ...change };
    delete data.checksum;
    let hash = 2166136261;
    for (const byte of Buffer.from(JSON.stringify(data))) hash = Math.imul(hash ^ byte, 16777619);
    const result = store.importText(slot, JSON.stringify({ ...data, checksum: hash >>> 0 }), content!);
    assert.ok(!result.isSaved && /版本|欄位/.test(result.reason));
    assert.equal(store.exportText(slot, content!), original);
  }
});

test('第一版存檔升級後取得新局預設值', () => {
  const { store } = setup();
  const data = JSON.parse(store.exportText(slot, content!)!);
  assert.equal(data.formatVersion, 7);
  delete data.checksum;
  data.formatVersion = 1;
  for (const field of ['pendingDungeon','inventory','knownDungeonIds','clearedDungeonIds','discoveryProgress',
    'storyChoices','unlockedPictureIds']) delete data.state[field];
  for (const entry of data.state.officers) {
    for (const field of ['learnedSkillIds','equipment','abilityItemUses','lastInteractionTurn','familiarity']) delete entry[field];
  }
  let hash = 2166136261;
  for (const byte of Buffer.from(JSON.stringify(data))) hash = Math.imul(hash ^ byte, 16777619);
  assert.ok(store.importText(slot, JSON.stringify({ ...data, checksum: hash >>> 0 }), content!).isSaved);
  const result = store.load(slot, content!);
  assert.ok(result.isLoaded);
  assert.deepEqual(result.state, state);
});

test('俘虜與轉換勢力保留裝備、熟悉度和選項，錯誤引用無法覆寫', () => {
  const { store } = setup();
  const saved = structuredClone(state);
  const entry = saved.officers[0]!;
  entry.equipment.singleItemId = 'ogre-mask';
  entry.equipment.specialItemId = 'gunner-permit';
  entry.familiarity = 65;
  entry.learnedSkillIds = ['demon-king-command'];
  const eventId = 'nobunaga-acquaintance';
  saved.finishedEventIds = [eventId];
  saved.storyChoices = [{ eventId, choiceId: 'open-roads' }];
  saved.knownDungeonIds = ['abandoned-mine'];
  saved.discoveryProgress = [{ provinceId: 'owari', foundCount: 1 }];
  saved.unlockedPictureIds = ['nobunaga-rain'];
  for (const status of ['captive','serving'] as const) {
    entry.status = status;
    entry.factionId = 'azai';
    entry.locationProvinceId = '';
    assert.ok(store.save(slot, saved, '', content!).isSaved);
    const loaded = store.load(slot, content!);
    assert.ok(loaded.isLoaded);
    assert.deepEqual(loaded.state, saved);
  }
  for (const invalid of [
    { storyChoices: [{ eventId, choiceId: 'missing' }] }, { unlockedPictureIds: ['missing'] },
    { knownDungeonIds: ['missing'] }, { clearedDungeonIds: ['fox-shrine'] },
    { inventory: [{ itemId: 'unknown', count: 1 }] }, { discoveryProgress: [{ provinceId: 'owari', foundCount: 8 }] },
    { pendingDungeon: { dungeonId: 'abandoned-mine', officerIds: ['missing'] }, phase: 'dungeon' as const },
    { officers: [{ ...entry, familiarity: 101 }] }, { officers: [{ ...entry, learnedSkillIds: ['missing'] }] },
    { officers: [{ ...entry, learnedSkillIds: ['triple-volley', 'triple-volley'] }] },
    { officers: [{ ...entry, equipment: { ...entry.equipment, singleItemId: 'banquet' } }] },
  ]) assert.equal(store.save(slot, { ...saved, ...invalid }, '', content!).isSaved, false);
});

test('迷宮待處理名單與背包能完整讀回', () => {
  const { store } = setup();
  const pending = structuredClone(state);
  pending.phase = 'dungeon';
  pending.knownDungeonIds = ['abandoned-mine'];
  pending.pendingDungeon = { dungeonId: 'abandoned-mine', officerIds: ['oda-nobunaga'] };
  pending.officers[0]!.hasActed = true;
  pending.inventory = [{ itemId: 'healing-salve', count: 2 }];
  assert.ok(store.save(slot, pending, '', content!).isSaved);
  const loaded = store.load(slot, content!);
  assert.ok(loaded.isLoaded);
  assert.deepEqual(loaded.state, pending);
});

test('第二版補齊在野人才，目前版本拒絕錯誤所在地和所屬', () => {
  const { store } = setup();
  const data = JSON.parse(store.exportText(slot, content!)!);
  delete data.checksum;
  data.formatVersion = 2;
  data.state.officers = data.state.officers.slice(0, 8);
  for (const entry of data.state.officers) {
    delete entry.learnedSkillIds;
    entry.personalSkillId = '';
    delete entry.locationProvinceId;
    delete entry.destinationProvinceId;
    delete entry.isRoaming;
  }
  let hash = 2166136261;
  for (const byte of Buffer.from(JSON.stringify(data))) hash = Math.imul(hash ^ byte, 16777619);
  assert.ok(store.importText(slot, JSON.stringify({ ...data, checksum: hash >>> 0 }), content!).isSaved);
  const result = store.load(slot, content!);
  assert.ok(result.isLoaded);
  const free = result.state.officers.filter(entry => entry.status === 'free');
  const initial = createCampaign(content!, state.randomState).state;
  assert.ok(free.length > 0);
  assert.deepEqual(free, initial.officers.filter(entry => entry.status === 'free'));
  const withoutStation = ({ locationProvinceId, ...entry }: StrategyState['officers'][number]) => entry;
  assert.deepEqual(result.state.officers.slice(0, 8).map(withoutStation), state.officers.slice(0, 8).map(withoutStation));
  for (const change of [{ locationProvinceId: '' }, { locationProvinceId: 'missing' }, { factionId: 'oda' },
    { status: 'captive' as const }]) {
    const officers = [{ ...free[0]!, ...change }];
    assert.equal(store.save(slot, { ...state, officers }, '', content!).isSaved, false);
  }
});

test('第三版只保留內容以外的已學技能', () => {
  for (const personalSkillId of ['', 'triple-volley', 'demon-king-command']) {
    const { store } = setup();
    const data = JSON.parse(store.exportText(slot, content!)!);
    delete data.checksum;
    data.formatVersion = 3;
    for (const entry of data.state.officers) {
      delete entry.learnedSkillIds;
      entry.personalSkillId = '';
    }
    data.state.officers[0].personalSkillId = personalSkillId;
    let hash = 2166136261;
    for (const byte of Buffer.from(JSON.stringify(data))) hash = Math.imul(hash ^ byte, 16777619);
    assert.ok(store.importText(slot, JSON.stringify({ ...data, checksum: hash >>> 0 }), content!).isSaved);
    const result = store.load(slot, content!);
    assert.ok(result.isLoaded);
    assert.deepEqual(result.state.officers[0]!.learnedSkillIds, personalSkillId === 'demon-king-command' ? [personalSkillId] : []);
  }
});

test('第四版的敵將兵力上限改用新設定，已登用的武將不變', () => {
  const { store } = setup();
  const data = JSON.parse(store.exportText(slot, content!)!);
  delete data.checksum;
  data.formatVersion = 4;
  const find = (officers: StrategyState['officers'], id: string) => officers.find(entry => entry.officerId === id)!;
  Object.assign(find(data.state.officers, 'azai-nagamasa'), { troopLimit: 1650, level: 2, troops: 1500 });
  Object.assign(find(data.state.officers, 'matsudaira-motoyasu'), { troopLimit: 1550, factionId: 'oda' });
  Object.assign(find(data.state.officers, 'taigen-sessai'), { troopLimit: 1550, troops: 1500, factionId: 'oda', status: 'captive' });
  Object.assign(find(data.state.officers, 'oda-nobunaga'), { troopLimit: 1200, troops: 1400 });
  let hash = 2166136261;
  for (const byte of Buffer.from(JSON.stringify(data))) hash = Math.imul(hash ^ byte, 16777619);
  assert.ok(store.importText(slot, JSON.stringify({ ...data, checksum: hash >>> 0 }), content!).isSaved);
  const result = store.load(slot, content!);
  assert.ok(result.isLoaded);
  const limits = ['azai-nagamasa', 'matsudaira-motoyasu', 'taigen-sessai', 'oda-nobunaga']
    .map(id => find(result.state.officers, id).troopLimit);
  assert.deepEqual(limits, [1200, 1550, 1200, 1300]);
  assert.equal(find(result.state.officers, 'azai-nagamasa').troops, 1500);
  assert.equal(find(result.state.officers, 'taigen-sessai').troops, 1200);
  assert.equal(find(result.state.officers, 'oda-nobunaga').troops, 1300);
});

test('第五版保留佔位武將參戰，重新存檔後可玩到結局', () => {
  const { store } = setup();
  const data = JSON.parse(store.exportText(slot, content!)!);
  delete data.checksum;
  data.formatVersion = 5;
  data.state = createCampaign(content!, 7).state;
  delete data.state.scoutedProvinces;
  const officers: StrategyState['officers'] = data.state.officers;
  assert.ok(officers.every(entry => !entry.isAnonymous));
  const enemy = officers.find(entry => entry.factionId === 'azai')!;
  for (const entry of officers) if (entry.factionId === 'azai') entry.troops = 0;
  data.state.factions.find((entry: { factionId: string }) => entry.factionId === 'azai').gold = 0;
  officers.push({ ...enemy, officerId: 'old-general', isAnonymous: true, troops: 888, troopLimit: 888 });
  const free = officers.find(entry => entry.status === 'free')!;
  const limit = free.troopLimit;
  free.troopLimit = free.troops = 9999;
  let hash = 2166136261;
  for (const byte of Buffer.from(JSON.stringify(data))) hash = Math.imul(hash ^ byte, 16777619);
  assert.ok(store.importText(slot, JSON.stringify({ ...data, checksum: hash >>> 0 }), content!).isSaved);
  const result = store.load(slot, content!);
  assert.ok(result.isLoaded);
  assert.deepEqual(result.state.scoutedProvinces, []);
  assert.equal(result.state.officers.find(entry => entry.officerId === free.officerId)!.troops, limit);
  const observed = engine.applyCommand(result.state, { kind: 'scout', provinceId: 'mino' }, content!).state;
  assert.ok(store.save(slot, observed, '', content!).isSaved);
  const loaded = store.load(slot, content!);
  assert.ok(loaded.isLoaded);
  assert.deepEqual(loaded.state, observed);
  const teams = [['oda-nobunaga']];
  let current = engine.applyCommand(loaded.state, { kind: 'attack', provinceId: 'mino', teams }, content!).state;
  assert.ok(current.pendingBattle!.defenderTeams.length);
  while (!current.outcome) current = engine.applyCommand(current, nextCommand(current), content!).state;
  assert.equal(current.phase, 'finished');
});

test('第六版拒絕重複或不存在的偵查領國', () => {
  const { store } = setup();
  for (const ids of [['mino', 'mino'], ['missing']]) {
    const scoutedProvinces = ids.map(provinceId => ({ provinceId, untilTurn: 3 }));
    assert.equal(store.save(slot, { ...state, scoutedProvinces }, '', content!).isSaved, false);
  }
});

test('舊存檔補上新加入的武將，但不補回已滅亡勢力的武將', () => {
  const { store } = setup();
  for (const formatVersion of [4, 5]) {
    const data = JSON.parse(store.exportText(slot, content!)!);
    delete data.checksum;
    data.formatVersion = formatVersion;
    delete data.state.scoutedProvinces;
    const free: string = content!.campaign!.scenario.talentPools.settled[0]!.characterIds[0]!;
    const defeated = data.state.factions.find((entry: { factionId: string }) => entry.factionId === 'azai');
    defeated.isDefeated = true;
    data.state.officers = data.state.officers.filter((entry: { officerId: string }) =>
      ![free, 'azai-nagamasa'].includes(entry.officerId));
    let hash = 2166136261;
    for (const byte of Buffer.from(JSON.stringify(data))) hash = Math.imul(hash ^ byte, 16777619);
    assert.ok(store.importText(slot, JSON.stringify({ ...data, checksum: hash >>> 0 }), content!).isSaved);
    const result = store.load(slot, content!);
    assert.ok(result.isLoaded);
    assert.equal(result.state.officers.find(entry => entry.officerId === free)?.status, 'free');
    assert.equal(result.state.officers.some(entry => entry.officerId === 'azai-nagamasa'), false);
  }
});

test('五國地圖的存檔升級到二十五國，已征服勢力的新領國歸征服者', () => {
  const oldProvinces = ['owari', 'mino', 'mikawa', 'omi', 'suruga'];
  const oldFactions = ['oda', 'imagawa', 'azai'];
  function upgrade(change: (state: StrategyState) => void) {
    const { store } = setup();
    const previous = structuredClone(state);
    previous.provinces = previous.provinces.filter(entry => oldProvinces.includes(entry.provinceId));
    previous.factions = previous.factions.filter(entry => oldFactions.includes(entry.factionId));
    previous.officers = previous.officers.filter(entry => !['takeda', 'miyoshi', 'uesugi'].includes(entry.factionId));
    for (const entry of previous.officers.filter(officer => officer.factionId === 'mori')) {
      Object.assign(entry, { status: 'absent', factionId: '', originalFactionId: '', locationProvinceId: '' });
    }
    change(previous);
    assert.ok(store.save(slot, previous, '', content!).isSaved);
    const result = store.load(slot, content!);
    assert.ok(result.isLoaded);
    return result.state;
  }
  function owner(current: StrategyState, provinceId: string) {
    return current.provinces.find(entry => entry.provinceId === provinceId)?.factionId;
  }

  const upgraded = upgrade(() => {});
  assert.equal(upgraded.provinces.length, 25);
  assert.equal(owner(upgraded, 'kai'), 'takeda');
  assert.equal(owner(upgraded, 'totomi'), 'imagawa');
  assert.equal(upgraded.factions.length, 7);
  assert.equal(upgraded.officers.filter(entry => entry.factionId === 'takeda').length, 20);
  assert.equal(upgraded.officers.filter(entry => entry.factionId === 'uesugi').length, 10);
  assert.equal(upgraded.officers.filter(entry => entry.factionId === 'mori' && entry.locationProvinceId).length, 10);
  assert.ok(!engine.applyCommand(upgraded, { kind: 'end-turn' }, content!).state.outcome);

  const conquered = upgrade(previous => {
    previous.factions.find(entry => entry.factionId === 'imagawa')!.isDefeated = true;
    for (const entry of previous.provinces) if (entry.factionId === 'imagawa') entry.factionId = 'oda';
    for (const entry of previous.officers) if (entry.factionId === 'imagawa') entry.factionId = 'oda';
  });
  assert.equal(owner(conquered, 'totomi'), 'oda');
  assert.equal(conquered.factions.find(entry => entry.factionId === 'imagawa')?.isDefeated, true);

  const finished = upgrade(previous => {
    previous.phase = 'finished';
    previous.outcome = { result: 'victory', reason: 'unified' };
  });
  assert.equal(finished.provinces.length, 5);
});

test('第六版存檔升級後補上駐地、預備兵和主城，進行中的合戰取消', () => {
  const { store } = setup();
  const data = JSON.parse(store.exportText(slot, content!)!);
  delete data.checksum;
  data.formatVersion = 6;
  data.state.phase = 'battle';
  data.state.waitingEnemyFactionIds = ['takeda'];
  data.state.pendingBattle = { provinceId: 'owari', attackerFactionId: 'azai', defenderFactionId: 'oda',
    attackerIds: ['azai-nagamasa'], defenderIds: ['oda-nobunaga'], playerSide: 'defender' };
  delete data.state.siegesThisTurn;
  delete data.state.pendingRetreat;
  for (const entry of data.state.factions) delete entry.capitalProvinceId;
  for (const entry of data.state.provinces) delete entry.reserves;
  for (const entry of data.state.officers) {
    delete entry.destinationProvinceId;
    if (entry.status !== 'free') entry.locationProvinceId = '';
  }
  let hash = 2166136261;
  for (const byte of Buffer.from(JSON.stringify(data))) hash = Math.imul(hash ^ byte, 16777619);
  assert.ok(store.importText(slot, JSON.stringify({ ...data, checksum: hash >>> 0 }), content!).isSaved);
  const result = store.load(slot, content!);
  assert.ok(result.isLoaded);
  assert.deepEqual(result.state, state);
});

test('攻城中的舊存檔補上城兵', () => {
  const { store } = setup();
  const command: StrategyCommand = { kind: 'attack', provinceId: 'mino', teams: [['oda-nobunaga']] };
  const siege = engine.applyCommand(state, command, content!).state;
  assert.ok(siege.pendingBattle!.militia > 0);
  const { militia, ...pendingBattle } = siege.pendingBattle!;
  assert.ok(store.importText(slot, encode({ ...siege, pendingBattle } as StrategyState, '', '2026-12-28T00:00:00.000Z', content!), content!).isSaved);
  const loaded = store.load(slot, content!);
  assert.ok(loaded.isLoaded);
  assert.equal(loaded.state.pendingBattle!.militia, militia);
});

test('攻城各階段能完整讀回，缺少對應資料時拒絕', () => {
  const { store } = setup();
  const teams = [['oda-nobunaga', 'niwa-nagahide', 'kinoshita-hideyoshi']];
  const siege = engine.applyCommand(state, { kind: 'attack', provinceId: 'mino', teams }, content!).state;
  const battle = engine.applyCommand(siege, { kind: 'send-team', teamIndex: 0, isDelegated: false }, content!).state;
  assert.deepEqual([siege.phase, battle.phase], ['choosing-team', 'battle']);
  for (const current of [siege, battle]) {
    assert.ok(store.save(slot, current, '', content!).isSaved);
    const loaded = store.load(slot, content!);
    assert.ok(loaded.isLoaded);
    assert.deepEqual(loaded.state, current);
  }
  const pendingBattle = siege.pendingBattle!;
  for (const invalid of [{ pendingBattle: null }, { phase: 'player-actions' as const }, { phase: 'choosing-retreat' as const },
    { pendingBattle: { ...pendingBattle, attackerTeams: [] } }, { pendingBattle: { ...pendingBattle, defenderTeams: pendingBattle.attackerTeams } },
    { pendingBattle: { ...pendingBattle, attackerTeams: [{ officerIds: ['missing'], isDefeated: false }] } },
  ]) assert.equal(store.save(slot, { ...siege, ...invalid }, '', content!).isSaved, false);
});
