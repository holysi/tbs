import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import type { GameContent } from '../../source/contracts/content.ts';
import type { MusicScene } from '../../source/contracts/music.ts';
import { createCampaignFlow } from '../../source/game/campaign-flow.ts';
import { battleEngine } from '../../source/rules/battle/battle-engine.ts';
import { duelEngine } from '../../source/rules/duel/duel-engine.ts';
import { createDungeonEngine } from '../../source/rules/dungeon/dungeon-engine.ts';
import { createStrategyEngine } from '../../source/rules/strategy/strategy-engine.ts';
import { FakeEvent, installFakeDom, type FakeElement } from '../editor/support/fake-dom.ts';
import { createCollectionStore } from '../../source/save/collection-store.ts';
import { createMemoryStorage } from './support/memory-storage.ts';
import { createFakeSaveStore } from './support/fake-save-store.ts';
import { loadInvasionContent, loadSampleContent } from './support/sample-content.ts';

function createHarness(context: TestContext, content: GameContent) {
  const dom = installFakeDom();
  context.after(dom.restore);
  const strategyEngine = createStrategyEngine(battleEngine);
  let scene: MusicScene | null = null;
  const flow = createCampaignFlow({
    gameArea: dom.root as unknown as HTMLElement,
    content,
    contentAddress: '/content/sengoku',
    battleEngine,
    strategyEngine,
    dungeonEngine: createDungeonEngine(duelEngine),
    duelEngine,
    saveStore: createFakeSaveStore().store,
    collectionStore: createCollectionStore(createMemoryStorage().storage),
    problems: [],
    scheduler: { schedule: () => 1, cancel() {} },
    onSceneChange(nextScene) {
      scene = nextScene;
    },
    onQuickLoad() {},
    onReturnToTitle() {},
  });

  function find(focusKey: string): FakeElement | null {
    return dom.root.querySelector(`[data-focus-key="${focusKey}"]`);
  }

  function click(focusKey: string): void {
    const element = find(focusKey);
    assert.ok(element !== null, `找不到 ${focusKey}`);
    element.click();
  }

  return {
    flow,
    content,
    strategyEngine,
    find,
    click,
    getScene: () => scene,
    pressEscape: () =>
      flow.handleKeyDown(new FakeEvent('keydown', { key: 'Escape' }) as unknown as KeyboardEvent),
  };
}

test('還有行動點時結束回合會先確認，Escape 只關閉確認視窗', (context) => {
  const { flow, strategyEngine, content, find, click, pressEscape } = createHarness(
    context,
    loadSampleContent(),
  );
  flow.startLoadedCampaign(strategyEngine.createCampaign(content, 11).state, null);

  click('strategy-end-turn');
  assert.ok(find('end-turn-confirm') !== null);
  pressEscape();
  assert.equal(find('end-turn-confirm'), null);
  assert.ok(find('strategy-end-turn') !== null);
});

test('存檔視窗優先於結束回合確認，關閉後才輪到確認視窗', (context) => {
  const { flow, strategyEngine, content, find, click, pressEscape } = createHarness(
    context,
    loadSampleContent(),
  );
  flow.startLoadedCampaign(strategyEngine.createCampaign(content, 11).state, null);

  click('strategy-end-turn');
  click('strategy-save');
  assert.equal(find('end-turn-confirm'), null);
  pressEscape();
  assert.ok(find('end-turn-confirm') !== null);
});

test('被攻打時預選未疲勞的武將，放棄需要確認，出戰後可布陣並開戰', (context) => {
  const { flow, strategyEngine, content, find, click, getScene, pressEscape } = createHarness(
    context,
    loadInvasionContent(),
  );
  const campaign = strategyEngine.createCampaign(content, 11).state;
  const attacked = strategyEngine.applyCommand(
    {
      ...campaign,
      officers: campaign.officers.map((officer) =>
        officer.officerId === 'oda-nobunaga' ? { ...officer, hasActed: true } : officer,
      ),
    },
    { kind: 'end-turn' },
    content,
  ).state;
  assert.equal(attacked.phase, 'choosing-defenders');
  flow.startLoadedCampaign(attacked, null);

  const isSelected = (officerId: string) =>
    find(`defender-option-${officerId}`)?.getAttribute('aria-pressed') === 'true';
  assert.equal(isSelected('kinoshita-hideyoshi'), true);
  assert.equal(isSelected('oda-nobunaga'), false);

  click('defender-abandon');
  assert.ok(find('abandon-confirm') !== null);
  pressEscape();
  assert.equal(find('abandon-confirm'), null);

  click('defender-confirm');
  assert.equal(getScene(), 'battle');
  click('start-battle');
  assert.equal(find('start-battle'), null);
  assert.ok(find('speed-toggle') !== null);
});
