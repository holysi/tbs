import type { BattleEngine, BattleSide } from '../contracts/battle.ts';
import type { ContentProblem, GameContent } from '../contracts/content.ts';
import type { SaveSlotId, SaveStore } from '../contracts/save.ts';
import type { StrategyEngine, StrategyState } from '../contracts/strategy.ts';
import {
  createBattleSession,
  normalEnemyDelayMilliseconds,
  type BattleScheduler,
  type BattleSession,
  type BattleSessionSnapshot,
} from './battle-session.ts';
import { focusFirstInDialog, trapDialogFocus } from './dialog-focus.ts';
import { getCurrentDialogueView } from './dialogue-state.ts';
import { captureFocusKey, restoreFocusByKey } from './element-helpers.ts';
import {
  clickFormationSlot,
  cloneFormationState,
  createStrategyFormationState,
  extractPlayerPlacements,
  type FormationState,
} from './formation-state.ts';
import { renderBattleScreen } from './render-battle-screen.ts';
import { renderFormationScreen } from './render-formation-screen.ts';
import {
  createSaveDialogOverlay,
  type PendingSaveConfirmation,
  type SaveDialogMode,
} from './render-save-dialog.ts';
import {
  createDefenderChoiceOverlay,
  createDialogueOverlay,
  createEndTurnConfirmOverlay,
  createEnemySummaryOverlay,
} from './render-strategy-overlays.ts';
import {
  renderStrategyScreen,
  type PendingStrategyConfirmation,
  type StrategyLeftTab,
  type StrategySelection,
} from './render-strategy-screen.ts';
import { renderEndingScreen } from './render-title-screen.ts';
import { buildExportFileName } from './save-formatters.ts';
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
  saveStore: SaveStore;
  problems: ContentProblem[];
  scheduler: BattleScheduler;
  onReturnToTitle: () => void;
};

export type CampaignFlow = {
  startNewCampaign(seed: number): void;
  startLoadedCampaign(state: StrategyState, noticeMessage: string | null): void;
  handleKeyDown(event: KeyboardEvent): void;
  dispose(): void;
};

type SaveDialogState = {
  mode: SaveDialogMode;
  noteInput: string;
  feedbackMessage: string | null;
  isErrorFeedback: boolean;
  pendingConfirmation: PendingSaveConfirmation | null;
};

function triggerTextDownload(fileName: string, text: string): void {
  const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
  const address = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = address;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(address);
}

export function createCampaignFlow(options: CampaignFlowOptions): CampaignFlow {
  const {
    gameArea,
    content,
    contentAddress,
    battleEngine,
    strategyEngine,
    saveStore,
    problems,
    scheduler,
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
  let selectedDefenderIds: string[] = [];
  let confirmingAbandon = false;
  let confirmingEndTurn = false;
  let saveDialog: SaveDialogState | null = null;
  let returnFocusKeyAfterOverlay: string | null = null;
  let activeOverlayKind: string | null = null;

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
    });
    activeBattleSession.start();
  }

  function executeSaveSlot(slotId: SaveSlotId): void {
    if (saveDialog === null) return;
    const snapshot = session.getSnapshot();
    if (snapshot.state.phase !== 'player-actions') {
      saveDialog = {
        ...saveDialog,
        feedbackMessage: '只有玩家行動階段可以存檔。',
        isErrorFeedback: true,
        pendingConfirmation: null,
      };
      renderCurrentView();
      return;
    }
    try {
      const result = saveStore.save(slotId, snapshot.state, saveDialog.noteInput, content);
      if (result.isSaved) {
        saveDialog = {
          ...saveDialog,
          feedbackMessage: '存檔成功。',
          isErrorFeedback: false,
          pendingConfirmation: null,
        };
      } else {
        saveDialog = {
          ...saveDialog,
          feedbackMessage: `存檔失敗：${result.reason}`,
          isErrorFeedback: true,
          pendingConfirmation: null,
        };
      }
    } catch (error) {
      saveDialog = {
        ...saveDialog,
        feedbackMessage:
          error instanceof Error && error.message.trim() !== ''
            ? `存檔失敗：${error.message}`
            : '存檔時發生未知錯誤。',
        isErrorFeedback: true,
        pendingConfirmation: null,
      };
    }
    renderCurrentView();
  }

  function executeLoadSlot(slotId: SaveSlotId): void {
    try {
      const result = saveStore.load(slotId, content);
      if (!result.isLoaded) {
        if (saveDialog !== null) {
          saveDialog = {
            ...saveDialog,
            feedbackMessage: `讀檔失敗：${result.reason}`,
            isErrorFeedback: true,
            pendingConfirmation: null,
          };
          renderCurrentView();
        }
        return;
      }
      saveDialog = null;
      resetBattleSubState();
      const notice = result.isBackup
        ? '正式存檔損壞，已自動改用備份存檔復原。'
        : '已成功讀取存檔。';
      session.loadCampaignState(result.state, notice);
    } catch (error) {
      if (saveDialog !== null) {
        saveDialog = {
          ...saveDialog,
          feedbackMessage:
            error instanceof Error && error.message.trim() !== ''
              ? `讀檔失敗：${error.message}`
              : '讀檔時發生未知錯誤。',
          isErrorFeedback: true,
          pendingConfirmation: null,
        };
        renderCurrentView();
      }
    }
  }

  function executeImportSlot(slotId: SaveSlotId, text: string): void {
    if (saveDialog === null) return;
    try {
      const result = saveStore.importText(slotId, text, content);
      if (result.isSaved) {
        saveDialog = {
          ...saveDialog,
          feedbackMessage: '已成功匯入存檔。',
          isErrorFeedback: false,
          pendingConfirmation: null,
        };
      } else {
        saveDialog = {
          ...saveDialog,
          feedbackMessage: `匯入失敗：${result.reason}`,
          isErrorFeedback: true,
          pendingConfirmation: null,
        };
      }
    } catch (error) {
      saveDialog = {
        ...saveDialog,
        feedbackMessage:
          error instanceof Error && error.message.trim() !== ''
            ? `匯入失敗：${error.message}`
            : '匯入存檔時發生未知錯誤。',
        isErrorFeedback: true,
        pendingConfirmation: null,
      };
    }
    renderCurrentView();
  }

  function openSaveDialog(mode: SaveDialogMode): void {
    returnFocusKeyAfterOverlay = captureFocusKey(gameArea);
    saveDialog = {
      mode,
      noteInput: '',
      feedbackMessage: null,
      isErrorFeedback: false,
      pendingConfirmation: null,
    };
    renderCurrentView();
  }

  function closeSaveDialog(): void {
    saveDialog = null;
    renderCurrentView();
    restoreFocusByKey(gameArea, returnFocusKeyAfterOverlay);
    returnFocusKeyAfterOverlay = null;
  }

  function renderStrategyView(snapshot: StrategySessionSnapshot): void {
    const { state } = snapshot;
    ensureSelectionValid(state);
    const focusKey = captureFocusKey(gameArea);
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
        renderCurrentView();
      },
      onSelectOfficer(officerId) {
        selection = { kind: 'officer', officerId };
        leftTab = 'officers';
        pendingPanelConfirmation = null;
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
      onOpenSaveDialog() {
        if (session.getSnapshot().state.phase !== 'player-actions') return;
        openSaveDialog('save');
      },
      onOpenLoadDialog() {
        openSaveDialog('load');
      },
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

    if (saveDialog !== null) {
      nextOverlayKind = 'save';
      const slots = saveStore.listSlots(content);
      overlayElement = createSaveDialogOverlay({
        mode: saveDialog.mode,
        canSave: state.phase === 'player-actions',
        slots,
        noteInput: saveDialog.noteInput,
        feedbackMessage: saveDialog.feedbackMessage,
        isErrorFeedback: saveDialog.isErrorFeedback,
        pendingConfirmation: saveDialog.pendingConfirmation,
        onChangeMode(nextMode) {
          if (saveDialog === null) return;
          saveDialog = {
            ...saveDialog,
            mode: nextMode,
            pendingConfirmation: null,
            feedbackMessage: null,
          };
          renderCurrentView();
        },
        onChangeNote(note) {
          if (saveDialog === null) return;
          saveDialog = { ...saveDialog, noteInput: note };
        },
        onRequestSave(slotId) {
          if (saveDialog === null) return;
          const slot = slots.find((entry) => entry.slotId === slotId);
          if (slot !== undefined && slot.status !== 'empty') {
            saveDialog = {
              ...saveDialog,
              pendingConfirmation: { kind: 'overwrite', slotId },
              feedbackMessage: null,
            };
            renderCurrentView();
            return;
          }
          executeSaveSlot(slotId);
        },
        onRequestLoad(slotId) {
          if (saveDialog === null) return;
          saveDialog = {
            ...saveDialog,
            pendingConfirmation: { kind: 'load', slotId },
            feedbackMessage: null,
          };
          renderCurrentView();
        },
        onExportSlot(slotId) {
          if (saveDialog === null) return;
          const exportedText = saveStore.exportText(slotId, content);
          if (exportedText === null) {
            saveDialog = {
              ...saveDialog,
              feedbackMessage: '匯出失敗：無法讀取此欄位存檔。',
              isErrorFeedback: true,
            };
            renderCurrentView();
            return;
          }
          triggerTextDownload(buildExportFileName(slotId), exportedText);
          saveDialog = {
            ...saveDialog,
            feedbackMessage: `已匯出 ${buildExportFileName(slotId)}。`,
            isErrorFeedback: false,
          };
          renderCurrentView();
        },
        onImportTextSelected(slotId, text) {
          if (saveDialog === null) return;
          const slot = slots.find((entry) => entry.slotId === slotId);
          if (slot !== undefined && slot.status !== 'empty') {
            saveDialog = {
              ...saveDialog,
              pendingConfirmation: { kind: 'import-overwrite', slotId, text },
              feedbackMessage: null,
            };
            renderCurrentView();
            return;
          }
          executeImportSlot(slotId, text);
        },
        onConfirmPending() {
          if (saveDialog === null || saveDialog.pendingConfirmation === null) return;
          const pending = saveDialog.pendingConfirmation;
          if (pending.kind === 'overwrite') {
            executeSaveSlot(pending.slotId);
          } else if (pending.kind === 'load') {
            executeLoadSlot(pending.slotId);
          } else {
            executeImportSlot(pending.slotId, pending.text);
          }
        },
        onCancelPending() {
          if (saveDialog === null) return;
          saveDialog = { ...saveDialog, pendingConfirmation: null };
          renderCurrentView();
        },
        onClose() {
          closeSaveDialog();
        },
      });
      preferredDialogFocus =
        saveDialog.pendingConfirmation !== null ? 'save-confirm-cancel' : 'save-dialog-close';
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
    } else {
      const activeDialogue = getCurrentDialogueView(snapshot.dialogueQueue);
      if (activeDialogue !== null) {
        nextOverlayKind = 'dialogue';
        overlayElement = createDialogueOverlay({
          content,
          contentAddress,
          dialogue: activeDialogue,
          onAdvance() {
            session.advanceDialogue();
          },
          onSkip() {
            session.skipDialogue();
          },
        });
        preferredDialogFocus = 'dialogue-advance';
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

    activeOverlayKind = nextOverlayKind;
    if (overlayElement !== null) {
      shell.append(overlayElement);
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
      resetBattleSubState();
      saveDialog = null;
      confirmingEndTurn = false;
      activeOverlayKind = null;
      renderEndingScreen(gameArea, {
        content,
        state,
        strategyEngine,
        logEntries: snapshot.logEntries,
        onReturnToTitle,
      });
      return;
    }

    if (state.phase === 'battle' && state.pendingBattle !== null) {
      saveDialog = null;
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
    if (snapshot.state.phase === 'choosing-defenders') {
      const available = strategyEngine.listAvailableOfficerIds(
        snapshot.state,
        campaign.scenario.playerFactionId,
      );
      selectedDefenderIds = available.slice(0, content.battleSettings.maximumUnitsPerSide);
      confirmingAbandon = false;
    }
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
      selectedAttackerIds = [];
      pendingPanelConfirmation = null;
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
      selectedAttackerIds = [];
      pendingPanelConfirmation = null;
      session.loadCampaignState(state, noticeMessage);
    },

    handleKeyDown(event: KeyboardEvent): void {
      if (disposed) return;
      const snapshot = session.getSnapshot();

      const activeDialog = gameArea.querySelector<HTMLElement>('[role="dialog"]');
      if (activeDialog !== null && trapDialogFocus(activeDialog, event)) {
        return;
      }

      if (saveDialog !== null) {
        if (event.key === 'Escape') {
          event.preventDefault();
          if (saveDialog.pendingConfirmation !== null) {
            saveDialog = { ...saveDialog, pendingConfirmation: null };
            renderCurrentView();
          } else {
            closeSaveDialog();
          }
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

      if (getCurrentDialogueView(snapshot.dialogueQueue) !== null) {
        if (event.key === 'Escape') {
          event.preventDefault();
          session.skipDialogue();
          return;
        }
        if (event.key === 'Enter' || event.key === ' ') {
          const active = document.activeElement;
          if (active instanceof HTMLButtonElement && active.dataset['focusKey'] === 'dialogue-skip') {
            return;
          }
          event.preventDefault();
          session.advanceDialogue();
        }
        return;
      }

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
    },
  };
}
