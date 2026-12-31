import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GameContent } from '../../source/contracts/content.ts';
import { battleEngine } from '../../source/rules/battle/battle-engine.ts';
import { createStrategyEngine } from '../../source/rules/strategy/strategy-engine.ts';
import { encode } from '../../source/save/save-format.ts';
import { createSaveStore } from '../../source/save/save-store.ts';
import { createMemoryStorage } from '../game/support/memory-storage.ts';
import { loadSampleContent } from '../game/support/sample-content.ts';

const content = loadSampleContent();
const other: GameContent = { ...content, id: 'medieval' };
const state = createStrategyEngine(battleEngine).createCampaign(content, 11).state;
const firstOfficer = state.officers.find((entry) => entry.status === 'serving' && !entry.isAnonymous)!;

function setup() {
  const { storage, files } = createMemoryStorage();
  return { files, store: createSaveStore(storage, () => '2026-12-31T00:00:00.000Z') };
}

function encodeTurn(turn: number, saved: GameContent = content): string {
  return encode({ ...state, turn }, '', '2026-12-30T00:00:00.000Z', saved);
}

test('兩款作品使用相同欄位時互不覆蓋', () => {
  const { store } = setup();
  assert.ok(store.save('automatic', { ...state, turn: 2 }, '', content).isSaved);
  assert.equal(store.listSlots(other)[0]!.status, 'empty');
  assert.ok(store.save('automatic', { ...state, turn: 5 }, '', other).isSaved);
  const first = store.load('automatic', content);
  const second = store.load('automatic', other);
  assert.ok(first.isLoaded && first.state.turn === 2);
  assert.ok(second.isLoaded && second.state.turn === 5);
  store.remove('automatic', other);
  assert.equal(store.load('automatic', other).isLoaded, false);
  assert.ok(store.load('automatic', content).isLoaded);
});

test('舊位置的存檔仍可讀取，重新存檔後保留原檔', () => {
  const { store, files } = setup();
  const original = encodeTurn(3);
  files.set('manual-1', original);
  const loaded = store.load('manual-1', content);
  assert.ok(loaded.isLoaded && loaded.state.turn === 3 && !loaded.isBackup);
  assert.equal(store.exportText('manual-1', content), original);
  assert.equal(store.listSlots(other).find((slot) => slot.slotId === 'manual-1')!.status, 'empty');
  assert.ok(store.save('manual-1', { ...state, turn: 4 }, '', content).isSaved);
  const updated = store.load('manual-1', content);
  assert.ok(updated.isLoaded && updated.state.turn === 4);
  assert.equal(files.get('manual-1'), original);
});

test('舊位置的存檔損壞時改讀舊備份，都無法讀取時顯示損壞', () => {
  const { store, files } = setup();
  files.set('manual-1', encodeTurn(3).replace('"turn":3', '"turn":9'));
  assert.equal(store.listSlots(content).find((slot) => slot.slotId === 'manual-1')!.status, 'damaged');
  assert.equal(store.listSlots(other).find((slot) => slot.slotId === 'manual-1')!.status, 'empty');
  files.set('manual-1-backup', encodeTurn(2));
  const loaded = store.load('manual-1', content);
  assert.ok(loaded.isLoaded && loaded.isBackup && loaded.state.turn === 2);
});

test('刪除存檔後不會再讀到舊位置的存檔，也不影響其他作品', () => {
  const { store, files } = setup();
  files.set('manual-1', encodeTurn(3));
  store.remove('manual-1', other);
  assert.ok(store.load('manual-1', content).isLoaded);
  store.remove('manual-1', content);
  assert.equal(store.load('manual-1', content).isLoaded, false);
});

test('武將改名後仍可讀檔，並顯示新名稱', () => {
  const { store } = setup();
  store.save('manual-1', state, '', content);
  const renamed: GameContent = {
    ...content,
    characters: content.characters.map((entry) =>
      entry.id === firstOfficer.officerId ? { ...entry, name: '亞瑟' } : entry),
  };
  const loaded = store.load('manual-1', renamed);
  assert.ok(loaded.isLoaded);
  assert.equal(loaded.state.officers.find((entry) => entry.officerId === firstOfficer.officerId)!.name, '亞瑟');
});

test('存檔使用已刪除的武將或道具時說明缺少什麼與內容版本', () => {
  const { store } = setup();
  const item = content.adventure!.items[0]!;
  store.save('manual-1', { ...state, inventory: [{ itemId: item.id, count: 1 }] }, '', content);
  const withoutOfficer: GameContent = {
    ...content,
    revision: 2,
    characters: content.characters.filter((entry) => entry.id !== firstOfficer.officerId),
  };
  const withoutItem: GameContent = {
    ...content,
    revision: 2,
    adventure: { ...content.adventure!, items: content.adventure!.items.filter((entry) => entry.id !== item.id) },
  };
  const officerResult = store.load('manual-1', withoutOfficer);
  assert.ok(!officerResult.isLoaded);
  assert.match(officerResult.reason, new RegExp(firstOfficer.name));
  assert.match(officerResult.reason, /內容第 1 版.*目前是第 2 版/);
  const itemResult = store.load('manual-1', withoutItem);
  assert.ok(!itemResult.isLoaded);
  assert.match(itemResult.reason, new RegExp(item.id));
});

test('覆蓋不相容的存檔前保留原檔', () => {
  const { store, files } = setup();
  store.save('automatic', state, '', content);
  const original = store.exportText('automatic', content)!;
  const reduced: GameContent = {
    ...content,
    revision: 2,
    characters: content.characters.filter((entry) => entry.id !== firstOfficer.officerId),
  };
  const next = createStrategyEngine(battleEngine).createCampaign(content, 12).state;
  const officers = next.officers.filter((entry) => entry.officerId !== firstOfficer.officerId);
  for (const turn of [1, 2, 3]) {
    const result = store.save('automatic', { ...next, officers, turn }, '', reduced);
    assert.ok(result.isSaved, JSON.stringify(result));
  }
  assert.ok([...files.values()].includes(original));
  assert.ok(store.load('automatic', reduced).isLoaded);
});
