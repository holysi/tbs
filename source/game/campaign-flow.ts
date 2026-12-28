import type { SoundCue } from '../contracts/sound.ts';
import type { BattleEngine, BattleSide } from '../contracts/battle.ts';
import type { ContentProblem, GameContent } from '../contracts/content.ts';
import type { DuelEngine, DungeonEngine } from '../contracts/duel.ts';
import type { MusicScene } from '../contracts/music.ts';
import type { SaveStore } from '../contracts/save.ts';
import type { StrategyEngine, StrategyState } from '../contracts/strategy.ts';
import { showQuickNotice } from './quick-notice.ts';
import { saveQuickly } from './quick-save.ts';
import { createAdventureFlowController } from './adventure-flow-controller.ts';
import { normalEnemyDelayMilliseconds, type BattleScheduler } from './action-playback.ts';
import { createBattleSession, type BattleSession, type BattleSessionSnapshot } from './battle-session.ts';
import { focusFirstInDialog, trapDialogFocus } from './dialog-focus.ts';
import { captureFocusKey, captureScroll, restoreFocusByKey, restoreScroll } from './element-helpers.ts';
import {
  clickFormationSlot,
  cloneFormationState,
  createStrategyFormationState,
  extractPlayerPlacements,
  type FormationState,
} from './formation-state.ts';
import { renderBattleScreen } from './render-battle-screen.ts';
import { renderFormationScreen } from './render-formation-screen.ts';
import type { OfficerSortMode } from './officer-list.ts';
import {
  createDefenderChoiceOverlay,
  createEndTurnConfirmOverlay,
  createEnemySummaryOverlay,
  createTalentRecruitedOverlay,
} from './render-strategy-overlays.ts';
import {
  renderStrategyScreen,
  type PendingStrategyConfirmation,
  type StrategyLeftTab,
  type StrategySelection,
} from './render-strategy-screen.ts';
import type { TalentPanelCallbacks, TalentPanelState } from './render-talent-panel.ts';
import { renderEndingScreen } from './render-title-screen.ts';
import { createSaveDialogController } from './save-dialog-controller.ts';
import {
  createStrategySession,
  type StrategySession,
  type StrategySessionSnapshot,
} from './strategy-session.ts';

export type CampaignFlowOptions = {
  gameArea: HTMLElement;
  content: GameContent;
  contentAddress: string;
  battleEngine: BattleEngine;
  strategyEngine: StrategyEngine;
  dungeonEngine: DungeonEngine;
  duelEngine: DuelEngine;
  saveStore: SaveStore;
  problems: ContentProblem[];
  scheduler: BattleScheduler;
  onSceneChange: (scene: MusicScene) => void;
  onSounds?: ((cues: SoundCue[]) => void) | undefined;
  onQuickLoad: () => void;
  onReturnToTitle: () => void;
};

export type CampaignFlow = {
  startNewCampaign(seed: number): void;
  startLoadedCampaign(state: StrategyState, noticeMessage: string | null): void;
  handleKeyDown(event: KeyboardEvent): void;
  quickSave(): void;
  dispose(): void;
};

export function createCampaignFlow(options: CampaignFlowOptions): CampaignFlow {
  const {
    gameArea,
    content,
    contentAddress,
    battleEngine,
    strategyEngine,
    dungeonEngine,
    duelEngine,
    saveStore,
    problems,
    scheduler,
    onSceneChange,
    onSounds,
    onQuickLoad,
    onReturnToTitle,
  } = options;
  const campaign = content.campaign!;

  let disposed = false;
  let problemsExpanded = false;
  let leftTab: StrategyLeftTab = 'officers';
  let selection: StrategySelection = {
    kind: 'province',
    provinceId: campaign.scenario.provinces[0]?.id ?? '',
  };
  let selectedAttackerIds: string[] = [];
  let replenishAmount = 100;
  let selectedPersuaderId: string | null = null;
  let pendingPanelConfirmation: PendingStrategyConfirmation = null;
  let officerSortMode: OfficerSortMode = 'availability';
  let showOnlyAvailableOfficers = false;
  let talentPanelState: TalentPanelState = {
    selectedSearcherId: null,
    confirmingSearch: false,
  };
  let selectedDefenderIds: string[] = [];
  let confirmingAbandon = false;
  let confirmingEndTurn = false;
  let returnFocusKeyAfterOverlay: string | null = null;
  let activeOverlayKind: string | null = null;
  let wasChoosingDefenders = false;

  let activeBattleSequence = 0;
  let defaultFormation: FormationState | null = null;
  let currentFormation: FormationState | null = null;
  let formationErrorMessage: string | null = null;
  let activeBattleSession: BattleSession | null = null;
  let preferredEnemyDelayMilliseconds = normalEnemyDelayMilliseconds;

  const session: StrategySession = createStrategySession({
    strategyEngine,
    saveStore,
    content,
    onChange(snapshot) {
      if (disposed) return;
      handleSessionChange(snapshot);
    },
  });

  const adventureController = createAdventureFlowController({
    gameArea,
    content,
    contentAddress,
    strategyEngine,
    dungeonEngine,
    duelEngine,
    session,
    problems,
    scheduler,
    getProblemsExpanded: () => problemsExpanded,
    onToggleProblems() {
      problemsExpanded = !problemsExpanded;
    },
    onSounds,
    getPreferredEnemyDelay: () => preferredEnemyDelayMilliseconds,
    setPreferredEnemyDelay(delayMilliseconds) {
      preferredEnemyDelayMilliseconds = delayMilliseconds;
    },
    onRequestRender: () => renderCurrentView(),
  });

  const saveDialogController = createSaveDialogController({
    gameArea,
    content,
    saveStore,
    session,
    onBeforeLoadState() {
      resetBattleSubState();
      adventureController.resetDungeonState();
      adventureController.clearDelegatedSettlement();
      adventureController.closeModal();
    },
    onRequestRender: () => renderCurrentView(),
  });

  function quickSave(): void {
    const { isSaved, message } = saveQuickly(saveStore, session.getSnapshot().state, content);
    showQuickNotice(message, !isSaved);
  }

  function disposeBattleSession(): void {
    if (activeBattleSession !== null) {
      activeBattleSession.dispose();
      activeBattleSession = null;
    }
  }

  function resetBattleSubState(): void {
    disposeBattleSession();
    defaultFormation = null;
    currentFormation = null;
    formationErrorMessage = null;
  }

  function ensureSelectionValid(state: StrategyState): void {
    if (selection.kind === 'officer') {
      const selectedOfficerId = selection.officerId;
      const exists = state.officers.some(
        (entry) =>
          entry.officerId === selectedOfficerId &&
          entry.factionId === campaign.scenario.playerFactionId &&
          entry.status === 'serving',
      );
      if (!exists) {
        const playerProvince = state.provinces.find(
          (entry) => entry.factionId === campaign.scenario.playerFactionId,
        );
        selection = {
          kind: 'province',
          provinceId: playerProvince?.provinceId ?? campaign.scenario.provinces[0]?.id ?? '',
        };
      }
    } else if (selection.kind === 'captive') {
      const selectedCaptiveId = selection.officerId;
      const exists = state.officers.some(
        (entry) =>
          entry.officerId === selectedCaptiveId &&
          entry.factionId === campaign.scenario.playerFactionId &&
          entry.status === 'captive',
      );
      if (!exists) {
        leftTab = 'officers';
        const playerProvince = state.provinces.find(
          (entry) => entry.factionId === campaign.scenario.playerFactionId,
        );
        selection = {
          kind: 'province',
          provinceId: playerProvince?.provinceId ?? campaign.scenario.provinces[0]?.id ?? '',
        };
      }
    }
  }

  function getBattleTitle(state: StrategyState): string {
    const pending = state.pendingBattle;
    if (pending === null) return `${content.name}｜合戰`;
    const provinceName =
      campaign.scenario.provinces.find((entry) => entry.id === pending.provinceId)?.name ??
      pending.provinceId;
    const roleLabel = pending.playerSide === 'attacker' ? '我方進攻' : '我方防守';
    return `${provinceName}之戰｜${roleLabel}`;
  }

  function prepareStrategyFormation(snapshot: StrategySessionSnapshot): void {
    const { state } = snapshot;
    if (state.pendingBattle === null) return;
    activeBattleSequence = snapshot.battleSequence;
    const attackerPlacements = strategyEngine.suggestPlacements(state, 'attacker', content);
    const defenderPlacements = strategyEngine.suggestPlacements(state, 'defender', content);
    defaultFormation = createStrategyFormationState(
      attackerPlacements,
      defenderPlacements,
      state.officers,
    );
    currentFormation = cloneFormationState(defaultFormation);
    formationErrorMessage = null;
  }

  function renderStrategyFormationView(snapshot: StrategySessionSnapshot): void {
    const { state } = snapshot;
    if (disposed || state.pendingBattle === null || currentFormation === null) return;
    const playerSide: BattleSide = state.pendingBattle.playerSide;
    const focusKey = captureFocusKey(gameArea);

    renderFormationScreen(gameArea, {
      content,
      contentAddress,
      formation: currentFormation,
      playerSide,
      screenTitle: `${getBattleTitle(state)}｜布陣`,
      problems,
      problemsExpanded,
      errorMessage: formationErrorMessage,
      onToggleProblems() {
        problemsExpanded = !problemsExpanded;
        renderStrategyFormationView(session.getSnapshot());
      },
      onClickPlayerSlot(position) {
        if (currentFormation === null) return;
        formationErrorMessage = null;
        currentFormation = clickFormationSlot(currentFormation, position, playerSide);
        renderStrategyFormationView(session.getSnapshot());
      },
      onResetFormation() {
        if (defaultFormation === null) return;
        formationErrorMessage = null;
        currentFormation = cloneFormationState(defaultFormation);
        renderStrategyFormationView(session.getSnapshot());
      },
      onStartBattle() {
        beginStrategyBattle(session.getSnapshot());
      },
    });
    restoreFocusByKey(gameArea, focusKey);
  }

  function renderStrategyBattleView(
    battleSnapshot: BattleSessionSnapshot,
    previousPhase: BattleSessionSnapshot['interaction']['phase'] | null,
  ): void {
    if (disposed) return;
    const strategySnapshot = session.getSnapshot();
    const focusKey = captureFocusKey(gameArea);
    preferredEnemyDelayMilliseconds = battleSnapshot.enemyDelayMilliseconds;

    renderBattleScreen(gameArea, {
      content,
      contentAddress,
      snapshot: battleSnapshot,
      mode: 'campaign',
      screenTitle: getBattleTitle(strategySnapshot.state),
      problems,
      problemsExpanded,
      onToggleProblems() {
        problemsExpanded = !problemsExpanded;
        if (activeBattleSession !== null) {
          renderStrategyBattleView(
            activeBattleSession.getSnapshot(),
            battleSnapshot.interaction.phase,
          );
        }
      },
      onToggleEnemySpeed() {
        activeBattleSession?.toggleEnemySpeed();
      },
      onSelectCommandKind(commandKind) {
        activeBattleSession?.selectCommandKind(commandKind);
      },
      onCancelSelection() {
        activeBattleSession?.cancelSelection();
      },
      onSubmitTarget(targetUnitId, turnSequence) {
        activeBattleSession?.submitTarget(targetUnitId, turnSequence);
      },
      onSubmitWait(turnSequence) {
        activeBattleSession?.submitWait(turnSequence);
      },
      onRequestRetreat() {
        activeBattleSession?.requestRetreat();
      },
      onCancelRetreat() {
        activeBattleSession?.cancelRetreat();
      },
      onConfirmRetreat(turnSequence) {
        activeBattleSession?.confirmRetreat(turnSequence);
      },
      onSkipTacticShow() {
        activeBattleSession?.skipTacticShow();
      },
      onReturnToFormation() {
        disposeBattleSession();
        renderStrategyFormationView(session.getSnapshot());
      },
      onReturnToMap() {
        const finalBattleState = battleSnapshot.state;
        const sequenceToFinish = strategySnapshot.battleSequence;
        disposeBattleSession();
        session.completeBattle(finalBattleState, sequenceToFinish);
      },
    });

    if (
      battleSnapshot.interaction.phase === 'selecting-target' &&
      previousPhase !== 'selecting-target'
    ) {
      const firstTarget = gameArea.querySelector<HTMLButtonElement>('.unit-card.is-targetable');
      if (firstTarget !== null) {
        firstTarget.focus();
        return;
      }
    }
    if (
      battleSnapshot.interaction.phase === 'confirming-retreat' &&
      previousPhase !== 'confirming-retreat'
    ) {
      restoreFocusByKey(gameArea, 'cancel-retreat');
      return;
    }
    restoreFocusByKey(gameArea, focusKey);
  }

  function beginStrategyBattle(snapshot: StrategySessionSnapshot): void {
    const { state } = snapshot;
    if (disposed || state.pendingBattle === null || currentFormation === null) return;
    disposeBattleSession();
    formationErrorMessage = null;
    problemsExpanded = false;

    const playerSide = state.pendingBattle.playerSide;
    let setup;
    try {
      const playerPlacements = extractPlayerPlacements(currentFormation, playerSide);
      setup = strategyEngine.createBattleSetup(state, playerPlacements, content);
    } catch (error) {
      formationErrorMessage =
        error instanceof Error && error.message.trim() !== ''
          ? error.message
          : '無法建立合戰設定，請確認布陣。';
      renderStrategyFormationView(snapshot);
      return;
    }

    let lastPhase: BattleSessionSnapshot['interaction']['phase'] | null = null;
    activeBattleSession = createBattleSession({
      battleEngine,
      content,
      setup,
      playerSide,
      scheduler,
      initialEnemyDelayMilliseconds: preferredEnemyDelayMilliseconds,
      onChange(battleSnapshot) {
        const previousPhase = lastPhase;
        lastPhase = battleSnapshot.interaction.phase;
        renderStrategyBattleView(battleSnapshot, previousPhase);
      },
      onSounds,
    });
    activeBattleSession.start();
  }

  function renderStrategyView(snapshot: StrategySessionSnapshot): void {
    const { state } = snapshot;
    ensureSelectionValid(state);
    const focusKey = captureFocusKey(gameArea);
    const scrollPositions = captureScroll(gameArea);
    const previousOverlay = activeOverlayKind;

    const shell = renderStrategyScreen(gameArea, {
      content,
      contentAddress,
      state,
      strategyEngine,
      logEntries: snapshot.logEntries,
      problems,
      problemsExpanded,
      noticeMessage: snapshot.noticeMessage,
      errorMessage: snapshot.errorMessage,
      leftTab,
      selection,
      selectedAttackerIds,
      replenishAmount,
      selectedPersuaderId,
      pendingConfirmation: pendingPanelConfirmation,
      officerSortMode,
      showOnlyAvailableOfficers,
      onToggleProblems() {
        problemsExpanded = !problemsExpanded;
        renderCurrentView();
      },
      onReturnToTitle() {
        disposeBattleSession();
        onReturnToTitle();
      },
      onDismissMessages() {
        session.clearMessages();
      },
      onSelectLeftTab(tab) {
        leftTab = tab;
        pendingPanelConfirmation = null;
        renderCurrentView();
      },
      onSelectProvince(provinceId) {
        selection = { kind: 'province', provinceId };
        pendingPanelConfirmation = null;
        talentPanelState = { ...talentPanelState, confirmingSearch: false };
        adventureController.resetPanelState();
        renderCurrentView();
      },
      onSelectOfficer(officerId) {
        selection = { kind: 'officer', officerId };
        leftTab = 'officers';
        pendingPanelConfirmation = null;
        talentPanelState = { ...talentPanelState, confirmingSearch: false };
        adventureController.resetPanelState();
        const officer = state.officers.find((entry) => entry.officerId === officerId);
        if (officer !== undefined) {
          const missing = Math.max(0, officer.troopLimit - officer.troops);
          replenishAmount = Math.min(100, missing);
        }
        renderCurrentView();
      },
      onSelectCaptive(officerId) {
        selection = { kind: 'captive', officerId };
        leftTab = 'captives';
        pendingPanelConfirmation = null;
        renderCurrentView();
      },
      onToggleAttacker(officerId) {
        pendingPanelConfirmation = null;
        if (selectedAttackerIds.includes(officerId)) {
          selectedAttackerIds = selectedAttackerIds.filter((id) => id !== officerId);
        } else if (selectedAttackerIds.length < content.battleSettings.maximumUnitsPerSide) {
          selectedAttackerIds = [...selectedAttackerIds, officerId];
        }
        renderCurrentView();
      },
      onChangeReplenishAmount(amount) {
        replenishAmount = amount;
        renderCurrentView();
      },
      onSubmitReplenish(officerId, troops) {
        pendingPanelConfirmation = null;
        session.submitCommand(
          { kind: 'replenish', officerId, troops },
          session.getSnapshot().commandSequence,
        );
      },
      onSelectPersuader(officerId) {
        selectedPersuaderId = officerId;
        pendingPanelConfirmation = null;
        renderCurrentView();
      },
      onSetPendingConfirmation(confirmation) {
        pendingPanelConfirmation = confirmation;
        renderCurrentView();
      },
      onConfirmAttack(provinceId, officerIds) {
        pendingPanelConfirmation = null;
        selectedAttackerIds = [];
        session.submitCommand(
          { kind: 'attack', provinceId, officerIds },
          session.getSnapshot().commandSequence,
        );
      },
      onConfirmConstruct(officerId) {
        pendingPanelConfirmation = null;
        session.submitCommand(
          { kind: 'construct', officerId },
          session.getSnapshot().commandSequence,
        );
      },
      onConfirmScout(provinceId) {
        pendingPanelConfirmation = null;
        session.submitCommand(
          { kind: 'scout', provinceId },
          session.getSnapshot().commandSequence,
        );
      },
      onConfirmTrain(officerId) {
        pendingPanelConfirmation = null;
        session.submitCommand(
          { kind: 'train', officerId },
          session.getSnapshot().commandSequence,
        );
      },
      onConfirmPersuade(officerId, captiveId) {
        pendingPanelConfirmation = null;
        session.submitCommand(
          { kind: 'persuade', officerId, captiveId },
          session.getSnapshot().commandSequence,
        );
      },
      onConfirmReplenishAll() {
        pendingPanelConfirmation = null;
        session.submitReplenishAll(session.getSnapshot().commandSequence);
      },
      onChangeOfficerSortMode(mode) {
        officerSortMode = mode;
        renderCurrentView();
      },
      onToggleOnlyAvailableOfficers(onlyAvailable) {
        showOnlyAvailableOfficers = onlyAvailable;
        renderCurrentView();
      },
      onOpenSaveDialog() {
        if (session.getSnapshot().state.phase !== 'player-actions') return;
        saveDialogController.open('save');
      },
      onOpenLoadDialog() {
        saveDialogController.open('load');
      },
      onQuickSave: quickSave,
      onQuickLoad,
      onOpenItemsDialog: () => adventureController.openModal('items'),
      onOpenShopDialog: () => adventureController.openModal('shop'),
      onOpenGalleryDialog: () => adventureController.openModal('gallery'),
      adventurePanelState: adventureController.getPanelState(),
      adventurePanelCallbacks: adventureController.getPanelCallbacks(),
      talentPanelState,
      talentPanelCallbacks: {
        onSelectSearcher(officerId) {
          talentPanelState = { selectedSearcherId: officerId, confirmingSearch: false };
          renderCurrentView();
        },
        onRequestSearch() {
          talentPanelState = { ...talentPanelState, confirmingSearch: true };
          adventureController.resetPanelState();
          renderCurrentView();
        },
        onCancelSearch() {
          talentPanelState = { ...talentPanelState, confirmingSearch: false };
          renderCurrentView();
        },
        onConfirmSearch(provinceId, officerId) {
          talentPanelState = { ...talentPanelState, confirmingSearch: false };
          session.submitCommand(
            { kind: 'search-talent', provinceId, officerId },
            session.getSnapshot().commandSequence,
          );
        },
      } satisfies TalentPanelCallbacks,
      onRequestEndTurn() {
        const latest = session.getSnapshot();
        if (latest.state.phase !== 'player-actions') return;
        if (latest.state.actionPoints > 0) {
          returnFocusKeyAfterOverlay = captureFocusKey(gameArea);
          confirmingEndTurn = true;
          renderCurrentView();
          return;
        }
        session.submitCommand({ kind: 'end-turn' }, latest.commandSequence);
      },
    });

    let overlayElement: HTMLElement | null = null;
    let nextOverlayKind: string | null = null;
    let preferredDialogFocus: string | undefined;
    let scene: MusicScene = 'strategy-map';

    const saveOverlay = saveDialogController.createOverlay(state);
    if (saveOverlay !== null) {
      nextOverlayKind = 'save';
      overlayElement = saveOverlay.element;
      preferredDialogFocus = saveOverlay.preferredFocusKey;
    } else if (state.phase === 'choosing-defenders' && state.pendingBattle !== null) {
      nextOverlayKind = 'defenders';
      overlayElement = createDefenderChoiceOverlay({
        content,
        contentAddress,
        state,
        strategyEngine,
        selectedDefenderIds,
        confirmingAbandon,
        errorMessage: snapshot.errorMessage,
        onToggleDefender(officerId) {
          if (selectedDefenderIds.includes(officerId)) {
            selectedDefenderIds = selectedDefenderIds.filter((id) => id !== officerId);
          } else if (selectedDefenderIds.length < content.battleSettings.maximumUnitsPerSide) {
            selectedDefenderIds = [...selectedDefenderIds, officerId];
          }
          renderCurrentView();
        },
        onReplenishDefenders() {
          session.submitReplenishAll(session.getSnapshot().commandSequence, selectedDefenderIds);
        },
        onConfirmDefend() {
          const chosen = [...selectedDefenderIds];
          selectedDefenderIds = [];
          confirmingAbandon = false;
          session.submitCommand(
            { kind: 'choose-defenders', officerIds: chosen },
            session.getSnapshot().commandSequence,
          );
        },
        onRequestAbandon() {
          confirmingAbandon = true;
          renderCurrentView();
        },
        onCancelAbandon() {
          confirmingAbandon = false;
          renderCurrentView();
        },
        onConfirmAbandon() {
          selectedDefenderIds = [];
          confirmingAbandon = false;
          session.submitCommand(
            { kind: 'choose-defenders', officerIds: [] },
            session.getSnapshot().commandSequence,
          );
        },
      });
      preferredDialogFocus = confirmingAbandon ? 'abandon-cancel' : undefined;
    } else if (snapshot.enemySummaryLines.length > 0) {
      nextOverlayKind = 'enemy-summary';
      overlayElement = createEnemySummaryOverlay({
        turn: state.turn,
        lines: snapshot.enemySummaryLines,
        onClose() {
          session.dismissEnemySummary();
        },
      });
      preferredDialogFocus = 'enemy-summary-close';
    } else if (snapshot.recruitedTalent !== null) {
      nextOverlayKind = 'talent-recruited';
      overlayElement = createTalentRecruitedOverlay({
        content,
        contentAddress,
        state,
        provinceId: snapshot.recruitedTalent.provinceId,
        searcherId: snapshot.recruitedTalent.searcherId,
        officerId: snapshot.recruitedTalent.officerId,
        isRoaming: snapshot.recruitedTalent.isRoaming,
        onClose() {
          session.dismissRecruitedTalent();
        },
      });
      preferredDialogFocus = 'talent-recruited-close';
    } else {
      const settlementOverlay = adventureController.createSettlementOverlayIfActive();
      const storyOverlay =
        settlementOverlay === null ? adventureController.createStoryOverlayIfActive(snapshot) : null;
      const modalOverlay =
        settlementOverlay === null && storyOverlay === null
          ? adventureController.createModalOverlay(snapshot)
          : null;
      const pickedOverlay = settlementOverlay ?? storyOverlay ?? modalOverlay;
      if (storyOverlay !== null && storyOverlay.overlayKind !== 'story-skill-unlocked') {
        scene = 'story';
      }
      if (pickedOverlay !== null) {
        nextOverlayKind = pickedOverlay.overlayKind;
        overlayElement = pickedOverlay.element;
        preferredDialogFocus = pickedOverlay.preferredFocusKey;
      } else if (confirmingEndTurn) {
        nextOverlayKind = 'end-turn';
        overlayElement = createEndTurnConfirmOverlay({
          remainingActionPoints: state.actionPoints,
          onConfirm() {
            confirmingEndTurn = false;
            session.submitCommand({ kind: 'end-turn' }, session.getSnapshot().commandSequence);
          },
          onCancel() {
            confirmingEndTurn = false;
            renderCurrentView();
            restoreFocusByKey(gameArea, returnFocusKeyAfterOverlay);
            returnFocusKeyAfterOverlay = null;
          },
        });
        preferredDialogFocus = 'end-turn-cancel';
      }
    }

    onSceneChange(scene);
    activeOverlayKind = nextOverlayKind;
    if (overlayElement !== null) shell.append(overlayElement);
    restoreScroll(gameArea, scrollPositions);
    if (overlayElement !== null) {
      const dialogElement = overlayElement.querySelector<HTMLElement>('[role="dialog"]');
      if (dialogElement !== null) {
        if (previousOverlay !== nextOverlayKind) {
          focusFirstInDialog(dialogElement, preferredDialogFocus);
        } else if (focusKey !== null && dialogElement.querySelector(`[data-focus-key="${focusKey}"]`) !== null) {
          restoreFocusByKey(dialogElement, focusKey);
        } else {
          focusFirstInDialog(dialogElement, preferredDialogFocus);
        }
      }
      return;
    }

    if (previousOverlay !== null && returnFocusKeyAfterOverlay !== null) {
      restoreFocusByKey(gameArea, returnFocusKeyAfterOverlay);
      returnFocusKeyAfterOverlay = null;
      return;
    }
    restoreFocusByKey(gameArea, focusKey);
  }

  function renderCurrentView(): void {
    if (disposed) return;
    const snapshot = session.getSnapshot();
    const { state } = snapshot;

    if (state.phase === 'finished') {
      onSceneChange('strategy-map');
      resetBattleSubState();
      adventureController.resetDungeonState();
      saveDialogController.clearSilent();
      confirmingEndTurn = false;
      activeOverlayKind = null;
      renderEndingScreen(gameArea, { content, state, strategyEngine, logEntries: snapshot.logEntries, onReturnToTitle });
      return;
    }

    if (state.phase === 'dungeon' && state.pendingDungeon !== null) {
      onSceneChange('dungeon');
      resetBattleSubState();
      saveDialogController.clearSilent();
      confirmingEndTurn = false;
      activeOverlayKind = null;
      adventureController.renderDungeonPhase(snapshot);
      return;
    }

    adventureController.resetDungeonState();

    if (state.phase === 'battle' && state.pendingBattle !== null) {
      onSceneChange('battle');
      saveDialogController.clearSilent();
      confirmingEndTurn = false;
      activeOverlayKind = null;
      if (activeBattleSession !== null && activeBattleSequence === snapshot.battleSequence) {
        renderStrategyBattleView(activeBattleSession.getSnapshot(), null);
        return;
      }
      if (currentFormation === null || activeBattleSequence !== snapshot.battleSequence) {
        prepareStrategyFormation(snapshot);
      }
      renderStrategyFormationView(snapshot);
      return;
    }

    resetBattleSubState();
    renderStrategyView(snapshot);
  }

  function handleSessionChange(snapshot: StrategySessionSnapshot): void {
    const isChoosingDefenders = snapshot.state.phase === 'choosing-defenders';
    if (isChoosingDefenders && !wasChoosingDefenders) {
      const choices = strategyEngine.listDefenderChoices(
        snapshot.state,
        campaign.scenario.playerFactionId,
      );
      const readyChoices = choices.filter((choice) => !choice.needsTroops);
      const freshIds = readyChoices
        .filter((choice) => !choice.isTired)
        .map((choice) => choice.officerId);
      const initialIds =
        freshIds.length > 0 ? freshIds : readyChoices.map((choice) => choice.officerId);
      selectedDefenderIds = initialIds.slice(0, content.battleSettings.maximumUnitsPerSide);
      confirmingAbandon = false;
    }
    wasChoosingDefenders = isChoosingDefenders;
    renderCurrentView();
  }

  return {
    startNewCampaign(seed: number): void {
      const playerProvince = campaign.scenario.startingFactions.find(
        (entry) => entry.factionId === campaign.scenario.playerFactionId,
      )?.provinceIds[0];
      selection = {
        kind: 'province',
        provinceId: playerProvince ?? campaign.scenario.provinces[0]?.id ?? '',
      };
      leftTab = 'officers';
      officerSortMode = 'availability';
      showOnlyAvailableOfficers = false;
      talentPanelState = { selectedSearcherId: null, confirmingSearch: false };
      selectedAttackerIds = [];
      pendingPanelConfirmation = null;
      adventureController.clearDelegatedSettlement();
      session.startNewCampaign(seed);
    },

    startLoadedCampaign(state: StrategyState, noticeMessage: string | null): void {
      const playerProvince = state.provinces.find(
        (entry) => entry.factionId === campaign.scenario.playerFactionId,
      );
      selection = {
        kind: 'province',
        provinceId: playerProvince?.provinceId ?? campaign.scenario.provinces[0]?.id ?? '',
      };
      leftTab = 'officers';
      officerSortMode = 'availability';
      showOnlyAvailableOfficers = false;
      talentPanelState = { selectedSearcherId: null, confirmingSearch: false };
      selectedAttackerIds = [];
      pendingPanelConfirmation = null;
      adventureController.clearDelegatedSettlement();
      session.loadCampaignState(state, noticeMessage);
    },

    quickSave,

    handleKeyDown(event: KeyboardEvent): void {
      if (disposed) return;
      const snapshot = session.getSnapshot();

      const activeDialog = gameArea.querySelector<HTMLElement>('[role="dialog"]');
      if (activeDialog !== null && trapDialogFocus(activeDialog, event)) {
        return;
      }

      if (saveDialogController.isOpen()) {
        if (event.key === 'Escape') {
          event.preventDefault();
          saveDialogController.handleEscapeKey();
        }
        return;
      }

      if (snapshot.state.phase === 'choosing-defenders') {
        if (event.key === 'Escape' && confirmingAbandon) {
          event.preventDefault();
          confirmingAbandon = false;
          renderCurrentView();
        }
        return;
      }

      if (snapshot.enemySummaryLines.length > 0) {
        if (event.key === 'Escape' || event.key === 'Enter') {
          event.preventDefault();
          session.dismissEnemySummary();
        }
        return;
      }

      if (snapshot.recruitedTalent !== null) {
        if (event.key === 'Escape' || event.key === 'Enter') {
          event.preventDefault();
          session.dismissRecruitedTalent();
        }
        return;
      }

      if (event.key === 'Escape' && talentPanelState.confirmingSearch) {
        event.preventDefault();
        talentPanelState = { ...talentPanelState, confirmingSearch: false };
        renderCurrentView();
        return;
      }

      if (adventureController.handleKeyDown(event, snapshot)) return;

      if (confirmingEndTurn) {
        if (event.key === 'Escape') {
          event.preventDefault();
          confirmingEndTurn = false;
          renderCurrentView();
          restoreFocusByKey(gameArea, returnFocusKeyAfterOverlay);
          returnFocusKeyAfterOverlay = null;
        }
        return;
      }

      if (snapshot.state.phase === 'battle') {
        if (event.key === 'Escape') {
          if (activeBattleSession !== null) {
            const phase = activeBattleSession.getSnapshot().interaction.phase;
            if (phase === 'selecting-target') {
              activeBattleSession.cancelSelection();
            } else if (phase === 'confirming-retreat') {
              activeBattleSession.cancelRetreat();
            }
          } else if (currentFormation !== null && currentFormation.selectedUnitId !== null) {
            currentFormation = { ...currentFormation, selectedUnitId: null };
            renderStrategyFormationView(snapshot);
          }
        }
        return;
      }

      if (event.key === 'Escape' && pendingPanelConfirmation !== null) {
        pendingPanelConfirmation = null;
        renderCurrentView();
      }
    },

    dispose(): void {
      disposed = true;
      disposeBattleSession();
      adventureController.dispose();
    },
  };
}
