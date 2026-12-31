import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GameContent } from '../../source/contracts/content.ts';
import type { OfficerState, StrategyState } from '../../source/contracts/strategy.ts';
import { formatInteger } from '../../source/game/battle-formatters.ts';
import { buildCaptiveDetailPanel } from '../../source/game/render-captive-detail.ts';
import { renderFormationScreen } from '../../source/game/render-formation-screen.ts';
import { createTalentRecruitedOverlay } from '../../source/game/render-strategy-overlays.ts';
import {
  renderStrategyScreen,
  type StrategyScreenOptions,
} from '../../source/game/render-strategy-screen.ts';
import { renderScenarioIntroScreen } from '../../source/game/render-title-screen.ts';
import { resolvePracticeRoster } from '../../source/game/practice-roster.ts';
import { forecastSiege } from '../../source/game/siege-summary.ts';
import {
  buildTopBarDisplay,
  formatStrategyEvent,
} from '../../source/game/strategy-formatters.ts';
import { installFakeDom, type FakeElement } from '../support/fake-dom.ts';
import { loadSampleContent, readSamplePracticeRosterText } from './support/sample-content.ts';
import { createStrategyEngine } from '../../source/rules/strategy/strategy-engine.ts';
import { battleEngine } from '../../source/rules/battle/battle-engine.ts';

function createGrowingActionPointContent(): GameContent {
  const content = loadSampleContent();
  return {
    ...content,
    campaign: {
      ...content.campaign!,
      settings: {
        ...content.campaign!.settings,
        baseActionPoints: 3,
        powerPerActionPoint: 25,
        maximumActionPoints: 8,
        scoutingGold: 50,
        scoutingTurns: 3,
        baseTroopLimit: 400,
        troopLimitPerLeadership: 100,
        troopLimitPerLevel: 100,
      },
      scenario: {
        ...content.campaign!.scenario,
        startingFactions: content.campaign!.scenario.startingFactions.map((entry) => ({
          ...entry,
          power: 35,
        })),
      },
    },
    characters: content.characters.map((character) =>
      character.id === 'oda-nobunaga'
        ? { ...character, leadership: 8 }
        : character.id === 'matsudaira-motoyasu'
          ? { ...character, leadership: 7 }
          : character,
    ),
  };
}

function buildStrategyOptions(
  overrides: Partial<StrategyScreenOptions> = {},
): StrategyScreenOptions {
  const content = overrides.content ?? createGrowingActionPointContent();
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
    selection: { kind: 'province', provinceId: 'mikawa' },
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
    onConfirmScout() {},
    onChangeOfficerSortMode() {},
    onToggleOnlyAvailableOfficers() {},
    onOpenSaveDialog() {},
    onOpenLoadDialog() {},
    onRequestEndTurn() {},
    ...overrides,
  };
}

test('沒有情報時畫面、領國資料與進攻戰力比較不出現敵方戰力與國力數字，進攻仍可執行並提醒戰力不明', () => {
  const dom = installFakeDom();
  try {
    const content = createGrowingActionPointContent();
    const engine = createStrategyEngine(battleEngine);
    const state = engine.createCampaign(content, 11).state;
    const enemySummary = engine.summarizeFaction(state, 'imagawa', content);
    const enemyStrengthText = formatInteger(enemySummary.strength);
    const enemyPowerText = formatInteger(enemySummary.power);
    const distinctEnemyState: StrategyState = {
      ...state,
      factions: state.factions.map((faction) =>
        faction.factionId === 'imagawa' ? { ...faction, power: 47 } : faction,
      ),
    };
    const distinctSummary = engine.summarizeFaction(distinctEnemyState, 'imagawa', content);
    const distinctStrengthText = formatInteger(distinctSummary.strength);
    assert.ok(distinctSummary.strength > 0);
    assert.notEqual(enemyPowerText, '47');

    const preview = forecastSiege(
      distinctEnemyState,
      'mikawa',
      [['oda-nobunaga']],
      content,
      engine,
    );
    assert.equal(preview.enemyStrength, null);

    const unscoutedScreen = renderStrategyScreen(
      dom.root as unknown as HTMLElement,
      buildStrategyOptions({
        content,
        strategyEngine: engine,
        state: distinctEnemyState,
        selection: { kind: 'province', provinceId: 'mikawa' },
      }),
    ) as unknown as FakeElement;

    assert.equal(unscoutedScreen.textContent.includes(distinctStrengthText), false);
    assert.equal(unscoutedScreen.textContent.includes(enemyStrengthText), false);
    assert.equal(unscoutedScreen.textContent.includes('47'), false);
    assert.equal(unscoutedScreen.textContent.includes('尚未偵查'), true);
    assert.equal(unscoutedScreen.textContent.includes('尚未偵查，敵方戰力不明'), true);

    const attackButton = unscoutedScreen.querySelector('button[data-focus-key="request-attack"]');
    assert.ok(attackButton !== null);
    assert.equal(attackButton.disabled, false);
  } finally {
    dom.restore();
  }
});

test('有情報時顯示到期回合、國力、戰力、敵將與在野武將名單，同勢力另一領國只顯示國力，地圖有非顏色標示', () => {
  const dom = installFakeDom();
  try {
    const content = createGrowingActionPointContent();
    const engine = createStrategyEngine(battleEngine);
    const initial = engine.createCampaign(content, 11).state;
    const preparedState: StrategyState = {
      ...initial,
      factions: initial.factions.map((faction) =>
        faction.factionId === 'imagawa' ? { ...faction, power: 47 } : faction,
      ),
      officers: initial.officers.map((officer) => {
        if (officer.officerId === 'imagawa-cavalry-captain') {
          return { ...officer, availableFromTurn: 4 };
        }
        if (officer.officerId === 'settled-talent') {
          return { ...officer, status: 'free', locationProvinceId: 'mikawa' };
        }
        return officer;
      }),
    };

    const scoutedStep = engine.applyCommand(
      preparedState,
      { kind: 'scout', provinceId: 'mikawa' },
      content,
    );
    const scoutedState = scoutedStep.state;
    const intel = engine.inspectProvince(scoutedState, 'mikawa', content);
    assert.ok(intel !== null);

    const logText = formatStrategyEvent(scoutedStep.events[0]!, scoutedState, content);
    assert.equal(logText.includes('三河'), true);
    assert.equal(logText.includes('3'), true);
    assert.equal(logText.includes('50'), true);
    assert.equal(logText.includes('mikawa'), false);

    const mikawaScreen = renderStrategyScreen(
      dom.root as unknown as HTMLElement,
      buildStrategyOptions({
        content,
        strategyEngine: engine,
        state: scoutedState,
        selection: { kind: 'province', provinceId: 'mikawa' },
      }),
    ) as unknown as FakeElement;

    assert.equal(mikawaScreen.textContent.includes('第 3 回合'), true);
    assert.equal(mikawaScreen.textContent.includes('47'), true);
    assert.equal(mikawaScreen.textContent.includes(formatInteger(intel.strength)), true);
    assert.equal(mikawaScreen.textContent.includes('松平元康'), true);
    assert.equal(mikawaScreen.textContent.includes('足輕'), true);
    assert.equal(mikawaScreen.textContent.includes('可出戰'), true);
    assert.equal(mikawaScreen.textContent.includes('今川騎馬大將'), true);
    assert.equal(mikawaScreen.textContent.includes('無法出戰'), true);
    assert.equal(mikawaScreen.textContent.includes('固定人才'), true);
    assert.equal(mikawaScreen.textContent.includes('統御 5'), true);
    assert.equal(mikawaScreen.textContent.includes('尚未偵查，敵方戰力不明'), false);

    const mikawaNode = mikawaScreen.querySelector('button[data-focus-key="province-mikawa"]');
    assert.ok(mikawaNode !== null);
    assert.equal(mikawaNode.classList.contains('is-scouted'), true);
    assert.ok(mikawaNode.querySelector('.province-scouted-badge') !== null);
    assert.equal(mikawaNode.textContent.includes('已偵查'), true);

    const surugaScreen = renderStrategyScreen(
      dom.root as unknown as HTMLElement,
      buildStrategyOptions({
        content,
        strategyEngine: engine,
        state: scoutedState,
        selection: { kind: 'province', provinceId: 'suruga' },
      }),
    ) as unknown as FakeElement;

    assert.equal(surugaScreen.textContent.includes('47'), true);
    assert.equal(engine.inspectProvince(scoutedState, 'suruga', content), null);
    assert.equal(surugaScreen.textContent.includes(formatInteger(intel.strength)), false);
    assert.equal(surugaScreen.textContent.includes('尚未偵查'), false);

    const emptyTalentState: StrategyState = {
      ...scoutedState,
      officers: scoutedState.officers.map((officer) =>
        officer.status === 'free' ? { ...officer, locationProvinceId: 'owari' } : officer,
      ),
    };
    const emptyTalentScreen = renderStrategyScreen(
      dom.root as unknown as HTMLElement,
      buildStrategyOptions({
        content,
        strategyEngine: engine,
        state: emptyTalentState,
        selection: { kind: 'province', provinceId: 'mikawa' },
      }),
    ) as unknown as FakeElement;

    assert.equal(emptyTalentScreen.textContent.includes('目前沒有在野武將'), true);
  } finally {
    dom.restore();
  }
});

test('偵查在情報有效、行動點不足或金錢不足時停用並說明原因，且可確認後執行偵查', () => {
  const dom = installFakeDom();
  try {
    const content = createGrowingActionPointContent();
    const engine = createStrategyEngine(battleEngine);
    const baseState = engine.createCampaign(content, 11).state;

    let confirmedProvinceId: string | null = null;
    const confirmScreen = renderStrategyScreen(
      dom.root as unknown as HTMLElement,
      buildStrategyOptions({
        content,
        strategyEngine: engine,
        state: baseState,
        selection: { kind: 'province', provinceId: 'suruga' },
        pendingConfirmation: { kind: 'scout', provinceId: 'suruga' },
        onConfirmScout(provinceId) {
          confirmedProvinceId = provinceId;
        },
      }),
    ) as unknown as FakeElement;

    assert.equal(confirmScreen.textContent.includes('50'), true);
    assert.equal(confirmScreen.textContent.includes('3 回合'), true);
    const confirmButton = confirmScreen.querySelector('button[data-focus-key="confirm-scout"]');
    assert.ok(confirmButton !== null);
    confirmButton.click();
    assert.equal(confirmedProvinceId, 'suruga');

    const activeIntelState = engine.applyCommand(
      baseState,
      { kind: 'scout', provinceId: 'mikawa' },
      content,
    ).state;
    const activeIntelScreen = renderStrategyScreen(
      dom.root as unknown as HTMLElement,
      buildStrategyOptions({
        content,
        strategyEngine: engine,
        state: activeIntelState,
        selection: { kind: 'province', provinceId: 'mikawa' },
      }),
    ) as unknown as FakeElement;
    const scoutButtonActive = activeIntelScreen.querySelector('button[data-focus-key="request-scout"]');
    assert.equal(scoutButtonActive, null);
    assert.equal(activeIntelScreen.textContent.includes('敵情（有效至第 3 回合）'), true);

    const noActionPointsState: StrategyState = { ...baseState, actionPoints: 0 };
    const noActionScreen = renderStrategyScreen(
      dom.root as unknown as HTMLElement,
      buildStrategyOptions({
        content,
        strategyEngine: engine,
        state: noActionPointsState,
        selection: { kind: 'province', provinceId: 'mikawa' },
      }),
    ) as unknown as FakeElement;
    const scoutButtonNoAp = noActionScreen.querySelector('button[data-focus-key="request-scout"]');
    assert.ok(scoutButtonNoAp !== null);
    assert.equal(scoutButtonNoAp.disabled, true);
    assert.equal(noActionScreen.textContent.includes('行動點'), true);

    const noGoldState: StrategyState = {
      ...baseState,
      factions: baseState.factions.map((faction) =>
        faction.factionId === 'oda' ? { ...faction, gold: 20 } : faction,
      ),
    };
    const noGoldScreen = renderStrategyScreen(
      dom.root as unknown as HTMLElement,
      buildStrategyOptions({
        content,
        strategyEngine: engine,
        state: noGoldState,
        selection: { kind: 'province', provinceId: 'mikawa' },
      }),
    ) as unknown as FakeElement;
    const scoutButtonNoGold = noGoldScreen.querySelector('button[data-focus-key="request-scout"]');
    assert.ok(scoutButtonNoGold !== null);
    assert.equal(scoutButtonNoGold.disabled, true);
    assert.equal(noGoldScreen.textContent.includes('金錢不足'), true);
  } finally {
    dom.restore();
  }
});

test('行動點說明顯示下一門檻與已達上限兩種情況，且新局介紹改用新設定不寫死 4 點', () => {
  const dom = installFakeDom();
  try {
    const content = createGrowingActionPointContent();
    const engine = createStrategyEngine(battleEngine);
    const initial = engine.createCampaign(content, 11).state;

    const growingDisplay = buildTopBarDisplay(initial, content, engine);
    assert.equal(growingDisplay.actionPointsText, '行動點 4');
    assert.equal(growingDisplay.actionPointsHintText, '下回合有 4 點行動。國力 50 時增加為 5 點。');

    const growingScreen = renderStrategyScreen(
      dom.root as unknown as HTMLElement,
      buildStrategyOptions({ content, strategyEngine: engine, state: initial }),
    ) as unknown as FakeElement;
    assert.equal(growingScreen.textContent.includes('行動點 4'), true);
    assert.equal(growingScreen.textContent.includes('國力 50 時增加為 5 點'), true);

    const maxPowerState: StrategyState = {
      ...initial,
      actionPoints: 8,
      factions: initial.factions.map((faction) =>
        faction.factionId === 'oda' ? { ...faction, power: 150 } : faction,
      ),
    };
    const maxDisplay = buildTopBarDisplay(maxPowerState, content, engine);
    assert.equal(maxDisplay.actionPointsText, '行動點 8');
    assert.equal(maxDisplay.actionPointsHintText, '下回合有 8 點行動，已達上限。');

    const maxScreen = renderStrategyScreen(
      dom.root as unknown as HTMLElement,
      buildStrategyOptions({ content, strategyEngine: engine, state: maxPowerState }),
    ) as unknown as FakeElement;
    assert.equal(maxScreen.textContent.includes('行動點 8'), true);
    assert.equal(maxScreen.textContent.includes('已達上限'), true);

    const customIntroContent: GameContent = {
      ...content,
      campaign: {
        ...content.campaign!,
        settings: {
          ...content.campaign!.settings,
          baseActionPoints: 2,
          powerPerActionPoint: 30,
          maximumActionPoints: 7,
        },
        scenario: {
          ...content.campaign!.scenario,
          startingFactions: content.campaign!.scenario.startingFactions.map((entry) =>
            entry.factionId === 'oda' ? { ...entry, power: 30 } : entry,
          ),
        },
      },
    };
    renderScenarioIntroScreen(dom.root as unknown as HTMLElement, {
      content: customIntroContent,
      problems: [],
      problemsExpanded: false,
      onToggleProblems() {},
      onSelectScenario() {},
      onConfirmStart() {},
      onReturnToTitle() {},
    });
    assert.equal(dom.root.textContent.includes('3 點'), true);
    assert.equal(dom.root.textContent.includes('30'), true);
    assert.equal(dom.root.textContent.includes('7 點'), true);
    assert.equal(dom.root.textContent.includes('4 點'), false);
  } finally {
    dom.restore();
  }
});

test('我方武將、俘虜、尋才登用與布陣畫面列出統御並說明兵力上限來源，且 7 名敵將清單不阻擋進攻按鈕', () => {
  const dom = installFakeDom();
  try {
    const content = createGrowingActionPointContent();
    const engine = createStrategyEngine(battleEngine);
    const initial = engine.createCampaign(content, 11).state;

    const officerScreen = renderStrategyScreen(
      dom.root as unknown as HTMLElement,
      buildStrategyOptions({
        content,
        strategyEngine: engine,
        state: initial,
        selection: { kind: 'officer', officerId: 'oda-nobunaga' },
      }),
    ) as unknown as FakeElement;
    assert.equal(officerScreen.textContent.includes('統御'), true);
    assert.equal(officerScreen.textContent.includes('統御 8，等級 1'), true);

    const captiveState: StrategyState = {
      ...initial,
      officers: initial.officers.map((officer) =>
        officer.officerId === 'matsudaira-motoyasu'
          ? { ...officer, status: 'captive', factionId: 'oda' }
          : officer,
      ),
    };
    const captivePanel = buildCaptiveDetailPanel(
      'matsudaira-motoyasu',
      buildStrategyOptions({
        content,
        strategyEngine: engine,
        state: captiveState,
        leftTab: 'captives',
        selection: { kind: 'captive', officerId: 'matsudaira-motoyasu' },
      }),
    ) as unknown as FakeElement;
    assert.equal(captivePanel.textContent.includes('統御'), true);
    assert.equal(captivePanel.textContent.includes('統御 7，等級 1'), true);

    const talentOverlay = createTalentRecruitedOverlay({
      content,
      contentAddress: '/content/sengoku',
      state: initial,
      provinceId: 'owari',
      searcherId: 'kinoshita-hideyoshi',
      officerId: 'oda-nobunaga',
      isRoaming: false,
      onClose() {},
    }) as unknown as FakeElement;
    assert.equal(talentOverlay.textContent.includes('統御'), true);
    assert.equal(talentOverlay.textContent.includes('統御 8，等級 1'), true);

    const practiceRoster = resolvePracticeRoster(readSamplePracticeRosterText(), content);
    renderFormationScreen(dom.root as unknown as HTMLElement, {
      content,
      contentAddress: '/content/sengoku',
      formation: practiceRoster.formation,
      problems: [],
      problemsExpanded: false,
      errorMessage: null,
      onToggleProblems() {},
      onClickPlayerSlot() {},
      onResetFormation() {},
      onStartBattle() {},
    });
    assert.equal(dom.root.textContent.includes('統御8'), true);

    const baseEnemy = initial.officers.find((entry) => entry.officerId === 'matsudaira-motoyasu')!;
    const sevenEnemyOfficers: OfficerState[] = Array.from({ length: 7 }, (_, index) => ({
      ...baseEnemy,
      officerId: `enemy-general-${index + 1}`,
      name: `今川猛將${index + 1}`,
      factionId: 'imagawa',
      status: 'serving',
      troops: 1100 - index * 50,
      troopLimit: 1100,
    }));
    const crowdedState = engine.applyCommand(
      {
        ...initial,
        officers: [
          ...initial.officers.filter((entry) => entry.factionId !== 'imagawa'),
          ...sevenEnemyOfficers,
        ],
      },
      { kind: 'scout', provinceId: 'mikawa' },
      content,
    ).state;

    const crowdedScreen = renderStrategyScreen(
      dom.root as unknown as HTMLElement,
      buildStrategyOptions({
        content,
        strategyEngine: engine,
        state: crowdedState,
        selection: { kind: 'province', provinceId: 'mikawa' },
      }),
    ) as unknown as FakeElement;

    const scoutedRows = crowdedScreen.querySelectorAll('.scouted-officer-item');
    assert.equal(scoutedRows.length, 7);
    const attackButton = crowdedScreen.querySelector('button[data-focus-key="request-attack"]');
    assert.ok(attackButton !== null);
    assert.equal(attackButton.disabled, false);
  } finally {
    dom.restore();
  }
});
