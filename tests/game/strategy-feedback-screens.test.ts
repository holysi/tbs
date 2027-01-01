import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { OfficerState } from '../../source/contracts/strategy.ts';
import { sortAndFilterPlayerOfficers } from '../../source/game/officer-list.ts';
import { buildCaptiveDetailPanel } from '../../source/game/render-captive-detail.ts';
import { createTalentRecruitedOverlay } from '../../source/game/render-strategy-overlays.ts';
import {
  renderStrategyScreen,
  type StrategyScreenOptions,
} from '../../source/game/render-strategy-screen.ts';
import { buildProvinceTalentSection } from '../../source/game/render-talent-panel.ts';
import { createStrategySession } from '../../source/game/strategy-session.ts';
import { installFakeDom, type FakeElement } from '../support/fake-dom.ts';
import { createFakeSaveStore } from './support/fake-save-store.ts';
import { loadSampleContent } from './support/sample-content.ts';
import { createStrategyEngine } from '../../source/rules/strategy/strategy-engine.ts';
import { battleEngine } from '../../source/rules/battle/battle-engine.ts';

function buildStrategyScreenOptions(
  overrides: Partial<StrategyScreenOptions> = {},
): StrategyScreenOptions {
  const content = overrides.content ?? loadSampleContent();
  const strategyEngine = overrides.strategyEngine ?? createStrategyEngine(battleEngine);
  const state = overrides.state ?? strategyEngine.createCampaign(content, 11).state;
  return {
    content,
    contentAddress: '/content/sengoku',
    state,
    strategyEngine,
    logEntries: [],
    problems: [],
    problemsExpanded: false,
    noticeMessage: null,
    errorMessage: null,
    leftTab: 'officers',
    selection: { kind: 'province', provinceId: 'owari' },
    pickedOfficerIds: [],
    replenishAmount: 100,
    selectedPersuaderId: null,
    pendingConfirmation: null,
    officerSortMode: 'availability',
    showOnlyAvailableOfficers: false,
    onToggleProblems() {},
    onReturnToTitle() {},
    onDismissMessages() {},
    onSelectLeftTab() {},
    onSelectProvince() {},
    onSelectOfficer() {},
    onSelectCaptive() {},
    onSelectRear() {},
    onPickOfficers() {},
    onSelectDestination() {},
    onOpenSiege() {},
    onAssignWork() {},
    onReplenishOfficers() {},
    onChangeReplenishAmount() {},
    onSubmitReplenish() {},
    onSelectPersuader() {},
    onSetPendingConfirmation() {},
    onConfirmConstruct() {},
    onConfirmPersuade() {},
    onConfirmReplenishAll() {},
    onChangeOfficerSortMode() {},
    onToggleOnlyAvailableOfficers() {},
    onOpenSaveDialog() {},
    onOpenLoadDialog() {},
    onRequestEndTurn() {},
    ...overrides,
  };
}

test('尋才區塊顯示固定與流動人數但不顯示名字，顯示各武將登用機率，無人才時停用並說明原因', () => {
  const dom = installFakeDom();
  try {
    const content = loadSampleContent();
    const engine = createStrategyEngine(battleEngine);
    const baseState = engine.createCampaign(content, 11).state;
    const stateWithBothPools = {
      ...baseState,
      officers: baseState.officers.map((officer) => {
        if (officer.officerId === 'settled-talent') {
          return { ...officer, name: '丹羽長秀' };
        }
        if (officer.officerId === 'roaming-talent') {
          return {
            ...officer,
            name: '前田慶次',
            status: 'free' as const,
            locationProvinceId: 'owari',
            isRoaming: true,
          };
        }
        return officer;
      }),
    };

    const talentCard = buildProvinceTalentSection(
      'owari',
      stateWithBothPools,
      content,
      engine,
      { selectedSearcherId: 'kinoshita-hideyoshi', confirmingSearch: false },
      {
        onSelectSearcher() {},
        onRequestSearch() {},
        onCancelSearch() {},
        onConfirmSearch() {},
      },
    ) as unknown as FakeElement;

    assert.equal(talentCard.textContent.includes('尋才'), true);
    assert.equal(talentCard.textContent.includes('固定人才 1 名'), true);
    assert.equal(talentCard.textContent.includes('流動人才 1 名'), true);
    assert.equal(talentCard.textContent.includes('丹羽長秀'), false);
    assert.equal(talentCard.textContent.includes('前田慶次'), false);

    const renamedCard = buildProvinceTalentSection(
      'owari',
      stateWithBothPools,
      { ...content, wording: { ...content.wording, 'talent-search-title': '招募騎士', 'talent-search-button': '由 {name} 招募' } },
      engine,
      { selectedSearcherId: 'kinoshita-hideyoshi', confirmingSearch: false },
      { onSelectSearcher() {}, onRequestSearch() {}, onCancelSearch() {}, onConfirmSearch() {} },
    ) as unknown as FakeElement;
    assert.equal(renamedCard.querySelector('h3')?.textContent, '招募騎士');
    assert.equal(renamedCard.querySelector('button[data-focus-key="request-search-talent"]')?.textContent, '由 木下秀吉 招募');

    const hideyoshiButton = talentCard.querySelector('button[data-focus-key="talent-officer-kinoshita-hideyoshi"]');
    assert.ok(hideyoshiButton !== null);
    assert.equal(hideyoshiButton.textContent.includes('75%'), true);

    const nobunagaButton = talentCard.querySelector('button[data-focus-key="talent-officer-oda-nobunaga"]');
    assert.ok(nobunagaButton !== null);
    assert.equal(nobunagaButton.textContent.includes('65%'), true);

    const searchButton = talentCard.querySelector('button[data-focus-key="request-search-talent"]');
    assert.ok(searchButton !== null);
    assert.equal(searchButton.disabled, false);

    const emptyTalentState = {
      ...stateWithBothPools,
      officers: stateWithBothPools.officers.map((officer) =>
        officer.status === 'free' ? { ...officer, locationProvinceId: 'suruga' } : officer,
      ),
    };
    const disabledCard = buildProvinceTalentSection(
      'owari',
      emptyTalentState,
      content,
      engine,
      { selectedSearcherId: 'kinoshita-hideyoshi', confirmingSearch: false },
      {
        onSelectSearcher() {},
        onRequestSearch() {},
        onCancelSearch() {},
        onConfirmSearch() {},
      },
    ) as unknown as FakeElement;

    const disabledButton = disabledCard.querySelector('button[data-focus-key="request-search-talent"]');
    assert.ok(disabledButton !== null);
    assert.equal(disabledButton.disabled, true);
    assert.equal(disabledCard.textContent.includes('這裡目前沒有在野人才。'), true);
  } finally {
    dom.restore();
  }
});

test('尋才登用成功時記錄於 session 並顯示立繪替代字、名字、兵種、能力與人才庫類型', () => {
  const dom = installFakeDom();
  try {
    const content = loadSampleContent();
    const engine = createStrategyEngine(battleEngine);
    const saveStore = createFakeSaveStore();
    const session = createStrategySession({
      strategyEngine: engine,
      saveStore: saveStore.store,
      content,
      onChange() {},
    });

    session.startNewCampaign(11);
    const sequence = session.getSnapshot().commandSequence;
    const submitted = session.submitCommand(
      { kind: 'search-talent', provinceId: 'owari', officerId: 'kinoshita-hideyoshi' },
      sequence,
    );
    assert.equal(submitted, true);

    const snapshot = session.getSnapshot();
    assert.ok(snapshot.recruitedTalent !== null);
    assert.equal(snapshot.recruitedTalent.officerId, 'settled-talent');
    assert.equal(snapshot.recruitedTalent.isRoaming, false);

    const overlay = createTalentRecruitedOverlay({
      content,
      contentAddress: '/content/sengoku',
      state: snapshot.state,
      provinceId: snapshot.recruitedTalent.provinceId,
      searcherId: snapshot.recruitedTalent.searcherId,
      officerId: snapshot.recruitedTalent.officerId,
      isRoaming: snapshot.recruitedTalent.isRoaming,
      onClose() {},
    }) as unknown as FakeElement;

    assert.equal(overlay.textContent.includes('固定人才'), true);
    assert.equal(overlay.textContent.includes('足輕'), true);
    assert.equal(overlay.textContent.includes('攻'), true);
    assert.equal(overlay.textContent.includes('防'), true);
    assert.equal(overlay.textContent.includes('知'), true);
    assert.equal(overlay.textContent.includes('速'), true);
    const portraitInitial = overlay.querySelector('.portrait-initial');
    assert.ok(portraitInitial !== null);
    assert.equal(portraitInitial.textContent, '固');

    session.dismissRecruitedTalent();
    assert.equal(session.getSnapshot().recruitedTalent, null);
  } finally {
    dom.restore();
  }
});

test('畫面全面改用養兵負擔並顯示設定說明，勸誘俘虜顯示負擔與收入變化且不再阻擋', () => {
  const dom = installFakeDom();
  try {
    const content = loadSampleContent();
    const engine = createStrategyEngine(battleEngine);
    const initial = engine.createCampaign(content, 11).state;
    const stateWithCaptive = {
      ...initial,
      officers: initial.officers.map((officer) =>
        officer.officerId === 'matsudaira-motoyasu'
          ? { ...officer, status: 'captive' as const, factionId: 'oda' }
          : officer,
      ),
    };

    const options = buildStrategyScreenOptions({
      content,
      strategyEngine: engine,
      state: stateWithCaptive,
      selection: { kind: 'officer', officerId: 'oda-nobunaga' },
    });
    const screen = renderStrategyScreen(dom.root as unknown as HTMLElement, options) as unknown as FakeElement;
    assert.equal(screen.textContent.includes('養兵負擔 23／國力 25'), true);
    assert.equal(screen.textContent.includes('COST'), false);

    const tooltip = screen.querySelector('#upkeep-metric-tooltip');
    assert.ok(tooltip !== null);
    assert.equal(
      tooltip.textContent,
      '武將越多、越強，負擔越高。超過國力時，每超過 1 點，收入就減少 5%。建設和佔領可以提高國力。',
    );

    const captivePanel = buildCaptiveDetailPanel(
      'matsudaira-motoyasu',
      buildStrategyScreenOptions({
        content,
        strategyEngine: engine,
        state: stateWithCaptive,
        leftTab: 'captives',
        selection: { kind: 'captive', officerId: 'matsudaira-motoyasu' },
      }),
    ) as unknown as FakeElement;

    assert.equal(captivePanel.textContent.includes('養兵負擔'), true);
    assert.equal(captivePanel.textContent.includes('COST'), false);
    assert.equal(captivePanel.textContent.includes('23 → 31'), true);
    assert.equal(captivePanel.textContent.includes('+250 → +175'), true);

    const persuadeButton = captivePanel.querySelector('button[data-focus-key="request-persuade"]');
    assert.ok(persuadeButton !== null);
    assert.equal(persuadeButton.disabled, false);
  } finally {
    dom.restore();
  }
});

test('武將清單支援依可行動、兵種、戰力排序，並可只看可行動的武將', () => {
  const dom = installFakeDom();
  try {
    const content = loadSampleContent();
    const engine = createStrategyEngine(battleEngine);
    const initial = engine.createCampaign(content, 11).state;

    const baseOfficer = initial.officers.find((entry) => entry.officerId === 'oda-nobunaga')!;
    const troopTypeIds = content.troopTypes.map((entry) => entry.id);
    const manyOfficers: OfficerState[] = Array.from({ length: 24 }, (_, index) => ({
      ...baseOfficer,
      officerId: `test-officer-${index + 1}`,
      name: `測試武將${index + 1}`,
      factionId: 'oda',
      originalFactionId: 'oda',
      status: 'serving',
      troopTypeId: troopTypeIds[index % troopTypeIds.length]!,
      troops: index === 2 ? 0 : 500 + index * 20,
      troopLimit: 1000,
      hasActed: index % 3 === 0,
      availableFromTurn: index === 1 ? 3 : 1,
    }));

    const onlyAvailable = sortAndFilterPlayerOfficers(manyOfficers, {
      currentTurn: 1,
      sortMode: 'availability',
      onlyAvailable: true,
      content,
      strategyEngine: engine,
    });
    assert.equal(
      onlyAvailable.every(
        (officer) => !officer.hasActed && officer.availableFromTurn <= 1 && officer.troops > 0,
      ),
      true,
    );
    assert.equal(onlyAvailable.length, 14);

    const byAvailability = sortAndFilterPlayerOfficers(manyOfficers, {
      currentTurn: 1,
      sortMode: 'availability',
      onlyAvailable: false,
      content,
      strategyEngine: engine,
    });
    assert.equal(byAvailability.length, 24);
    assert.equal(byAvailability[0]?.hasActed, false);
    assert.equal(byAvailability[byAvailability.length - 1]?.availableFromTurn, 3);

    const byTroopType = sortAndFilterPlayerOfficers(manyOfficers, {
      currentTurn: 1,
      sortMode: 'troop-type',
      onlyAvailable: false,
      content,
      strategyEngine: engine,
    });
    const troopIndexes = byTroopType.map((officer) => troopTypeIds.indexOf(officer.troopTypeId));
    for (let index = 1; index < troopIndexes.length; index += 1) {
      assert.ok(troopIndexes[index]! >= troopIndexes[index - 1]!);
    }

    const byStrength = sortAndFilterPlayerOfficers(manyOfficers, {
      currentTurn: 1,
      sortMode: 'strength',
      onlyAvailable: false,
      content,
      strategyEngine: engine,
    });
    assert.ok(byStrength[0]!.troops >= byStrength[byStrength.length - 1]!.troops);

    const largeState = {
      ...initial,
      officers: manyOfficers,
    };
    const screen = renderStrategyScreen(
      dom.root as unknown as HTMLElement,
      buildStrategyScreenOptions({
        content,
        strategyEngine: engine,
        state: largeState,
        officerSortMode: 'strength',
        showOnlyAvailableOfficers: true,
      }),
    ) as unknown as FakeElement;

    const renderedCards = screen.querySelectorAll('.roster-scroll-list button.roster-card');
    assert.equal(renderedCards.length, 14);
    assert.ok(screen.querySelector('button[data-focus-key="officer-sort-availability"]') !== null);
    assert.ok(screen.querySelector('button[data-focus-key="officer-sort-troop-type"]') !== null);
    assert.ok(screen.querySelector('button[data-focus-key="officer-sort-strength"]') !== null);
    assert.ok(screen.querySelector('input[data-focus-key="officer-filter-available"]') !== null);
  } finally {
    dom.restore();
  }
});

function createRearState(content: ReturnType<typeof loadSampleContent>) {
  const engine = createStrategyEngine(battleEngine);
  const initial = engine.createCampaign(content, 11).state;
  const playerFactionId = content.campaign!.scenario.playerFactionId;
  const waiting = initial.officers.find(
    (entry) => entry.factionId === playerFactionId && entry.status === 'serving',
  )!;
  const state = {
    ...initial,
    officers: initial.officers.map((entry) =>
      entry === waiting ? { ...entry, locationProvinceId: '' } : entry,
    ),
  };
  return { state, waiting, playerFactionId };
}

test('有人在後方待命時地圖上有可以直接點的牌子', () => {
  const dom = installFakeDom();
  try {
    const content = loadSampleContent();
    const { state } = createRearState(content);
    let selectedCount = 0;
    const options = buildStrategyScreenOptions({ content, state, onSelectRear: () => { selectedCount += 1; } });
    const shell = renderStrategyScreen(dom.root as unknown as HTMLElement, options) as unknown as FakeElement;
    const sign = shell.querySelector('.strategy-map-panel .rear-sign');
    assert.ok(sign !== null);
    assert.match(sign.textContent, /後方待命.*1 人/);
    sign.click();
    assert.equal(selectedCount, 1);

    const withoutWaiting = buildStrategyScreenOptions({ content });
    const plainShell = renderStrategyScreen(dom.root as unknown as HTMLElement, withoutWaiting) as unknown as FakeElement;
    assert.ok(plainShell.querySelector('.rear-sign') === null);
  } finally {
    dom.restore();
  }
});

test('名單可以逐城收合，收合後仍看得到人數與可行動人數', () => {
  const dom = installFakeDom();
  try {
    const content = loadSampleContent();
    const { state, waiting } = createRearState(content);
    const changes: string[][] = [];
    const render = (collapsedProvinceIds: string[]): FakeElement =>
      renderStrategyScreen(
        dom.root as unknown as HTMLElement,
        buildStrategyScreenOptions({
          content,
          state,
          collapsedProvinceIds,
          onChangeCollapsedProvinces: (ids) => { changes.push(ids); },
        }),
      ) as unknown as FakeElement;

    const opened = render([]);
    const cardSelector = `[data-focus-key="roster-officer-${waiting.officerId}"]`;
    assert.ok(opened.querySelector(cardSelector) !== null);
    opened.querySelector('[data-focus-key="roster-fold-rear"]')!.click();
    assert.deepEqual(changes.at(-1), ['']);
    opened.querySelector('[data-focus-key="roster-fold-all"]')!.click();
    assert.ok(changes.at(-1)!.length > 1);

    const closed = render(['']);
    assert.ok(closed.querySelector(cardSelector) === null);
    assert.match(closed.querySelector('[data-focus-key="roster-group-rear"]')!.textContent, /1 人.*可行動 1/);
    closed.querySelector('[data-focus-key="roster-fold-rear"]')!.click();
    assert.deepEqual(changes.at(-1), []);

    const allClosed = render(changes[1]!);
    assert.equal(allClosed.querySelector('[data-focus-key="roster-fold-all"]')!.textContent, '全部展開');
    assert.match(allClosed.querySelector('.roster-scroll-list')!.textContent, /武將 \d+／\d+｜可行動 \d+/);
    allClosed.querySelector('[data-focus-key="roster-fold-all"]')!.click();
    assert.deepEqual(changes.at(-1), []);
  } finally {
    dom.restore();
  }
});
