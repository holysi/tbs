import assert from 'node:assert/strict';
import { test } from 'node:test';
import { selectScenario } from '../../source/content/select-scenario.ts';
import { battleEngine } from '../../source/rules/battle/battle-engine.ts';
import { createStrategyEngine } from '../../source/rules/strategy/strategy-engine.ts';
import { createCollectionStore } from '../../source/save/collection-store.ts';
import { createSaveStore } from '../../source/save/save-store.ts';
import { createMemoryStorage } from '../game/support/memory-storage.ts';
import { loadTwoScenarios } from '../support/second-scenario.ts';

const { content } = await loadTwoScenarios();
const first = content!;
const second = selectScenario(first, 'rise-of-kai')!;
const engine = createStrategyEngine(battleEngine);
const owari = engine.createCampaign(first, 3).state;
const kai = engine.createCampaign(second, 3).state;

function setup() {
  const { storage } = createMemoryStorage();
  return createSaveStore(storage, () => '2026-12-31T00:00:00.000Z');
}

test('存檔記錄所屬劇本，用任一劇本都能列出與讀取', () => {
  const store = setup();
  assert.ok(store.save('manual-1', owari, '', first).isSaved);
  assert.ok(store.save('manual-2', kai, '', second).isSaved);
  for (const active of [first, second]) {
    const ready = store.listSlots(active).flatMap(slot => slot.status === 'ready' ? [slot.summary] : []);
    assert.deepEqual(ready.map(summary => [summary.scenarioName, summary.provinceCount]), [['尾張崛起', 1], ['武田篇', 5]]);
    const loaded = store.load('manual-2', active);
    assert.ok(loaded.isLoaded);
    assert.deepEqual(loaded.state, kai);
  }
});

test('只有一個劇本時存檔摘要不變，不認得的劇本說明原因', () => {
  const store = setup();
  const { scenarios, ...single } = first;
  assert.equal(scenarios!.length, 2);
  const saved = store.save('manual-1', owari, '', single);
  assert.ok(saved.isSaved && !('scenarioName' in saved.summary));
  assert.ok(store.save('manual-2', kai, '', second).isSaved);
  const missing = store.load('manual-2', { ...first, scenarios: scenarios!.slice(0, 1) });
  assert.ok(!missing.isLoaded && missing.reason.includes('劇本'));
});

test('圖鑑由同一作品的劇本共用，依各自的玩家勢力收錄', () => {
  const store = setup();
  store.save('manual-1', owari, '', first);
  store.save('manual-2', kai, '', second);
  const collections = createCollectionStore(createMemoryStorage().storage);
  collections.recordSaves(store, first);
  const { officerIds } = collections.read(second).collection;
  assert.ok(officerIds.includes('oda-nobunaga') && officerIds.includes('takeda-shingen'));
  assert.equal(officerIds.includes('uesugi-kenshin'), false);
});
