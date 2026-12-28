import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { OfficerState } from '../../source/contracts/strategy.ts';
import { sortAndFilterPlayerOfficers } from '../../source/game/officer-list.ts';
import { buildCaptiveDetailPanel } from '../../source/game/render-captive-detail.ts';
import {
  createDefenderChoiceOverlay,
  createTalentRecruitedOverlay,
} from '../../source/game/render-strategy-overlays.ts';
import {
  renderStrategyScreen,
  type StrategyScreenOptions,
} from '../../source/game/render-strategy-screen.ts';
import { buildProvinceTalentSection } from '../../source/game/render-talent-panel.ts';
import { createStrategySession } from '../../source/game/strategy-session.ts';
import { installFakeDom, type FakeElement } from '../editor/support/fake-dom.ts';
import { createFakeSaveStore } from './support/fake-save-store.ts';
import { loadInvasionContent, loadSampleContent } from './support/sample-content.ts';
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
    selectedAttackerIds: [],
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
    onToggleAttacker() {},
    onChangeReplenishAmount() {},
    onSubmitReplenish() {},
    onSelectPersuader() {},
    onSetPendingConfirmation() {},
    onConfirmAttack() {},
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

test('防守選擇視窗標示疲勞標籤與休息說明，且僅剩疲勞武將時仍可出戰防守', () => {
  const dom = installFakeDom();
  try {
    const content = loadInvasionContent();
    const engine = createStrategyEngine(battleEngine);
    let state = engine.createCampaign(content, 11).state;
    state = {
      ...state,
      officers: state.officers.map((officer) =>
        officer.officerId === 'oda-nobunaga' || officer.officerId === 'maeda-toshiie'
          ? { ...officer, hasActed: true }
          : officer,
      ),
    };
    const attackedState = engine.applyCommand(state, { kind: 'end-turn' }, content).state;
    assert.equal(attackedState.phase, 'choosing-defenders');

    const mixedOverlay = createDefenderChoiceOverlay({
      content,
      contentAddress: '/content/sengoku',
      state: attackedState,
      strategyEngine: engine,
      selectedDefenderIds: ['kinoshita-hideyoshi'],
      confirmingAbandon: false,
      errorMessage: null,
      onToggleDefender() {},
      onReplenishDefenders() {},
      onConfirmDefend() {},
      onRequestAbandon() {},
      onCancelAbandon() {},
      onConfirmAbandon() {},
    }) as unknown as FakeElement;

    const optionButtons = mixedOverlay.querySelectorAll('button.officer-picker-item');
    assert.equal(optionButtons.length, 3);
    assert.equal(optionButtons[0]?.textContent.includes('木下秀吉'), true);
    assert.equal(optionButtons[0]?.textContent.includes('疲勞'), false);
    assert.equal(optionButtons[1]?.textContent.includes('織田信長'), true);
    assert.equal(optionButtons[1]?.textContent.includes('疲勞'), true);
    assert.equal(mixedOverlay.textContent.includes('參加防守後，下回合必須休息'), true);

    const allTiredState = {
      ...attackedState,
      officers: attackedState.officers.map((officer) =>
        officer.factionId === 'oda' && officer.status === 'serving'
          ? { ...officer, hasActed: true }
          : officer,
      ),
    };
    const tiredOnlyOverlay = createDefenderChoiceOverlay({
      content,
      contentAddress: '/content/sengoku',
      state: allTiredState,
      strategyEngine: engine,
      selectedDefenderIds: ['oda-nobunaga'],
      confirmingAbandon: false,
      errorMessage: null,
      onToggleDefender() {},
      onReplenishDefenders() {},
      onConfirmDefend() {},
      onRequestAbandon() {},
      onCancelAbandon() {},
      onConfirmAbandon() {},
    }) as unknown as FakeElement;

    const confirmButton = tiredOnlyOverlay.querySelector('button[data-focus-key="defender-confirm"]');
    assert.ok(confirmButton !== null);
    assert.equal(confirmButton.disabled, false);
  } finally {
    dom.restore();
  }
});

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
