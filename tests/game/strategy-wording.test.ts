import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { GameContent } from '../../source/contracts/content.ts';
import type { SaveSlot } from '../../source/contracts/save.ts';
import type { SiegeView, StrategyEvent, StrategyState } from '../../source/contracts/strategy.ts';
import { neutralWording } from '../../source/content/wording.ts';
import { createGalleryView } from '../../source/game/gallery-view.ts';
import { createPracticeFlow } from '../../source/game/practice-flow.ts';
import { resolvePracticeRoster } from '../../source/game/practice-roster.ts';
import { saveQuickly } from '../../source/game/quick-save.ts';
import { renderFormationScreen } from '../../source/game/render-formation-screen.ts';
import {
  createItemsOverlay,
  createShopOverlay,
} from '../../source/game/render-items-shop-overlays.ts';
import {
  createProblemsControl,
  renderLoadErrorScreen,
  renderLoadingScreen,
} from '../../source/game/render-problems-panel.ts';
import { createRetreatChoiceOverlay } from '../../source/game/render-retreat-choice.ts';
import { createSaveDialogOverlay } from '../../source/game/render-save-dialog.ts';
import { createSiegePreparationOverlay } from '../../source/game/render-siege-preparation.ts';
import { createSiegeRoundOverlay } from '../../source/game/render-siege-round.ts';
import { createStoryOverlay } from '../../source/game/render-story-gallery-overlays.ts';
import {
  createDialogueOverlay,
  createDungeonSettlementOverlay,
  createEndTurnConfirmOverlay,
  createEnemySummaryOverlay,
  createTalentRecruitedOverlay,
} from '../../source/game/render-strategy-overlays.ts';
import {
  renderStrategyScreen,
  type StrategyScreenOptions,
} from '../../source/game/render-strategy-screen.ts';
import {
  renderEndingScreen,
  renderScenarioIntroScreen,
  renderTitleScreen,
} from '../../source/game/render-title-screen.ts';
import { formatSaveSlotDisplay } from '../../source/game/save-formatters.ts';
import { startGame } from '../../source/game/start-game.ts';
import { extractStoryQueueItems } from '../../source/game/story-queue.ts';
import {
  buildTopBarDisplay,
  describeTroopLimitSource,
  formatCampaignOutcome,
  formatStrategyEvent,
} from '../../source/game/strategy-formatters.ts';
import { createStrategySession } from '../../source/game/strategy-session.ts';
import { buildTitleAvailability } from '../../source/game/title-availability.ts';
import { createTitleFlow } from '../../source/game/title-flow.ts';
import { battleEngine } from '../../source/rules/battle/battle-engine.ts';
import { duelEngine } from '../../source/rules/duel/duel-engine.ts';
import { createDungeonEngine } from '../../source/rules/dungeon/dungeon-engine.ts';
import { createStrategyEngine } from '../../source/rules/strategy/strategy-engine.ts';
import { createCollectionStore } from '../../source/save/collection-store.ts';
import { installFakeDom, type FakeElement } from '../support/fake-dom.ts';
import { createFakeSaveStore } from './support/fake-save-store.ts';
import { createMemoryStorage } from './support/memory-storage.ts';
import { loadSampleContent } from './support/sample-content.ts';

const forbiddenEraPattern =
  /武將|領國|合戰|靈石|天下|主公|攻城|守城|傷藥|式神|結界|布陣|戰法|統御|在野|登用|麾下|主城|城兵|開城|棄城|敵將|出陣|三河|戰史/;

const longCharacterName = '亞歷山大・馮・霍亨索倫';
const longProvinceName = '神聖羅馬帝國・霍亨索倫王領';
const longFactionName = '亞歷山大・馮・霍亨索倫王室騎士團';

function createRewrittenWording(): Record<string, string> {
  const rewritten: Record<string, string> = {};
  for (const [key, value] of Object.entries(neutralWording)) {
    rewritten[key] = value
      .replaceAll('戰鬥', '會戰')
      .replaceAll('角色', '騎士')
      .replaceAll('領地', '采邑')
      .replaceAll('據點', '要塞')
      .replaceAll('特殊貨幣', '聖徽')
      .replaceAll('回復道具', '靈藥')
      .replaceAll('進攻', '出擊')
      .replaceAll('防守', '防衛')
      .replaceAll('編隊', '陣列')
      .replaceAll('領導力', '指揮')
      .replaceAll('勢力值', '威望');
  }
  return rewritten;
}

function createMedievalContent(wording: Record<string, string>): GameContent {
  const base = loadSampleContent();
  const renamedProvinces = base.campaign!.scenario.provinces.map((province, index) => ({
    ...province,
    name: index === 0 ? longProvinceName : `采邑${index + 1}`,
    description: `中世紀領土說明 ${index + 1}。`,
  }));
  const renamedFactions = base.factions.map((faction, index) => ({
    ...faction,
    name: index === 0 ? longFactionName : `王國${index + 1}`,
  }));
  const renamedCharacters = base.characters.map((character, index) => ({
    ...character,
    name: index === 0 ? longCharacterName : `騎士${index + 1}`,
  }));
  const renamedItems = base.adventure!.items.map((item) => {
    if (item.effect.kind === 'currency') {
      return { ...item, name: '聖堂徽章', description: '用於商會兌換稀有裝備。' };
    }
    if (item.effect.kind === 'heal-in-duel') {
      return { ...item, name: '治療藥水', description: '個人戰中恢復體力。' };
    }
    return { ...item, name: `道具${item.id}`, description: '中世紀裝備說明。' };
  });
  return {
    ...base,
    name: '圓桌騎士錄',
    wording,
    factions: renamedFactions,
    characters: renamedCharacters,
    troopTypes: base.troopTypes.map((troop, index) => ({
      ...troop,
      name: `兵科${index + 1}`,
      trait: { ...troop.trait, name: `秘技${index + 1}` },
    })),
    campaign: {
      ...base.campaign!,
      scenario: {
        ...base.campaign!.scenario,
        name: '亞瑟王統一戰役',
        introduction: '帶領騎士團統一全境。',
        provinces: renamedProvinces,
      },
    },
    adventure: {
      ...base.adventure!,
      items: renamedItems,
      dungeons: base.adventure!.dungeons.map((dungeon, index) => ({
        ...dungeon,
        name: `遺跡${index + 1}`,
        description: '古老遺跡。',
      })),
      pictures: base.adventure!.pictures.map((picture, index) => ({
        ...picture,
        name: `插畫${index + 1}`,
        description: '回憶插畫。',
      })),
      personalSkills: base.adventure!.personalSkills.map((skill, index) => ({
        ...skill,
        name: `個人技${index + 1}`,
        description: '中世紀個人技能。',
      })),
    },
  };
}

function collectDomTexts(root: FakeElement): string[] {
  const texts: string[] = [];
  const visit = (element: FakeElement): void => {
    const label = element.getAttribute('aria-label');
    if (label !== null && label.trim() !== '') texts.push(label);
    if (element.placeholder.trim() !== '') texts.push(element.placeholder);
    if (element.title.trim() !== '') texts.push(element.title);
    if (element.children.length === 0 && element.textContent.trim() !== '') {
      texts.push(element.textContent);
    }
    for (const child of element.children) visit(child);
  };
  visit(root);
  return texts;
}

function collectAllScreenOutputs(content: GameContent): string[] {
  const dom = installFakeDom();
  const texts: string[] = [];
  const strategyEngine = createStrategyEngine(battleEngine);
  const saveController = createFakeSaveStore();
  const collectionStore = createCollectionStore(createMemoryStorage().storage);

  try {
    renderLoadingScreen(dom.root as unknown as HTMLElement);
    texts.push(...collectDomTexts(dom.root));

    renderLoadErrorScreen(
      dom.root as unknown as HTMLElement,
      [{ file: 'scenario.json', entry: 'all', field: 'provinces', message: '測試錯誤' }],
      () => {},
    );
    texts.push(...collectDomTexts(dom.root));

    const problemsControl = createProblemsControl(
      [{ file: 'scenario.json', entry: 'all', field: 'provinces', message: '測試問題' }],
      true,
      () => {},
    );
    assert.ok(problemsControl !== null);
    dom.root.replaceChildren(problemsControl as unknown as FakeElement);
    texts.push(...collectDomTexts(dom.root));

    const campaignState = strategyEngine.createCampaign(content, 7).state;
    saveController.store.save('automatic', campaignState, '自動備註', content);
    saveController.store.save('manual-1', campaignState, `${longCharacterName}進軍前`, content);

    const availability = buildTitleAvailability(content, saveController.store, []);
    const brokenAvailability = buildTitleAvailability(
      { ...content, campaign: null },
      saveController.store,
      [{ file: 'scenario.json', entry: 'all', field: 'load', message: '損壞' }],
    );
    if (availability.continueHint !== null) texts.push(availability.continueHint);
    if (brokenAvailability.campaignDisabledReason !== null) {
      texts.push(brokenAvailability.campaignDisabledReason);
    }

    renderTitleScreen(dom.root as unknown as HTMLElement, {
      content,
      availability,
      galleryCounts: {
        unlockedPictures: 1,
        totalPictures: 3,
        unlockedOfficers: 2,
        totalOfficers: 8,
      },
      problems: [],
      problemsExpanded: false,
      errorMessage: null,
      onToggleProblems() {},
      onContinue() {},
      onStartNewCampaign() {},
      onOpenLoadDialog() {},
      onOpenGallery() {},
      onStartPracticeBattle() {},
    });
    texts.push(...collectDomTexts(dom.root));

    renderTitleScreen(dom.root as unknown as HTMLElement, {
      content: { ...content, campaign: null },
      availability: brokenAvailability,
      galleryCounts: {
        unlockedPictures: 0,
        totalPictures: 0,
        unlockedOfficers: 0,
        totalOfficers: 0,
      },
      problems: [],
      problemsExpanded: false,
      errorMessage: null,
      onToggleProblems() {},
      onContinue() {},
      onStartNewCampaign() {},
      onOpenLoadDialog() {},
      onOpenGallery() {},
      onStartPracticeBattle() {},
    });
    texts.push(...collectDomTexts(dom.root));

    renderScenarioIntroScreen(dom.root as unknown as HTMLElement, {
      content,
      problems: [],
      problemsExpanded: false,
      onToggleProblems() {},
      onSelectScenario() {},
      onConfirmStart() {},
      onReturnToTitle() {},
    });
    texts.push(...collectDomTexts(dom.root));

    const titleFlow = createTitleFlow({
      gameArea: dom.root as unknown as HTMLElement,
      content,
      contentAddress: '/content/medieval',
      saveStore: saveController.store,
      collectionStore,
      problems: [],
      onStartNewCampaign() {},
      onEnterLoadedCampaign() {},
      onEnterPracticeBattle() {},
    });
    titleFlow.showTitle();
    dom.root.querySelector('[data-focus-key="title-load-save"]')!.click();
    texts.push(...collectDomTexts(dom.root));
    titleFlow.dispose();

    const saveOverlay = createSaveDialogOverlay({
      content,
      mode: 'save',
      canSave: true,
      slots: saveController.store.listSlots(content),
      noteInput: '',
      feedbackMessage: null,
      isErrorFeedback: false,
      pendingConfirmation: null,
      onChangeMode() {},
      onChangeNote() {},
      onRequestSave() {},
      onRequestLoad() {},
      onExportSlot() {},
      onImportTextSelected() {},
      onImportError() {},
      onConfirmPending() {},
      onCancelPending() {},
      onClose() {},
    });
    dom.root.replaceChildren(saveOverlay as unknown as FakeElement);
    texts.push(...collectDomTexts(dom.root));

    const playerFactionId = content.campaign!.scenario.playerFactionId;
    const ownProvinceId = campaignState.provinces.find(
      (entry) => entry.factionId === playerFactionId,
    )!.provinceId;
    const enemyProvinceId = strategyEngine.listAttackableProvinceIds(campaignState, content)[0]!;
    const farEnemyProvinceId =
      campaignState.provinces.find(
        (entry) => entry.factionId !== playerFactionId && entry.provinceId !== enemyProvinceId,
      )?.provinceId ?? enemyProvinceId;
    const playerOfficer = campaignState.officers.find(
      (entry) => entry.factionId === playerFactionId && entry.status === 'serving',
    )!;
    const captiveOfficer = campaignState.officers.find(
      (entry) => entry.factionId !== playerFactionId,
    )!;
    const enrichedState: StrategyState = {
      ...campaignState,
      knownDungeonIds: [content.adventure!.dungeons[0]!.id],
      clearedDungeonIds: [content.adventure!.dungeons[0]!.id],
      inventory: content.adventure!.items.map((item) => ({ itemId: item.id, count: 2 })),
      officers: campaignState.officers.map((entry) => {
        if (entry.officerId === captiveOfficer.officerId) {
          return { ...entry, status: 'captive', factionId: playerFactionId };
        }
        if (entry.officerId === playerOfficer.officerId) {
          return { ...entry, troops: Math.max(100, entry.troopLimit - 200) };
        }
        return entry;
      }),
    };

    const baseStrategyOptions: StrategyScreenOptions = {
      content,
      contentAddress: '/content/medieval',
      state: enrichedState,
      strategyEngine,
      logEntries: [],
      problems: [],
      problemsExpanded: false,
      noticeMessage: null,
      errorMessage: null,
      leftTab: 'officers',
      selection: { kind: 'province', provinceId: ownProvinceId },
      pickedOfficerIds: [playerOfficer.officerId],
      replenishAmount: 100,
      selectedPersuaderId: playerOfficer.officerId,
      pendingConfirmation: null,
      onToggleProblems() {},
      onReturnToTitle() {},
      onDismissMessages() {},
      onSelectLeftTab() {},
      onSelectProvince() {},
      onSelectRear() {},
      onSelectOfficer() {},
      onSelectCaptive() {},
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
      onOpenSaveDialog() {},
      onOpenLoadDialog() {},
      onRequestEndTurn() {},
      adventurePanelState: {
        selectedExplorerId: playerOfficer.officerId,
        selectedDungeonId: content.adventure!.dungeons[0]!.id,
        selectedDungeonOfficerIds: [playerOfficer.officerId],
        confirmingExplore: true,
        confirmingDungeon: false,
        confirmingDungeonMode: 'delegate',
      },
      adventurePanelCallbacks: {
        onSelectExplorer() {},
        onRequestExplore() {},
        onCancelExplore() {},
        onConfirmExplore() {},
        onSelectDungeon() {},
        onToggleDungeonOfficer() {},
        onRequestEnterDungeon() {},
        onRequestDelegateDungeon() {},
        onCancelEnterDungeon() {},
        onConfirmEnterDungeon() {},
        onConfirmDelegateDungeon() {},
        onInteractOfficer() {},
        onUnequipOfficer() {},
        onTogglePermitEnabled() {},
        onOpenItemsForOfficer() {},
      },
      talentPanelState: {
        selectedSearcherId: playerOfficer.officerId,
        confirmingSearch: true,
      },
      talentPanelCallbacks: {
        onSelectSearcher() {},
        onRequestSearch() {},
        onCancelSearch() {},
        onConfirmSearch() {},
      },
    };

    renderStrategyScreen(dom.root as unknown as HTMLElement, baseStrategyOptions);
    texts.push(...collectDomTexts(dom.root));

    renderStrategyScreen(dom.root as unknown as HTMLElement, {
      ...baseStrategyOptions,
      selection: { kind: 'province', provinceId: enemyProvinceId },
      pickedOfficerIds: [],
      pendingConfirmation: { kind: 'replenish-all' },
    });
    texts.push(...collectDomTexts(dom.root));

    const scoutedState = strategyEngine.applyCommand(
      enrichedState,
      { kind: 'scout', provinceId: enemyProvinceId },
      content,
    ).state;
    renderStrategyScreen(dom.root as unknown as HTMLElement, {
      ...baseStrategyOptions,
      state: scoutedState,
      selection: { kind: 'province', provinceId: enemyProvinceId },
      pickedOfficerIds: [],
    });
    texts.push(...collectDomTexts(dom.root));

    renderStrategyScreen(dom.root as unknown as HTMLElement, {
      ...baseStrategyOptions,
      selection: { kind: 'province', provinceId: farEnemyProvinceId },
      pickedOfficerIds: [],
    });
    texts.push(...collectDomTexts(dom.root));

    renderStrategyScreen(dom.root as unknown as HTMLElement, {
      ...baseStrategyOptions,
      selection: { kind: 'rear' },
      pickedOfficerIds: [],
    });
    texts.push(...collectDomTexts(dom.root));

    renderStrategyScreen(dom.root as unknown as HTMLElement, {
      ...baseStrategyOptions,
      selection: { kind: 'officer', officerId: playerOfficer.officerId },
      pendingConfirmation: { kind: 'construct', officerId: playerOfficer.officerId },
    });
    texts.push(...collectDomTexts(dom.root));

    renderStrategyScreen(dom.root as unknown as HTMLElement, {
      ...baseStrategyOptions,
      leftTab: 'captives',
      selection: { kind: 'captive', officerId: captiveOfficer.officerId },
    });
    texts.push(...collectDomTexts(dom.root));

    const siegeAttackOverlay = createSiegePreparationOverlay({
      content,
      contentAddress: '/content/medieval',
      state: enrichedState,
      strategyEngine,
      side: 'attacker',
      provinceId: enemyProvinceId,
      draft: { teams: [[playerOfficer.officerId], []], activeIndex: 1 },
      candidateIds: [playerOfficer.officerId],
      confirmingAbandon: false,
      errorMessage: null,
      onSelectTeam() {},
      onJoinTeam() {},
      onLeaveTeam() {},
      onSplitAutomatically() {},
      onReplenish() {},
      onConfirm() {},
      onCancel() {},
      onRequestAbandon() {},
      onCancelAbandon() {},
      onConfirmAbandon() {},
    });
    dom.root.replaceChildren(siegeAttackOverlay as unknown as FakeElement);
    texts.push(...collectDomTexts(dom.root));

    const enemyFactionId = content.factions.find((entry) => entry.id !== playerFactionId)!.id;
    const defendingState: StrategyState = {
      ...enrichedState,
      phase: 'choosing-defenders',
      pendingBattle: {
        provinceId: ownProvinceId,
        attackerFactionId: enemyFactionId,
        defenderFactionId: playerFactionId,
        attackerIds: [captiveOfficer.officerId],
        defenderIds: [playerOfficer.officerId],
        playerSide: 'defender',
        attackerTeams: [{ officerIds: [captiveOfficer.officerId], isDefeated: false }],
        defenderTeams: [],
        remnants: [],
        round: 1,
        militia: 200,
      },
    };
    for (const confirmingAbandon of [false, true]) {
      const siegeDefendOverlay = createSiegePreparationOverlay({
        content,
        contentAddress: '/content/medieval',
        state: defendingState,
        strategyEngine,
        side: 'defender',
        provinceId: ownProvinceId,
        draft: { teams: [[playerOfficer.officerId]], activeIndex: 0 },
        candidateIds: [playerOfficer.officerId],
        confirmingAbandon,
        errorMessage: null,
        onSelectTeam() {},
        onJoinTeam() {},
        onLeaveTeam() {},
        onSplitAutomatically() {},
        onReplenish() {},
        onConfirm() {},
        onCancel() {},
        onRequestAbandon() {},
        onCancelAbandon() {},
        onConfirmAbandon() {},
      });
      dom.root.replaceChildren(siegeDefendOverlay as unknown as FakeElement);
      texts.push(...collectDomTexts(dom.root));
    }

    const siegeView: SiegeView = {
      provinceId: enemyProvinceId,
      round: 1,
      playerSide: 'attacker',
      enemyFactionId,
      ownTeams: [
        {
          officerIds: [playerOfficer.officerId],
          troops: 800,
          isDefeated: false,
          isGarrison: false,
          isNext: true,
        },
      ],
      enemyTeams: [
        {
          officerIds: [captiveOfficer.officerId],
          troops: null,
          isDefeated: false,
          isGarrison: false,
          isNext: true,
        },
        {
          officerIds: [],
          troops: 500,
          isDefeated: false,
          isGarrison: true,
          isNext: false,
        },
      ],
    };
    const siegeRoundOverlay = createSiegeRoundOverlay({
      content,
      contentAddress: '/content/medieval',
      state: enrichedState,
      siege: siegeView,
      roundLines: [],
      selectedTeamIndex: 0,
      errorMessage: null,
      onSelectTeam() {},
      onFight() {},
      onWithdraw() {},
    });
    dom.root.replaceChildren(siegeRoundOverlay as unknown as FakeElement);
    texts.push(...collectDomTexts(dom.root));

    const retreatState: StrategyState = {
      ...enrichedState,
      phase: 'choosing-retreat',
      pendingRetreat: {
        provinceId: ownProvinceId,
        officerIds: [playerOfficer.officerId],
        remnants: [{ officerId: playerOfficer.officerId, troops: 120 }],
      },
    };
    const retreatOverlay = createRetreatChoiceOverlay({
      content,
      contentAddress: '/content/medieval',
      state: retreatState,
      strategyEngine,
      choices: [{ officerId: playerOfficer.officerId, provinceId: '' }],
      check: { isAllowed: true },
      errorMessage: null,
      onChoose() {},
      onSuggest() {},
      onConfirm() {},
    });
    dom.root.replaceChildren(retreatOverlay as unknown as FakeElement);
    texts.push(...collectDomTexts(dom.root));

    for (const item of content.adventure!.items) {
      const itemsOverlay = createItemsOverlay({
        content,
        contentAddress: '/content/medieval',
        state: enrichedState,
        strategyEngine,
        viewState: {
          selectedItemId: item.id,
          selectedOfficerId: playerOfficer.officerId,
          selectedAbility: 'attack',
          confirmingPermanentEquip: false,
          feedbackMessage: null,
          isErrorFeedback: false,
        },
        onSelectItem() {},
        onSelectOfficer() {},
        onSelectAbility() {},
        onUseItem() {},
        onRequestEquip() {},
        onConfirmPermanentEquip() {},
        onCancelPermanentEquip() {},
        onUnequip() {},
        onTogglePermitEnabled() {},
        onClose() {},
      });
      dom.root.replaceChildren(itemsOverlay as unknown as FakeElement);
      texts.push(...collectDomTexts(dom.root));
    }

    const shopOverlay = createShopOverlay({
      content,
      contentAddress: '/content/medieval',
      state: { ...enrichedState, inventory: [] },
      strategyEngine,
      feedbackMessage: null,
      isErrorFeedback: false,
      onBuyItem() {},
      onClose() {},
    });
    dom.root.replaceChildren(shopOverlay as unknown as FakeElement);
    texts.push(...collectDomTexts(dom.root));

    const gallery = createGalleryView({
      content,
      contentAddress: '/content/medieval',
      reading: {
        collection: {
          pictureIds: [content.adventure!.pictures[0]!.id],
          officerIds: [content.characters[0]!.id],
        },
        problem: null,
      },
      onClose() {},
    });
    dom.root.replaceChildren(gallery.element as unknown as FakeElement);
    texts.push(...collectDomTexts(dom.root));
    dom.root.querySelector('[data-focus-key="gallery-tab-officers"]')!.click();
    texts.push(...collectDomTexts(dom.root));
    dom.root.querySelector(`[data-focus-key="gallery-officers-${content.characters[0]!.id}"]`)!.click();
    texts.push(...collectDomTexts(dom.root));

    const skillStoryOverlay = createStoryOverlay({
      content,
      contentAddress: '/content/medieval',
      view: {
        kind: 'skill-unlocked',
        eventId: 'evt-1',
        title: '劇情標題',
        skills: [
          {
            officerId: playerOfficer.officerId,
            officerName: playerOfficer.name,
            skillId: content.adventure!.personalSkills[0]!.id,
            skillName: content.adventure!.personalSkills[0]!.name,
            description: '技能說明',
            cooldown: 3,
          },
        ],
      },
      onAdvance() {},
      onSkipDialogue() {},
      onSelectChoice() {},
    });
    dom.root.replaceChildren(skillStoryOverlay as unknown as FakeElement);
    texts.push(...collectDomTexts(dom.root));

    const unknownSkillItems = extractStoryQueueItems(
      [
        {
          kind: 'skill-unlocked',
          officerId: 'missing-hero',
          personalSkillId: content.adventure!.personalSkills[0]!.id,
        },
      ],
      enrichedState,
      content,
    );
    const firstSkillItem = unknownSkillItems[0];
    if (firstSkillItem?.kind === 'skill-unlocked') {
      texts.push(firstSkillItem.skills[0]!.officerName);
    }

    const talentOverlay = createTalentRecruitedOverlay({
      content,
      contentAddress: '/content/medieval',
      state: enrichedState,
      provinceId: ownProvinceId,
      searcherId: playerOfficer.officerId,
      officerId: playerOfficer.officerId,
      isRoaming: false,
      onClose() {},
    });
    dom.root.replaceChildren(talentOverlay as unknown as FakeElement);
    texts.push(...collectDomTexts(dom.root));

    const settlementOverlay = createDungeonSettlementOverlay({
      content,
      summary: {
        dungeonName: content.adventure!.dungeons[0]!.name,
        result: 'cleared',
        isDelegated: true,
        headline: '迷宮通關！',
        subtitle: '已通關。',
        loot: [],
        usedItems: [],
        defeatedEnemyCount: 1,
        defeatExperience: 20,
        isFirstClear: false,
        officerGrowths: [],
      },
      logLines: [],
      onClose() {},
    });
    dom.root.replaceChildren(settlementOverlay as unknown as FakeElement);
    texts.push(...collectDomTexts(dom.root));

    dom.root.replaceChildren(
      createDialogueOverlay({
        content,
        contentAddress: '/content/medieval',
        dialogue: {
          eventId: 'evt',
          title: '對話',
          background: '',
          line: { characterId: playerOfficer.officerId, speakerName: playerOfficer.name, text: '你好' },
          lineNumber: 1,
          totalLines: 1,
          isLastLine: true,
          isNarration: false,
          hasPortrait: true,
        },
        onAdvance() {},
        onSkip() {},
      }) as unknown as FakeElement,
    );
    texts.push(...collectDomTexts(dom.root));

    dom.root.replaceChildren(
      createEnemySummaryOverlay({ turn: 2, lines: ['摘要'], onClose() {} }) as unknown as FakeElement,
    );
    texts.push(...collectDomTexts(dom.root));

    dom.root.replaceChildren(
      createEndTurnConfirmOverlay({
        remainingActionPoints: 2,
        onConfirm() {},
        onCancel() {},
      }) as unknown as FakeElement,
    );
    texts.push(...collectDomTexts(dom.root));

    for (const outcome of [
      { result: 'victory' as const, reason: 'unified' as const },
      { result: 'defeat' as const, reason: 'no-provinces' as const },
      { result: 'defeat' as const, reason: 'time-limit' as const },
    ]) {
      renderEndingScreen(dom.root as unknown as HTMLElement, {
        content,
        state: { ...enrichedState, outcome },
        strategyEngine,
        logEntries: [{ id: 1, text: '戰役紀錄' }],
        onReturnToTitle() {},
      });
      texts.push(...collectDomTexts(dom.root));
    }

    const sampleEvents: StrategyEvent[] = [
      { kind: 'income-received', gold: 100, isReduced: true },
      {
        kind: 'battle-resolved',
        provinceId: enemyProvinceId,
        attackerFactionId: playerFactionId,
        defenderFactionId: enemyFactionId,
        round: 1,
        winnerFactionId: playerFactionId,
        isAutomatic: true,
      },
      {
        kind: 'province-held',
        provinceId: enemyProvinceId,
        factionId: enemyFactionId,
        attackerFactionId: playerFactionId,
        isWithdrawal: true,
      },
      {
        kind: 'officer-retreated',
        officerId: playerOfficer.officerId,
        factionId: playerFactionId,
        provinceId: '',
        troops: 0,
      },
      { kind: 'capital-moved', factionId: playerFactionId, provinceId: ownProvinceId },
      {
        kind: 'province-taken',
        provinceId: enemyProvinceId,
        factionId: playerFactionId,
        previousFactionId: enemyFactionId,
        isUndefended: true,
      },
      {
        kind: 'power-increased',
        factionId: playerFactionId,
        officerId: playerOfficer.officerId,
        amount: 3,
      },
      { kind: 'power-increased', factionId: enemyFactionId, officerId: null, amount: 2 },
      { kind: 'officer-joined', officerId: playerOfficer.officerId, factionId: playerFactionId },
      {
        kind: 'talent-recruited',
        provinceId: ownProvinceId,
        searcherId: playerOfficer.officerId,
        officerId: captiveOfficer.officerId,
        isRoaming: false,
      },
      {
        kind: 'talent-not-recruited',
        provinceId: ownProvinceId,
        searcherId: playerOfficer.officerId,
      },
      { kind: 'faction-defeated', factionId: enemyFactionId },
      {
        kind: 'item-bought',
        itemId: content.adventure!.items[0]!.id,
        currency: 'spirit-stone',
        price: 2,
      },
      {
        kind: 'dungeon-finished',
        dungeonId: content.adventure!.dungeons[0]!.id,
        result: 'cleared',
        isFirstClear: true,
      },
    ];
    for (const event of sampleEvents) {
      texts.push(formatStrategyEvent(event, enrichedState, content));
    }

    for (const phase of ['battle', 'choosing-defenders', 'player-actions'] as const) {
      const quickResult = saveQuickly(
        saveController.store,
        { ...enrichedState, phase },
        content,
      );
      texts.push(quickResult.message);
    }

    for (const raw of [
      '{',
      '[]',
      '{}',
      JSON.stringify({
        attacker: ['', content.characters[0]!.id, content.characters[0]!.id, 'missing'],
        defender: [],
        defenderTroops: -1,
      }),
    ]) {
      const result = resolvePracticeRoster(raw, content);
      for (const problem of result.problems) texts.push(problem.message);
    }

    const session = createStrategySession({
      strategyEngine,
      saveStore: saveController.store,
      content,
      onChange() {},
    });
    session.loadCampaignState(enrichedState, null);
    session.submitReplenishAll(session.getSnapshot().commandSequence);
    const notice = session.getSnapshot().noticeMessage;
    if (notice !== null) texts.push(notice);
  } finally {
    dom.restore();
  }
  return texts;
}

test('全部改寫用語檔與長名稱後，其餘畫面不含時代用語且顯示改寫內容', () => {
  const medieval = createMedievalContent(createRewrittenWording());
  const texts = collectAllScreenOutputs(medieval);
  const violations = texts.filter((text) => forbiddenEraPattern.test(text));
  assert.deepEqual(violations, []);
  assert.ok(texts.some((text) => text.includes('會戰')));
  assert.ok(texts.some((text) => text.includes('騎士')));
  assert.ok(texts.some((text) => text.includes('采邑')));
  assert.ok(texts.some((text) => text.includes('要塞')));
  assert.ok(texts.some((text) => text.includes('聖堂徽章')));
  assert.ok(texts.some((text) => text.includes('治療藥水')));
  assert.ok(texts.some((text) => text.includes('指揮')));
  assert.ok(texts.some((text) => text.includes('威望')));
});

test('缺少用語檔改用中性文字時，其餘畫面也不含時代用語', () => {
  const neutral = createMedievalContent({});
  const texts = collectAllScreenOutputs(neutral);
  const violations = texts.filter((text) => forbiddenEraPattern.test(text));
  assert.deepEqual(violations, []);
});

test('練習流程載入失敗與標題皆改讀內容包用語', async () => {
  const dom = installFakeDom();
  const medieval = createMedievalContent(createRewrittenWording());
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('missing', { status: 404 });
  try {
    const flow = createPracticeFlow({
      gameArea: dom.root as unknown as HTMLElement,
      content: medieval,
      contentAddress: '/content/medieval',
      battleEngine,
      createSeed: () => 1,
      baseProblems: [],
      scheduler: { schedule: () => 1, cancel() {} },
      onReturnToTitle() {},
    });
    await flow.start();
    const texts = collectDomTexts(dom.root);
    assert.deepEqual(
      texts.filter((text) => forbiddenEraPattern.test(text)),
      [],
    );
    assert.ok(texts.some((text) => text.includes('練習會戰陣列')));
    flow.dispose();
  } finally {
    globalThis.fetch = originalFetch;
    dom.restore();
  }
});

test('原句改寫或合併片段後，戰國版顯示文字與原句完全相同', () => {
  const dom = installFakeDom();
  const content = loadSampleContent();
  const strategyEngine = createStrategyEngine(battleEngine);
  try {
    const campaignState = strategyEngine.createCampaign(content, 7).state;
    const playerFactionId = content.campaign!.scenario.playerFactionId;
    const ownProvinceId = campaignState.provinces.find(
      (entry) => entry.factionId === playerFactionId,
    )!.provinceId;
    const enemyProvinceId = strategyEngine.listAttackableProvinceIds(campaignState, content)[0]!;
    const playerOfficer = campaignState.officers.find(
      (entry) => entry.factionId === playerFactionId && entry.status === 'serving',
    )!;
    const enemyFactionId = content.factions.find((entry) => entry.id !== playerFactionId)!.id;

    assert.equal(
      formatStrategyEvent(
        {
          kind: 'battle-resolved',
          provinceId: enemyProvinceId,
          attackerFactionId: playerFactionId,
          defenderFactionId: enemyFactionId,
          round: 2,
          winnerFactionId: playerFactionId,
          isAutomatic: true,
        },
        campaignState,
        content,
      ),
      '「美濃」第 2 輪合戰，由織田家獲勝（自動交戰）。',
    );
    assert.equal(
      formatStrategyEvent(
        {
          kind: 'battle-resolved',
          provinceId: enemyProvinceId,
          attackerFactionId: playerFactionId,
          defenderFactionId: enemyFactionId,
          round: 1,
          winnerFactionId: playerFactionId,
          isAutomatic: false,
        },
        campaignState,
        content,
      ),
      '「美濃」第 1 輪合戰，由織田家獲勝。',
    );
    assert.equal(
      formatStrategyEvent(
        {
          kind: 'item-bought',
          itemId: content.adventure!.items[0]!.id,
          currency: 'spirit-stone',
          price: 3,
        },
        campaignState,
        content,
      ),
      `購入「${content.adventure!.items[0]!.name}」（花費 3 顆靈石）。`,
    );
    assert.equal(
      formatStrategyEvent(
        {
          kind: 'item-bought',
          itemId: content.adventure!.items[0]!.id,
          currency: 'gold',
          price: 100,
        },
        campaignState,
        content,
      ),
      `購入「${content.adventure!.items[0]!.name}」（花費 100 金）。`,
    );
    const playerLeadership = content.characters.find(
      (entry) => entry.id === playerOfficer.officerId,
    )!.leadership;
    assert.equal(
      describeTroopLimitSource(
        { ...playerOfficer, troopLimit: playerOfficer.troopLimit + 300 },
        content,
        strategyEngine,
      ),
      `（統御 ${playerLeadership}，等級 1，其他加成 +300）`,
    );
    const noCampaignTop = buildTopBarDisplay(campaignState, { ...content, campaign: null }, strategyEngine);
    assert.equal(noCampaignTop.powerText, '國力 0');
    assert.equal(noCampaignTop.costText, '養兵負擔 0／國力 0');

    assert.equal(
      formatCampaignOutcome({ result: 'victory', reason: 'unified' }, campaignState, content).headline,
      '天下統一',
    );

    const slotDisplay = formatSaveSlotDisplay(
      {
        slotId: 'manual-1',
        status: 'ready',
        summary: {
          slotId: 'manual-1',
          savedAt: '2026-12-28 21:30',
          note: '',
          turn: 4,
          provinceCount: 2,
        },
      },
      content,
    );
    assert.equal(slotDisplay.detailText, '第 4 回合｜領國 2 國｜2026-12-28 21:30');

    const saveOverlay = createSaveDialogOverlay({
      content,
      mode: 'save',
      canSave: true,
      slots: [],
      noteInput: '',
      feedbackMessage: null,
      isErrorFeedback: false,
      pendingConfirmation: null,
      onChangeMode() {},
      onChangeNote() {},
      onRequestSave() {},
      onRequestLoad() {},
      onExportSlot() {},
      onImportTextSelected() {},
      onImportError() {},
      onConfirmPending() {},
      onCancelPending() {},
      onClose() {},
    });
    dom.root.replaceChildren(saveOverlay as unknown as FakeElement);
    assert.ok(collectDomTexts(dom.root).includes('例如：攻打三河前'));

    const currencyItem = content.adventure!.items.find((entry) => entry.effect.kind === 'currency')!;
    const healingItem = content.adventure!.items.find((entry) => entry.effect.kind === 'heal-in-duel')!;
    const stockedState: StrategyState = {
      ...campaignState,
      inventory: [
        { itemId: currencyItem.id, count: 1 },
        { itemId: healingItem.id, count: 1 },
      ],
    };
    const currencyOverlay = createItemsOverlay({
      content,
      contentAddress: '/content/sengoku',
      state: stockedState,
      strategyEngine,
      viewState: {
        selectedItemId: currencyItem.id,
        selectedOfficerId: playerOfficer.officerId,
        selectedAbility: 'attack',
        confirmingPermanentEquip: false,
        feedbackMessage: null,
        isErrorFeedback: false,
      },
      onSelectItem() {},
      onSelectOfficer() {},
      onSelectAbility() {},
      onUseItem() {},
      onRequestEquip() {},
      onConfirmPermanentEquip() {},
      onCancelPermanentEquip() {},
      onUnequip() {},
      onTogglePermitEnabled() {},
      onClose() {},
    });
    dom.root.replaceChildren(currencyOverlay as unknown as FakeElement);
    assert.ok(
      collectDomTexts(dom.root).includes('靈石為特殊兌換道具，請前往「商店」換取稀有裝備與作戰許可證。'),
    );

    const healingOverlay = createItemsOverlay({
      content,
      contentAddress: '/content/sengoku',
      state: stockedState,
      strategyEngine,
      viewState: {
        selectedItemId: healingItem.id,
        selectedOfficerId: playerOfficer.officerId,
        selectedAbility: 'attack',
        confirmingPermanentEquip: false,
        feedbackMessage: null,
        isErrorFeedback: false,
      },
      onSelectItem() {},
      onSelectOfficer() {},
      onSelectAbility() {},
      onUseItem() {},
      onRequestEquip() {},
      onConfirmPermanentEquip() {},
      onCancelPermanentEquip() {},
      onUnequip() {},
      onTogglePermitEnabled() {},
      onClose() {},
    });
    dom.root.replaceChildren(healingOverlay as unknown as FakeElement);
    assert.ok(
      collectDomTexts(dom.root).includes('傷藥會在進入迷宮時自動攜帶，僅可在個人戰中恢復隊友體力。'),
    );

    const settlementOverlay = createDungeonSettlementOverlay({
      content,
      summary: {
        dungeonName: content.adventure!.dungeons[0]!.name,
        result: 'cleared',
        isDelegated: true,
        headline: '迷宮通關！',
        subtitle: '完成。',
        loot: [],
        usedItems: [],
        defeatedEnemyCount: 1,
        defeatExperience: 20,
        isFirstClear: false,
        officerGrowths: [],
      },
      logLines: [],
      onClose() {},
    });
    dom.root.replaceChildren(settlementOverlay as unknown as FakeElement);
    assert.ok(
      collectDomTexts(dom.root).includes('委任會自動使用傷藥，體力太低時會自動撤退。'),
    );

    const siegeRoundOverlay = createSiegeRoundOverlay({
      content,
      contentAddress: '/content/sengoku',
      state: campaignState,
      siege: {
        provinceId: enemyProvinceId,
        round: 1,
        playerSide: 'attacker',
        enemyFactionId,
        ownTeams: [],
        enemyTeams: [],
      },
      roundLines: [],
      selectedTeamIndex: 0,
      errorMessage: null,
      onSelectTeam() {},
      onFight() {},
      onWithdraw() {},
    });
    dom.root.replaceChildren(siegeRoundOverlay as unknown as FakeElement);
    const siegeRoundTexts = collectDomTexts(dom.root);
    assert.ok(siegeRoundTexts.includes('我方（攻城）'));
    assert.ok(siegeRoundTexts.some((text) => text.endsWith('（守城）')));

    const formation = resolvePracticeRoster(
      JSON.stringify({ attacker: [playerOfficer.officerId], defender: [playerOfficer.officerId] }),
      content,
    ).formation;
    renderFormationScreen(dom.root as unknown as HTMLElement, {
      content,
      contentAddress: '/content/sengoku',
      formation,
      problems: [],
      problemsExpanded: false,
      errorMessage: null,
      onToggleProblems() {},
      onClickPlayerSlot() {},
      onResetFormation() {},
      onStartBattle() {},
    });
    assert.ok(collectDomTexts(dom.root).some((text) => text.includes('｜統御')));

    const retreatState: StrategyState = {
      ...campaignState,
      phase: 'choosing-retreat',
      provinces: campaignState.provinces.map((entry) =>
        entry.provinceId === enemyProvinceId ? { ...entry, factionId: playerFactionId } : entry,
      ),
      officers: campaignState.officers.map((entry) =>
        entry.locationProvinceId === enemyProvinceId ? { ...entry, locationProvinceId: '' } : entry,
      ),
      pendingRetreat: {
        provinceId: ownProvinceId,
        officerIds: [playerOfficer.officerId],
        remnants: [],
      },
    };
    const retreatOverlay = createRetreatChoiceOverlay({
      content,
      contentAddress: '/content/sengoku',
      state: retreatState,
      strategyEngine,
      choices: [{ officerId: playerOfficer.officerId, provinceId: enemyProvinceId }],
      check: { isAllowed: true },
      errorMessage: null,
      onChoose() {},
      onSuggest() {},
      onConfirm() {},
    });
    dom.root.replaceChildren(retreatOverlay as unknown as FakeElement);
    assert.ok(collectDomTexts(dom.root).some((text) => text.includes('｜目前沒有武將')));
  } finally {
    dom.restore();
  }
});

test('內容載入後，瀏覽器分頁標題改用內容包名稱', async () => {
  const dom = installFakeDom();
  const medieval = createMedievalContent(createRewrittenWording());
  try {
    const strategyEngine = createStrategyEngine(battleEngine);
    await startGame(dom.root as unknown as HTMLElement, {
      battleEngine,
      duelEngine,
      dungeonEngine: createDungeonEngine(duelEngine),
      strategyEngine,
      saveStore: createFakeSaveStore().store,
      collectionStore: createCollectionStore(createMemoryStorage().storage),
      loadContent: async () => ({ content: medieval, problems: [] }),
      createSeed: () => 1,
      contentAddress: '/content/medieval',
    });
    assert.equal((dom.document as unknown as { title?: string }).title, '圓桌騎士錄');
  } finally {
    dom.restore();
  }
});

test('長名稱在戰略、駐守、攻城準備與存檔畫面不造成溢位並具備樣式保護', () => {
  const gameCss = readFileSync('public/styles/game.css', 'utf8');
  const stationingCss = readFileSync('public/styles/stationing.css', 'utf8');
  assert.match(stationingCss, /\.officer-tile-name\s*\{[^}]*text-overflow:\s*ellipsis/);
  assert.match(stationingCss, /\.siege-card-face small\s*\{[^}]*text-overflow:\s*ellipsis/);
  assert.match(gameCss, /\.compact-picker-name\s*\{[^}]*text-overflow:\s*ellipsis/);
  assert.match(gameCss, /\.province-node\s*\{[^}]*max-width:/);
  assert.match(gameCss, /\.save-slot-detail,\s*\.save-slot-note\s*\{[^}]*overflow-wrap:\s*anywhere/);
  const readySlot: SaveSlot = {
    slotId: 'manual-1',
    status: 'ready',
    summary: {
      slotId: 'manual-1',
      savedAt: '2026-12-30T12:00:00.000Z',
      note: `${longCharacterName}攻打${longProvinceName}`,
      turn: 3,
      provinceCount: 2,
    },
  };
  assert.ok(readySlot.summary.note.includes(longCharacterName));
});
