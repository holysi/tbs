import { calculateDefeatExperience } from '../../source/rules/dungeon/enemies.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { StrategyEvent } from '../../source/contracts/strategy.ts';
import { createCampaignFlow } from '../../source/game/campaign-flow.ts';
import { buildDungeonResultSummary, summarizeDuelCommands } from '../../source/game/duel-formatters.ts';
import { createDungeonSession } from '../../source/game/dungeon-session.ts';
import {
  buildOfficerAdventureSection,
  buildProvinceAdventureSection,
  type AdventurePanelCallbacks,
} from '../../source/game/render-adventure-panels.ts';
import { buildCaptiveDetailPanel } from '../../source/game/render-captive-detail.ts';
import { renderDuelScreen } from '../../source/game/render-duel-screen.ts';
import { renderDungeonScreen } from '../../source/game/render-dungeon-screen.ts';
import {
  renderStrategyScreen,
  type StrategyScreenOptions,
} from '../../source/game/render-strategy-screen.ts';
import { buildProvinceTalentSection } from '../../source/game/render-talent-panel.ts';
import { createStoryOverlay } from '../../source/game/render-story-gallery-overlays.ts';
import { extractStoryQueueItems } from '../../source/game/story-queue.ts';
import { formatStrategyEvent } from '../../source/game/strategy-formatters.ts';
import { FakeEvent, installFakeDom, type FakeElement } from '../support/fake-dom.ts';
import { createCollectionStore } from '../../source/save/collection-store.ts';
import { createMemoryStorage } from './support/memory-storage.ts';
import { createFakeSaveStore } from './support/fake-save-store.ts';
import { loadSampleContent } from './support/sample-content.ts';
import { createStrategyEngine } from '../../source/rules/strategy/strategy-engine.ts';
import { battleEngine } from '../../source/rules/battle/battle-engine.ts';
import { createDungeonEngine } from '../../source/rules/dungeon/dungeon-engine.ts';
import { duelEngine } from '../../source/rules/duel/duel-engine.ts';

function createNoopAdventureCallbacks(): AdventurePanelCallbacks {
  return {
    onSelectExplorer() {},
    onRequestExplore() {},
    onCancelExplore() {},
    onConfirmExplore() {},
    onSelectDungeon() {},
    onToggleDungeonOfficer() {},
    onRequestEnterDungeon() {},
    onCancelEnterDungeon() {},
    onConfirmEnterDungeon() {},
    onInteractOfficer() {},
    onUnequipOfficer() {},
    onTogglePermitEnabled() {},
    onOpenItemsForOfficer() {},
  };
}

function buildStrategyOptions(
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
    selection: { kind: 'officer', officerId: 'oda-nobunaga' },
    pickedOfficerIds: [],
    replenishAmount: 100,
    selectedPersuaderId: null,
    pendingConfirmation: null,
    officerSortMode: 'availability',
    showOnlyAvailableOfficers: false,
    onToggleProblems() {},
    onQuickLoad() {},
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

test('鍛鍊顯示花費、經驗與升級需求，滿級、金錢不足或行動點不足時停用並說明原因', () => {
  const dom = installFakeDom();
  try {
    const content = loadSampleContent();
    const engine = createStrategyEngine(battleEngine);
    const baseState = engine.createCampaign(content, 11).state;

    const normalState = {
      ...baseState,
      officers: baseState.officers.map((officer) =>
        officer.officerId === 'oda-nobunaga' ? { ...officer, experience: 35 } : officer,
      ),
    };
    const normalScreen = renderStrategyScreen(
      dom.root as unknown as HTMLElement,
      buildStrategyOptions({ content, strategyEngine: engine, state: normalState }),
    ) as unknown as FakeElement;

    assert.equal(normalScreen.textContent.includes('鍛鍊'), true);
    assert.equal(normalScreen.textContent.includes('150'), true);
    assert.equal(normalScreen.textContent.includes('80'), true);
    assert.equal(normalScreen.textContent.includes('35 / 100'), true);
    assert.equal(normalScreen.textContent.includes('65'), true);

    const trainButton = normalScreen.querySelector('button[data-focus-key="request-train"]');
    assert.ok(trainButton !== null);
    assert.equal(trainButton.disabled, false);

    const trainedOfficerIds: string[] = [];
    const confirmTrainScreen = renderStrategyScreen(
      dom.root as unknown as HTMLElement,
      buildStrategyOptions({
        content,
        strategyEngine: engine,
        state: normalState,
        pendingConfirmation: { kind: 'train', officerId: 'oda-nobunaga' },
        onConfirmTrain(officerId) {
          trainedOfficerIds.push(officerId);
        },
      }),
    ) as unknown as FakeElement;
    const confirmTrainButton = confirmTrainScreen.querySelector(
      'button[data-focus-key="confirm-train"]',
    );
    assert.ok(confirmTrainButton !== null);
    confirmTrainButton.click();
    assert.deepEqual(trainedOfficerIds, ['oda-nobunaga']);

    const maxLevelState = {
      ...normalState,
      officers: normalState.officers.map((officer) =>
        officer.officerId === 'oda-nobunaga' ? { ...officer, level: 10, experience: 0 } : officer,
      ),
    };
    const maxLevelScreen = renderStrategyScreen(
      dom.root as unknown as HTMLElement,
      buildStrategyOptions({ content, strategyEngine: engine, state: maxLevelState }),
    ) as unknown as FakeElement;
    const maxLevelButton = maxLevelScreen.querySelector('button[data-focus-key="request-train"]');
    assert.ok(maxLevelButton !== null);
    assert.equal(maxLevelButton.disabled, true);
    assert.equal(maxLevelScreen.textContent.includes('武將已達等級上限。'), true);

    const lowGoldState = {
      ...normalState,
      factions: normalState.factions.map((faction) =>
        faction.factionId === 'oda' ? { ...faction, gold: 50 } : faction,
      ),
    };
    const lowGoldScreen = renderStrategyScreen(
      dom.root as unknown as HTMLElement,
      buildStrategyOptions({ content, strategyEngine: engine, state: lowGoldState }),
    ) as unknown as FakeElement;
    const lowGoldButton = lowGoldScreen.querySelector('button[data-focus-key="request-train"]');
    assert.ok(lowGoldButton !== null);
    assert.equal(lowGoldButton.disabled, true);
    assert.equal(lowGoldScreen.textContent.includes('金錢不足'), true);

    const noActionPointsState = {
      ...normalState,
      actionPoints: 0,
    };
    const noActionScreen = renderStrategyScreen(
      dom.root as unknown as HTMLElement,
      buildStrategyOptions({ content, strategyEngine: engine, state: noActionPointsState }),
    ) as unknown as FakeElement;
    const noActionButton = noActionScreen.querySelector('button[data-focus-key="request-train"]');
    assert.ok(noActionButton !== null);
    assert.equal(noActionButton.disabled, true);
    assert.equal(noActionScreen.textContent.includes('行動點數不足'), true);
  } finally {
    dom.restore();
  }
});

test('建設、探索、尋才與勸誘的說明皆從設定讀取並顯示執行武將得到的經驗值', () => {
  const dom = installFakeDom();
  try {
    const baseContent = loadSampleContent();
    const content = {
      ...baseContent,
      campaign: {
        ...baseContent.campaign!,
        settings: {
          ...baseContent.campaign!.settings,
          civilExperience: 45,
        },
      },
    };
    const engine = createStrategyEngine(battleEngine);
    const initial = engine.createCampaign(content, 11).state;
    const state = {
      ...initial,
      officers: initial.officers.map((officer) =>
        officer.officerId === 'matsudaira-motoyasu'
          ? { ...officer, status: 'captive' as const, factionId: 'oda' }
          : officer,
      ),
    };

    const officerScreen = renderStrategyScreen(
      dom.root as unknown as HTMLElement,
      buildStrategyOptions({ content, strategyEngine: engine, state }),
    ) as unknown as FakeElement;
    assert.equal(officerScreen.textContent.includes('執行武將得到 45 經驗值'), true);

    const exploreSection = buildProvinceAdventureSection(
      'owari',
      state,
      content,
      engine,
      {
        selectedExplorerId: 'oda-nobunaga',
        selectedDungeonId: null,
        selectedDungeonOfficerIds: [],
        confirmingExplore: false,
        confirmingDungeon: false,
      },
      createNoopAdventureCallbacks(),
    ) as unknown as FakeElement;
    assert.equal(exploreSection.textContent.includes('執行武將得到 45 經驗值'), true);

    const talentSection = buildProvinceTalentSection(
      'owari',
      state,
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
    assert.equal(talentSection.textContent.includes('執行武將得到 45 經驗值'), true);

    const captivePanel = buildCaptiveDetailPanel(
      'matsudaira-motoyasu',
      buildStrategyOptions({
        content,
        strategyEngine: engine,
        state,
        leftTab: 'captives',
        selection: { kind: 'captive', officerId: 'matsudaira-motoyasu' },
      }),
    ) as unknown as FakeElement;
    assert.equal(captivePanel.textContent.includes('執行武將得到 45 經驗值'), true);
  } finally {
    dom.restore();
  }
});

test('鍛鍊、升級與解鎖技能事件皆輸出繁體中文且不含內部代號，並產生解鎖提示', () => {
  const dom = installFakeDom();
  try {
    const content = loadSampleContent();
    const engine = createStrategyEngine(battleEngine);
    const state = engine.createCampaign(content, 11).state;

    const events: StrategyEvent[] = [
      { kind: 'officer-trained', officerId: 'oda-nobunaga', gold: 150 },
      { kind: 'level-gained', officerId: 'oda-nobunaga', level: 2, ability: 'attack' },
      { kind: 'skill-unlocked', officerId: 'kinoshita-hideyoshi', personalSkillId: 'spear-of-honor' },
    ];
    const texts = events.map((event) => formatStrategyEvent(event, state, content));

    assert.match(texts[0] ?? '', /織田信長.*鍛鍊.*150/);
    assert.doesNotMatch(texts[0] ?? '', /oda-nobunaga|officer-trained/);
    assert.match(texts[1] ?? '', /織田信長.*2.*攻/);
    assert.doesNotMatch(texts[1] ?? '', /oda-nobunaga|attack/);
    assert.match(texts[2] ?? '', /木下秀吉.*解鎖.*槍之又左/);
    assert.doesNotMatch(texts[2] ?? '', /kinoshita-hideyoshi|spear-of-honor/);

    const queueItems = extractStoryQueueItems([events[2]!], state, content);
    assert.equal(queueItems.length, 1);
    const view = queueItems[0]!;
    assert.equal(view.kind, 'skill-unlocked');

    const overlay = createStoryOverlay({
      content,
      contentAddress: '/content/sengoku',
      view,
      onAdvance() {},
      onSkipDialogue() {},
      onSelectChoice() {},
    }) as unknown as FakeElement;
    assert.equal(overlay.textContent.includes('木下秀吉'), true);
    assert.equal(overlay.textContent.includes('槍之又左'), true);
    assert.equal(overlay.textContent.includes('冷卻 3 次行動'), true);
  } finally {
    dom.restore();
  }
});

test('武將詳細資料列出全部個人技能，未解鎖技能顯示熟悉度需求與目前值', () => {
  const dom = installFakeDom();
  try {
    const content = loadSampleContent();
    const engine = createStrategyEngine(battleEngine);
    const initial = engine.createCampaign(content, 11).state;
    const hideyoshi = {
      ...initial.officers.find((entry) => entry.officerId === 'kinoshita-hideyoshi')!,
      familiarity: 35,
    };
    const state = {
      ...initial,
      officers: initial.officers.map((entry) =>
        entry.officerId === 'kinoshita-hideyoshi' ? hideyoshi : entry,
      ),
    };

    const section = buildOfficerAdventureSection(
      hideyoshi,
      state,
      content,
      engine,
      createNoopAdventureCallbacks(),
    ) as unknown as FakeElement;

    assert.equal(section.textContent.includes('急智'), true);
    assert.equal(section.textContent.includes('三段擊'), true);
    assert.equal(section.textContent.includes('槍之又左'), true);
    assert.equal(section.textContent.includes('熟悉度 60 解鎖（目前 35）'), true);
    assert.equal(section.textContent.includes('冷卻 3 次行動'), true);
  } finally {
    dom.restore();
  }
});

test('迷宮隊伍選擇顯示可用技能數量，並依是否已通關決定委任電腦按鈕與提示文字', () => {
  const dom = installFakeDom();
  try {
    const content = loadSampleContent();
    const engine = createStrategyEngine(battleEngine);
    const initial = engine.createCampaign(content, 11).state;
    const baseState = {
      ...initial,
      knownDungeonIds: ['abandoned-mine'],
      officers: initial.officers.map((entry) =>
        entry.officerId === 'kinoshita-hideyoshi' ? { ...entry, familiarity: 60 } : entry,
      ),
    };

    const unclearedSection = buildProvinceAdventureSection(
      'owari',
      baseState,
      content,
      engine,
      {
        selectedExplorerId: 'oda-nobunaga',
        selectedDungeonId: 'abandoned-mine',
        selectedDungeonOfficerIds: ['oda-nobunaga', 'kinoshita-hideyoshi'],
        confirmingExplore: false,
        confirmingDungeon: false,
      },
      createNoopAdventureCallbacks(),
    ) as unknown as FakeElement;

    const hideyoshiPicker = unclearedSection.querySelector(
      'button[data-focus-key="dungeon-officer-kinoshita-hideyoshi"]',
    );
    assert.ok(hideyoshiPicker !== null);
    assert.equal(hideyoshiPicker.textContent.includes('可用技能 3 個'), true);

    const manualButton = unclearedSection.querySelector('button[data-focus-key="request-enter-dungeon"]');
    assert.ok(manualButton !== null);
    assert.equal(manualButton.textContent.includes('親自攻略'), true);
    assert.equal(
      unclearedSection.querySelector('button[data-focus-key="request-delegate-dungeon"]'),
      null,
    );
    assert.equal(unclearedSection.textContent.includes('通關一次後可以委任'), true);

    const clearedState = {
      ...baseState,
      clearedDungeonIds: ['abandoned-mine'],
    };
    const clearedSection = buildProvinceAdventureSection(
      'owari',
      clearedState,
      content,
      engine,
      {
        selectedExplorerId: 'oda-nobunaga',
        selectedDungeonId: 'abandoned-mine',
        selectedDungeonOfficerIds: ['oda-nobunaga', 'kinoshita-hideyoshi'],
        confirmingExplore: false,
        confirmingDungeon: false,
      },
      createNoopAdventureCallbacks(),
    ) as unknown as FakeElement;

    const delegateButton = clearedSection.querySelector(
      'button[data-focus-key="request-delegate-dungeon"]',
    );
    assert.ok(delegateButton !== null);
    assert.equal(delegateButton.disabled, false);
    assert.equal(delegateButton.textContent.includes('委任電腦'), true);
    assert.equal(clearedSection.textContent.includes('委任會自動使用傷藥'), true);
    assert.equal(clearedSection.textContent.includes('自動撤退'), true);
  } finally {
    dom.restore();
  }
});

test('個人戰顯示三個技能按鈕與各自冷卻停用狀態，並支援數字鍵選擇技能與先選技能再選目標', () => {
  const dom = installFakeDom();
  try {
    const content = loadSampleContent();
    const strategyEngine = createStrategyEngine(battleEngine);
    const dungeonEngine = createDungeonEngine(duelEngine);

    const initial = strategyEngine.createCampaign(content, 11).state;
    const readyState = {
      ...initial,
      knownDungeonIds: ['abandoned-mine'],
      officers: initial.officers.map((entry) =>
        entry.officerId === 'kinoshita-hideyoshi'
          ? { ...entry, familiarity: 60, abilities: { ...entry.abilities, speed: 9 } }
          : entry,
      ),
    };
    const entered = strategyEngine.applyCommand(
      readyState,
      { kind: 'enter-dungeon', dungeonId: 'abandoned-mine', officerIds: ['kinoshita-hideyoshi'] },
      content,
    ).state;

    const setup = strategyEngine.createDungeonSetup(entered, content);
    assert.equal(setup.fighters[0]?.skills.length, 3);

    const session = createDungeonSession({
      dungeonEngine,
      duelEngine,
      content,
      setup,
      scheduler: {
        schedule() {
          return 1;
        },
        cancel() {},
      },
      onChange() {},
    });
    session.start();
    assert.equal(session.enterRoom(0, session.getSnapshot().turnSequence), true);

    const baseSnapshot = session.getSnapshot();
    assert.equal(baseSnapshot.state.phase, 'duel');
    const duel = baseSnapshot.state.duel!;
    const player = duel.fighters.find((entry) => entry.side === 'player')!;
    const duelWithCooldown = {
      ...duel,
      activeFighterId: player.fighterId,
      fighters: duel.fighters.map((fighter) =>
        fighter.fighterId === player.fighterId
          ? {
              ...fighter,
              health: Math.floor(fighter.maximumHealth * 0.7),
              cooldowns: fighter.cooldowns.map((entry) =>
                entry.skillId === 'triple-volley' ? { ...entry, turnsLeft: 2 } : entry,
              ),
            }
          : fighter,
      ),
    };
    const commands = duelEngine.listCommands(duelWithCooldown, content);
    const summary = summarizeDuelCommands(duelWithCooldown, commands, content, duelEngine);
    assert.equal(summary.skills.length, 3);
    const volleySkill = summary.skills.find((entry) => entry.skillId === 'triple-volley');
    assert.ok(volleySkill !== undefined);
    assert.equal(volleySkill.canUse, false);
    assert.equal(volleySkill.cooldownTurnsLeft, 2);

    const renderSnapshot = {
      ...baseSnapshot,
      state: { ...baseSnapshot.state, duel: duelWithCooldown },
      interaction: { phase: 'duel-player-idle' as const },
      duelCommands: summary,
    };

    const selectedSkills: string[] = [];
    renderDuelScreen(dom.root as unknown as HTMLElement, {
      content,
      contentAddress: '/content/sengoku',
      snapshot: renderSnapshot,
      problems: [],
      problemsExpanded: false,
      onToggleProblems() {},
      onToggleEnemySpeed() {},
      onSelectAttack() {},
      onSelectSkill(skillId) {
        selectedSkills.push(skillId);
      },
      onSelectDefend() {},
      onSelectItem() {},
      onCancelSelection() {},
      onSubmitTarget() {},
    });

    const quickWitButton = dom.root.querySelector(
      'button[data-focus-key="duel-command-skill-quick-wit"]',
    );
    const tripleVolleyButton = dom.root.querySelector(
      'button[data-focus-key="duel-command-skill-triple-volley"]',
    );
    const spearButton = dom.root.querySelector(
      'button[data-focus-key="duel-command-skill-spear-of-honor"]',
    );
    assert.ok(quickWitButton !== null);
    assert.ok(tripleVolleyButton !== null);
    assert.ok(spearButton !== null);
    assert.equal(quickWitButton.disabled, false);
    assert.equal(tripleVolleyButton.disabled, true);
    assert.equal(tripleVolleyButton.textContent.includes('2'), true);
    assert.equal(spearButton.disabled, false);

    spearButton.click();
    assert.deepEqual(selectedSkills, ['spear-of-honor']);

    const beforeShortcut = session.getSnapshot();
    const shortcutPicked = session.selectDuelSkillByShortcut(3, beforeShortcut.turnSequence);
    assert.equal(shortcutPicked, true);
    const afterShortcut = session.getSnapshot();
    assert.equal(afterShortcut.interaction.phase, 'duel-selecting-target');
    if (afterShortcut.interaction.phase === 'duel-selecting-target') {
      assert.deepEqual(afterShortcut.interaction.selection, {
        mode: 'skill',
        skillId: 'spear-of-honor',
      });
    }
    const targetId = [...afterShortcut.duelTargetOptions.keys()][0];
    assert.ok(targetId !== undefined);
    assert.equal(session.submitDuelTarget(targetId, afterShortcut.turnSequence), true);
    session.dispose();
  } finally {
    dom.restore();
  }
});

test('委任電腦直接完成迷宮並顯示結算內容，手動攻略結算亦顯示經驗值與升級', () => {
  const dom = installFakeDom();
  try {
    const content = loadSampleContent();
    const strategyEngine = createStrategyEngine(battleEngine);
    const dungeonEngine = createDungeonEngine(duelEngine);
    const saveStore = createFakeSaveStore();

    const initial = strategyEngine.createCampaign(content, 11).state;
    const delegableState = {
      ...initial,
      knownDungeonIds: ['abandoned-mine'],
      clearedDungeonIds: ['abandoned-mine'],
      inventory: [{ itemId: 'healing-salve', count: 3 }],
      officers: initial.officers.map((entry) =>
        entry.officerId === 'oda-nobunaga'
          ? { ...entry, level: 4, experience: 90 }
          : entry.officerId === 'kinoshita-hideyoshi'
            ? { ...entry, level: 4, experience: 50, familiarity: 28 }
            : entry,
      ),
    };

    const flow = createCampaignFlow({
      gameArea: dom.root as unknown as HTMLElement,
      content,
      contentAddress: '/content/sengoku',
      battleEngine,
      strategyEngine,
      dungeonEngine,
      duelEngine,
      saveStore: saveStore.store,
      collectionStore: createCollectionStore(createMemoryStorage().storage),
      problems: [],
      scheduler: {
        schedule() {
          return 1;
        },
        cancel() {},
      },
      onSceneChange() {},
      onQuickLoad() {},
      onLoadOtherScenario() {},
      onReturnToTitle() {},
    });

    flow.startLoadedCampaign(delegableState, null);

    const nobunagaPicker = dom.root.querySelector(
      'button[data-focus-key="dungeon-officer-oda-nobunaga"]',
    );
    const hideyoshiPicker = dom.root.querySelector(
      'button[data-focus-key="dungeon-officer-kinoshita-hideyoshi"]',
    );
    assert.ok(nobunagaPicker !== null);
    assert.ok(hideyoshiPicker !== null);
    nobunagaPicker.click();
    hideyoshiPicker.click();

    const delegateButton = dom.root.querySelector(
      'button[data-focus-key="request-delegate-dungeon"]',
    );
    assert.ok(delegateButton !== null);
    delegateButton.click();

    const confirmDelegate = dom.root.querySelector(
      'button[data-focus-key="confirm-delegate-dungeon"]',
    );
    assert.ok(confirmDelegate !== null);
    confirmDelegate.click();

    const settlementDialog = dom.root.querySelector('[role="dialog"]');
    assert.ok(settlementDialog !== null, '委任後應直接顯示結算視窗');
    assert.equal(settlementDialog.textContent.includes('委任電腦'), true);
    assert.equal(settlementDialog.textContent.includes('戰利品'), true);
    assert.equal(settlementDialog.textContent.includes('消耗') || settlementDialog.textContent.includes('道具'), true);
    assert.equal(settlementDialog.textContent.includes('織田信長'), true);
    const enemyIds = content.adventure!.dungeons[0]!.floors.flatMap((floor) =>
      floor.rooms.flatMap((room) => ('enemyIds' in room ? room.enemyIds : [])),
    );
    const expectedExperience = calculateDefeatExperience(enemyIds, content);
    assert.equal(settlementDialog.textContent.includes(`打敗 ${enemyIds.length} 名敵人`), true);
    assert.equal(settlementDialog.textContent.includes(`經驗 +${expectedExperience}`), true);
    assert.equal(settlementDialog.textContent.includes('等級 4 → 5'), true);
    assert.equal(settlementDialog.textContent.includes('熟悉度 +5'), true);

    const closeSettlement = settlementDialog.querySelector(
      'button[data-focus-key="dungeon-settlement-close"]',
    );
    assert.ok(closeSettlement !== null);
    closeSettlement.click();

    const skillUnlockedDialog = dom.root.querySelector('[role="dialog"]');
    assert.ok(skillUnlockedDialog !== null, '迷宮熟悉度達門檻時應接續顯示技能解鎖提示');
    assert.equal(skillUnlockedDialog.textContent.includes('三段擊'), true);

    flow.handleKeyDown(new FakeEvent('keydown', { key: 'Enter' }) as unknown as KeyboardEvent);
    flow.dispose();

    const manualBefore = strategyEngine.applyCommand(
      delegableState,
      { kind: 'enter-dungeon', dungeonId: 'abandoned-mine', officerIds: ['oda-nobunaga'] },
      content,
    ).state;
    const setup = strategyEngine.createDungeonSetup(manualBefore, content);
    const started = dungeonEngine.startRun(setup, content);
    const manualFinished = dungeonEngine.runAutomatically(started, content);
    const finishStep = strategyEngine.finishDungeon(manualBefore, manualFinished.state, content);

    const summary = buildDungeonResultSummary(
      manualFinished.state,
      manualBefore,
      content,
      finishStep,
      false,
    );
    assert.equal(summary.officerGrowths[0]?.experienceGained, expectedExperience);
    assert.equal(summary.officerGrowths[0]?.nextLevel, 5);

    renderDungeonScreen(dom.root as unknown as HTMLElement, {
      content,
      contentAddress: '/content/sengoku',
      strategyState: manualBefore,
      finishStep,
      snapshot: {
        state: manualFinished.state,
        interaction: { phase: 'finished' },
        turnSequence: 1,
        duelTurnOrder: [],
        duelCommands: {
          canAttack: false,
          skills: [],
          canDefend: false,
          canUseItem: false,
          usableHealingItems: [],
          itemStatusText: '',
        },
        duelTargetOptions: new Map(),
        logEntries: [],
        feedbackItems: [],
        effectItems: [],
        enemyDelayMilliseconds: 600,
      },
      problems: [],
      problemsExpanded: false,
      onToggleProblems() {},
      onToggleEnemySpeed() {},
      onEnterRoom() {},
      onGoDeeper() {},
      onLeaveDungeon() {},
      onReturnToMap() {},
    });
    assert.equal(dom.root.textContent.includes(`經驗 +${expectedExperience}`), true);
    assert.equal(dom.root.textContent.includes('等級 4 → 5'), true);
  } finally {
    dom.restore();
  }
});
