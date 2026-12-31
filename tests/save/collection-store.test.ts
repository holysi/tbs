import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { StrategyState } from '../../source/contracts/strategy.ts';
import { battleEngine } from '../../source/rules/battle/battle-engine.ts';
import { createStrategyEngine } from '../../source/rules/strategy/strategy-engine.ts';
import { createCollectionStore } from '../../source/save/collection-store.ts';
import { createSaveStore } from '../../source/save/save-store.ts';
import { createMemoryStorage } from '../game/support/memory-storage.ts';
import { loadSampleContent } from '../game/support/sample-content.ts';

const content = loadSampleContent();
const { scenario } = content.campaign!;
const newCampaign = createStrategyEngine(battleEngine).createCampaign(content, 11).state;
const startingIds = scenario.startingFactions.find(
  (entry) => entry.factionId === scenario.playerFactionId,
)!.characterIds;
const enemyId = scenario.startingFactions.find(
  (entry) => entry.factionId !== scenario.playerFactionId && entry.characterIds.length > 0,
)!.characterIds[0]!;

function withPictures(...unlockedPictureIds: string[]): StrategyState {
  return { ...newCampaign, unlockedPictureIds };
}

function withEnemyOfficer(status: 'serving' | 'captive'): StrategyState {
  return {
    ...newCampaign,
    officers: newCampaign.officers.map((officer) =>
      officer.officerId === enemyId
        ? { ...officer, status, factionId: scenario.playerFactionId }
        : officer,
    ),
  };
}

test('不同局的進度會合併，重新啟動後仍在', () => {
  const { storage } = createMemoryStorage();
  const store = createCollectionStore(storage);
  store.recordState(withPictures('nobunaga-market'), content);
  store.recordState(withPictures('nobunaga-rain'), content);
  store.recordState(withPictures(), content);

  const { collection, problem } = createCollectionStore(storage).read(content);
  assert.deepEqual(collection.pictureIds, ['nobunaga-market', 'nobunaga-rain']);
  assert.deepEqual([...collection.officerIds].sort(), [...startingIds].sort());
  assert.equal(problem, null);
});

test('敵將被俘時不收錄，加入我方後才收錄', () => {
  const store = createCollectionStore(createMemoryStorage().storage);
  store.recordState(withEnemyOfficer('captive'), content);
  assert.equal(store.read(content).collection.officerIds.includes(enemyId), false);
  store.recordState(withEnemyOfficer('serving'), content);
  assert.equal(store.read(content).collection.officerIds.includes(enemyId), true);
});

test('既有存檔的進度會帶入，刪除存檔後仍保留，損壞的欄位不影響其他欄位', () => {
  const saves = createMemoryStorage();
  const saveStore = createSaveStore(saves.storage, () => '2026-12-28T00:00:00.000Z');
  assert.ok(saveStore.save('manual-1', withPictures('nobunaga-market'), '', content).isSaved);
  assert.ok(saveStore.save('manual-2', withPictures('nobunaga-dawn'), '', content).isSaved);
  saves.files.set('automatic', '損壞');

  const store = createCollectionStore(createMemoryStorage().storage);
  store.recordSaves(saveStore, content);
  saveStore.remove('manual-1', content);
  store.recordSaves(saveStore, content);
  assert.deepEqual(store.read(content).collection.pictureIds, ['nobunaga-market', 'nobunaga-dawn']);
});

test('紀錄損壞時改用備份並說明，不會清掉進度', () => {
  const { storage, files } = createMemoryStorage();
  const store = createCollectionStore(storage);
  store.recordState(withPictures('nobunaga-market'), content);
  store.recordState(withPictures('nobunaga-rain'), content);
  files.set(content.id, '{');

  const restarted = createCollectionStore(storage);
  restarted.recordState(withPictures('nobunaga-dawn'), content);
  const { collection, problem } = restarted.read(content);
  assert.deepEqual(collection.pictureIds, ['nobunaga-market', 'nobunaga-dawn']);
  assert.match(problem ?? '', /損壞/);
  assert.equal(createCollectionStore(storage).read(content).problem, null);
});

test('無法寫入時本次遊玩仍可看到進度並說明，恢復後會補寫', () => {
  const memory = createMemoryStorage();
  const store = createCollectionStore(memory.storage);
  memory.setFailing(true);
  store.recordState(withPictures('nobunaga-market'), content);
  assert.deepEqual(store.read(content).collection.pictureIds, ['nobunaga-market']);
  assert.match(store.read(content).problem ?? '', /儲存空間不足/);

  memory.setFailing(false);
  store.recordState(withPictures(), content);
  assert.equal(store.read(content).problem, null);
  assert.deepEqual(createCollectionStore(memory.storage).read(content).collection.pictureIds, [
    'nobunaga-market',
  ]);
});

test('內容包暫時缺少的項目仍保留在紀錄裡', () => {
  const { storage } = createMemoryStorage();
  const store = createCollectionStore(storage);
  store.recordState(withPictures('future-picture'), content);
  store.recordState(withPictures('nobunaga-market'), content);
  assert.ok(createCollectionStore(storage).read(content).collection.pictureIds.includes('future-picture'));
});
