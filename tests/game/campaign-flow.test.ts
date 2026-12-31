import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import type { GameContent } from '../../source/contracts/content.ts';
import type { MusicScene } from '../../source/contracts/music.ts';
import { createCampaignFlow } from '../../source/game/campaign-flow.ts';
import { battleEngine } from '../../source/rules/battle/battle-engine.ts';
import { duelEngine } from '../../source/rules/duel/duel-engine.ts';
import { createDungeonEngine } from '../../source/rules/dungeon/dungeon-engine.ts';
import { createStrategyEngine } from '../../source/rules/strategy/strategy-engine.ts';
import { FakeEvent, installFakeDom, type FakeElement } from '../support/fake-dom.ts';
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
    onLoadOtherScenario() {},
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

test('點名單上的後方待命武將後，可以直接點地圖上的城派駐', (context) => {
  const { flow, strategyEngine, content, find, click } = createHarness(context, loadSampleContent());
  const initial = strategyEngine.createCampaign(content, 11).state;
  const { playerFactionId } = content.campaign!.scenario;
  const waiting = initial.officers.find(
    (entry) => entry.factionId === playerFactionId && entry.status === 'serving',
  )!;
  const homeProvinceId = waiting.locationProvinceId;
  flow.startLoadedCampaign(
    {
      ...initial,
      officers: initial.officers.map((entry) =>
        entry === waiting ? { ...entry, locationProvinceId: '' } : entry,
      ),
    },
    null,
  );

  click(`roster-officer-${waiting.officerId}`);
  assert.match(find(`province-${homeProvinceId}`)!.className, /is-destination-station/);
  click(`province-${homeProvinceId}`);
  assert.match(find(`province-${homeProvinceId}`)!.textContent, /1 人前來/);
  assert.doesNotMatch(find('map-rear')!.textContent, /點此派駐/);
});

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

test('被攻打時自動編好隊伍，放棄需要確認，已行動的武將也能守城，每輪可親自布陣開戰', (context) => {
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

  assert.ok(find('siege-member-kinoshita-hideyoshi') !== null);
  assert.ok(find('siege-member-oda-nobunaga') !== null);
  click('siege-member-oda-nobunaga');
  assert.ok(find('siege-candidate-oda-nobunaga') !== null);
  assert.equal(find('siege-confirm')?.disabled, true);
  click('siege-automatic');
  assert.ok(find('siege-member-oda-nobunaga') !== null);

  click('defender-abandon');
  assert.ok(find('abandon-confirm') !== null);
  pressEscape();
  assert.equal(find('abandon-confirm'), null);

  click('siege-confirm');
  click('siege-fight');
  assert.equal(getScene(), 'battle');
  click('start-battle');
  assert.equal(find('start-battle'), null);
  assert.ok(find('speed-toggle') !== null);
});

test('進攻時編隊出兵，委任電腦打完每一輪後回到地圖', (context) => {
  const { flow, strategyEngine, content, find, click, pressEscape } = createHarness(
    context,
    loadSampleContent(),
  );
  flow.startLoadedCampaign(strategyEngine.createCampaign(content, 11).state, null);

  click('province-mikawa');
  click('request-attack');
  assert.ok(find('siege-confirm') !== null);
  pressEscape();
  assert.equal(find('siege-confirm'), null);

  click('request-attack');
  click('siege-confirm');
  for (let round = 0; round < 12 && find('siege-delegate') !== null; round += 1) click('siege-delegate');
  assert.equal(find('siege-delegate'), null);
  assert.equal(find('siege-confirm'), null);
});

test('在城池面板勾選武將後，點地圖上的己方城就派駐過去', (context) => {
  const { flow, strategyEngine, content, find, click } = createHarness(context, loadSampleContent());
  const campaign = strategyEngine.createCampaign(content, 11).state;
  const state = {
    ...campaign,
    provinces: campaign.provinces.map((province) =>
      province.provinceId === 'mikawa' ? { ...province, factionId: 'oda' } : province,
    ),
    officers: campaign.officers.filter((officer) => officer.locationProvinceId !== 'mikawa'),
  };
  flow.startLoadedCampaign(state, null);

  click('province-owari');
  click('station-officer-maeda-toshiie');
  assert.equal(find('station-officer-maeda-toshiie')?.getAttribute('aria-pressed'), 'true');
  click('province-mikawa');
  click('province-owari');
  assert.equal(find('station-officer-maeda-toshiie')?.disabled, true);
  assert.equal(find('station-officer-maeda-toshiie')?.textContent.includes('前往三河'), true);
});
