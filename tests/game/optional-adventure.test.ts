import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GameContent } from '../../source/contracts/content.ts';
import { buildOfficerProfile, countGallery } from '../../source/game/gallery-entries.ts';
import { createGalleryView } from '../../source/game/gallery-view.ts';
import { createTalentRecruitedOverlay } from '../../source/game/render-strategy-overlays.ts';
import { buildCaptiveDetailPanel } from '../../source/game/render-captive-detail.ts';
import { renderStrategyScreen, type StrategyScreenOptions } from '../../source/game/render-strategy-screen.ts';
import { battleEngine } from '../../source/rules/battle/battle-engine.ts';
import { createStrategyEngine } from '../../source/rules/strategy/strategy-engine.ts';
import { installFakeDom, type FakeElement } from '../support/fake-dom.ts';
import { loadSampleContent } from './support/sample-content.ts';

const hidden = /探索|迷宮|道具|商店|熟悉度|個人技能|靈石|許可證|劇情圖|裝備/;
const engine = createStrategyEngine(battleEngine);
const sample = loadSampleContent();
const content: GameContent = {
  ...sample,
  adventure: null,
  characters: sample.characters.map((entry) => ({ ...entry, personalSkills: [] })),
};

test('關閉冒險系統後，戰略、俘虜與圖鑑畫面不出現相關功能', () => {
  const dom = installFakeDom();
  try {
    const { state } = engine.createCampaign(content, 7);
    const callbacks = new Proxy({}, { get: () => () => {} });
    const options = (selection: StrategyScreenOptions['selection']) => ({
      content, contentAddress: '/content/sengoku', state, strategyEngine: engine, problems: [], problemsExpanded: false,
      logEntries: [], selection, leftTab: 'officers', officerFilter: { sortKey: 'actionable', isActionableOnly: false },
      pickedOfficerIds: [], pendingConfirmation: null, feedbackMessage: null, errorMessage: null,
      adventurePanelState: {}, adventurePanelCallbacks: callbacks,
      onToggleProblems() {}, onSelectProvince() {}, onSelectOfficer() {}, onSelectDestination() {},
    }) as unknown as StrategyScreenOptions;
    const root = dom.root as unknown as HTMLElement;
    for (const selection of [
      { kind: 'province', provinceId: 'owari' },
      { kind: 'province', provinceId: 'mino' },
      { kind: 'officer', officerId: 'oda-nobunaga' },
    ] as const) {
      renderStrategyScreen(root, options(selection));
      assert.doesNotMatch(dom.root.textContent, hidden);
    }
    const captive = buildCaptiveDetailPanel('oda-nobunaga', options({ kind: 'captive', officerId: 'oda-nobunaga' }));
    assert.doesNotMatch((captive as unknown as FakeElement).textContent, hidden);
    const recruited = createTalentRecruitedOverlay({
      content, contentAddress: '/content/sengoku', state, provinceId: 'owari', searcherId: 'oda-nobunaga',
      officerId: 'maeda-toshiie', isRoaming: false, onClose() {},
    });
    assert.doesNotMatch((recruited as unknown as FakeElement).textContent, hidden);

    const collection = { pictureIds: [], officerIds: ['oda-nobunaga'] };
    const gallery = createGalleryView({
      content, contentAddress: '/content/sengoku', reading: { collection, problem: null }, onClose() {},
    } as unknown as Parameters<typeof createGalleryView>[0]);
    const text = (gallery.element as unknown as FakeElement).textContent;
    assert.match(text, /織田信長/);
    assert.doesNotMatch(text, hidden);
    assert.equal(countGallery(collection, content).totalPictures, 0);
    const profile = buildOfficerProfile('oda-nobunaga', collection, content, '/content/sengoku')!;
    assert.ok(profile.scores.every(([label]) => label !== '探索'));
  } finally {
    dom.restore();
  }
});
