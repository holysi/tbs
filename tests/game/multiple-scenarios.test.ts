import assert from 'node:assert/strict';
import { test } from 'node:test';
import { selectScenario } from '../../source/content/select-scenario.ts';
import { startGame } from '../../source/game/start-game.ts';
import { battleEngine } from '../../source/rules/battle/battle-engine.ts';
import { duelEngine } from '../../source/rules/duel/duel-engine.ts';
import { createDungeonEngine } from '../../source/rules/dungeon/dungeon-engine.ts';
import { createStrategyEngine } from '../../source/rules/strategy/strategy-engine.ts';
import { createCollectionStore } from '../../source/save/collection-store.ts';
import { createSaveStore } from '../../source/save/save-store.ts';
import { installFakeDom } from '../support/fake-dom.ts';
import { loadTwoScenarios } from '../support/second-scenario.ts';
import { createMemoryStorage } from './support/memory-storage.ts';

const { content } = await loadTwoScenarios();
const strategyEngine = createStrategyEngine(battleEngine);

test('開新局可以選擇劇本，讀取另一個劇本的存檔會切換過去', async (context) => {
  const dom = installFakeDom();
  context.after(dom.restore);
  const saveStore = createSaveStore(createMemoryStorage().storage, () => '2026-12-31T00:00:00.000Z');
  const second = selectScenario(content!, 'rise-of-kai')!;
  saveStore.save('manual-1', strategyEngine.createCampaign(content!, 5).state, '', content!);
  await startGame(dom.root as unknown as HTMLElement, {
    battleEngine, duelEngine, strategyEngine, dungeonEngine: createDungeonEngine(duelEngine), saveStore,
    collectionStore: createCollectionStore(createMemoryStorage().storage),
    loadContent: async () => ({ content, problems: [] }), createSeed: () => 5, contentAddress: '/content/sengoku',
  });
  const click = (focusKey: string) => {
    const element = dom.root.querySelector(`[data-focus-key="${focusKey}"]`);
    assert.ok(element !== null, `找不到 ${focusKey}`);
    element.click();
  };
  assert.match(dom.root.textContent, /共 2 個劇本/);
  click('title-new-game');
  assert.match(dom.root.textContent, /群雄割據/);
  click('intro-scenario-rise-of-kai');
  assert.match(dom.root.textContent, /以武田家的角度/);
  assert.match(dom.root.textContent, /武田信玄被俘/);
  click('intro-start-campaign');
  assert.match(dom.root.textContent, /武田篇/);
  assert.equal(second.campaign!.scenario.playerFactionId, 'takeda');
  click('strategy-load');
  assert.match(dom.root.textContent, /尾張崛起｜第 1 回合/);
  click('save-load-manual-1');
  click('save-confirm-accept');
  assert.match(dom.root.textContent, /我方武將（5）/);
});
