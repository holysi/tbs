import type { ContentProblem, GameContent } from '../contracts/content.ts';
import type { DuelEngine, DungeonEngine } from '../contracts/duel.ts';
import type { StrategyEngine } from '../contracts/strategy.ts';
import { type BattleScheduler } from './battle-session.ts';
import {
  createDungeonSession,
  type DungeonSession,
  type DungeonSessionSnapshot,
} from './dungeon-session.ts';
import { captureFocusKey, restoreFocusByKey } from './element-helpers.ts';
import type {
  AdventurePanelCallbacks,
  AdventurePanelState,
} from './render-adventure-panels.ts';
import { renderDuelScreen } from './render-duel-screen.ts';
import { renderDungeonScreen } from './render-dungeon-screen.ts';
import {
  createItemsOverlay,
  createShopOverlay,
  type ItemsOverlayState,
} from './render-items-shop-overlays.ts';
import {
  createGalleryOverlay,
  createStoryOverlay,
} from './render-story-gallery-overlays.ts';
import { getCurrentStoryView } from './story-queue.ts';
import type { StrategySession, StrategySessionSnapshot } from './strategy-session.ts';

export type AdventureModalKind = 'items' | 'shop' | 'gallery';

export type AdventureFlowControllerOptions = {
  gameArea: HTMLElement;
  content: GameContent;
  contentAddress: string;
  strategyEngine: StrategyEngine;
  dungeonEngine: DungeonEngine;
  duelEngine: DuelEngine;
  session: StrategySession;
  problems: ContentProblem[];
  scheduler: BattleScheduler;
  getProblemsExpanded: () => boolean;
  onToggleProblems: () => void;
  getPreferredEnemyDelay: () => number;
  setPreferredEnemyDelay: (delayMilliseconds: number) => void;
  onRequestRender: () => void;
};

export type AdventureOverlayResult = {
  overlayKind: string;
  element: HTMLElement;
  preferredFocusKey?: string | undefined;
};

export type AdventureFlowController = {
  getPanelState(): AdventurePanelState;
  getPanelCallbacks(): AdventurePanelCallbacks;
  resetPanelState(): void;
  openModal(kind: AdventureModalKind, preselectedOfficerId?: string): void;
  closeModal(): void;
  hasActiveModal(): boolean;
  createModalOverlay(snapshot: StrategySessionSnapshot): AdventureOverlayResult | null;
  createStoryOverlayIfActive(snapshot: StrategySessionSnapshot): AdventureOverlayResult | null;
  renderDungeonPhase(snapshot: StrategySessionSnapshot): void;
  resetDungeonState(): void;
  handleKeyDown(event: KeyboardEvent, snapshot: StrategySessionSnapshot): boolean;
  dispose(): void;
};

function describeError(error: unknown): string {
  if (error instanceof Error && error.message.trim() !== '') {
    return error.message;
  }
  return '發生未知錯誤';
}

export function createAdventureFlowController(
  options: AdventureFlowControllerOptions,
): AdventureFlowController {
  const {
    gameArea,
    content,
    contentAddress,
    strategyEngine,
    dungeonEngine,
    duelEngine,
    session,
    problems,
    scheduler,
    getProblemsExpanded,
    onToggleProblems,
    getPreferredEnemyDelay,
    setPreferredEnemyDelay,
    onRequestRender,
  } = options;

  let disposed = false;
  let panelState: AdventurePanelState = {
    selectedExplorerId: null,
    selectedDungeonId: null,
    selectedDungeonOfficerIds: [],
    confirmingExplore: false,
    confirmingDungeon: false,
  };

  let activeModal: AdventureModalKind | null = null;
  let itemsState: ItemsOverlayState = {
    selectedItemId: null,
    selectedOfficerId: null,
    selectedAbility: 'attack',
    confirmingPermanentEquip: false,
    feedbackMessage: null,
    isErrorFeedback: false,
  };
  let shopFeedback: { message: string; isError: boolean } | null = null;
  let galleryPreviewPictureId: string | null = null;
  let returnFocusKey: string | null = null;

  let activeDungeonSession: DungeonSession | null = null;
  let activeDungeonSequence = 0;
  let dungeonSetupError: string | null = null;

  function disposeDungeonSession(): void {
    if (activeDungeonSession !== null) {
      activeDungeonSession.dispose();
      activeDungeonSession = null;
    }
  }

  function closeModalInternal(): void {
    activeModal = null;
    galleryPreviewPictureId = null;
    itemsState = { ...itemsState, confirmingPermanentEquip: false, feedbackMessage: null };
    shopFeedback = null;
    onRequestRender();
    restoreFocusByKey(gameArea, returnFocusKey);
    returnFocusKey = null;
  }

  function renderActiveDungeonSnapshot(dungeonSnapshot: DungeonSessionSnapshot): void {
    if (disposed) return;
    const strategySnapshot = session.getSnapshot();
    const focusKey = captureFocusKey(gameArea);
    setPreferredEnemyDelay(dungeonSnapshot.enemyDelayMilliseconds);

    if (dungeonSnapshot.state.phase === 'duel' && dungeonSnapshot.state.duel !== null) {
      renderDuelScreen(gameArea, {
        content,
        contentAddress,
        snapshot: dungeonSnapshot,
        problems,
        problemsExpanded: getProblemsExpanded(),
        onToggleProblems() {
          onToggleProblems();
          if (activeDungeonSession !== null) {
            renderActiveDungeonSnapshot(activeDungeonSession.getSnapshot());
          }
        },
        onToggleEnemySpeed() {
          activeDungeonSession?.toggleEnemySpeed();
        },
        onSelectAttack() {
          activeDungeonSession?.selectDuelAttack();
        },
        onSelectSkill(sequence) {
          activeDungeonSession?.selectDuelSkill(sequence);
        },
        onSelectDefend(sequence) {
          activeDungeonSession?.submitDuelDefend(sequence);
        },
        onSelectItem(itemId) {
          activeDungeonSession?.selectDuelItem(itemId);
        },
        onCancelSelection() {
          activeDungeonSession?.cancelDuelSelection();
        },
        onSubmitTarget(targetId, sequence) {
          activeDungeonSession?.submitDuelTarget(targetId, sequence);
        },
      });
      if (dungeonSnapshot.interaction.phase === 'duel-selecting-target') {
        const firstTarget = gameArea.querySelector<HTMLButtonElement>('.unit-card.is-targetable');
        if (firstTarget !== null) {
          firstTarget.focus();
          return;
        }
      }
      restoreFocusByKey(gameArea, focusKey);
      return;
    }

    renderDungeonScreen(gameArea, {
      content,
      contentAddress,
      strategyState: strategySnapshot.state,
      snapshot: dungeonSnapshot,
      problems,
      problemsExpanded: getProblemsExpanded(),
      onToggleProblems() {
        onToggleProblems();
        if (activeDungeonSession !== null) {
          renderActiveDungeonSnapshot(activeDungeonSession.getSnapshot());
        }
      },
      onToggleEnemySpeed() {
        activeDungeonSession?.toggleEnemySpeed();
      },
      onEnterRoom(roomIndex, sequence) {
        activeDungeonSession?.enterRoom(roomIndex, sequence);
      },
      onGoDeeper(sequence) {
        activeDungeonSession?.goDeeper(sequence);
      },
      onLeaveDungeon(sequence) {
        activeDungeonSession?.leaveDungeon(sequence);
      },
      onReturnToMap() {
        const latestStrategy = session.getSnapshot();
        const finalRun = dungeonSnapshot.state;
        disposeDungeonSession();
        if (finalRun.phase === 'finished') {
          session.completeDungeon(finalRun, latestStrategy.dungeonSequence);
        } else {
          session.setError('迷宮發生錯誤，已返回地圖。');
        }
      },
      onRetryStart() {
        startDungeonSession(session.getSnapshot());
      },
    });
    restoreFocusByKey(gameArea, focusKey);
  }

  function startDungeonSession(snapshot: StrategySessionSnapshot): void {
    disposeDungeonSession();
    dungeonSetupError = null;
    activeDungeonSequence = snapshot.dungeonSequence;

    let setup;
    try {
      setup = strategyEngine.createDungeonSetup(snapshot.state, content);
    } catch (error) {
      dungeonSetupError = `無法建立迷宮設定：${describeError(error)}`;
      renderDungeonErrorFallback(snapshot);
      return;
    }

    activeDungeonSession = createDungeonSession({
      dungeonEngine,
      duelEngine,
      content,
      setup,
      scheduler,
      initialEnemyDelayMilliseconds: getPreferredEnemyDelay(),
      onChange(dungeonSnapshot) {
        renderActiveDungeonSnapshot(dungeonSnapshot);
      },
    });
    activeDungeonSession.start();
  }

  function renderDungeonErrorFallback(snapshot: StrategySessionSnapshot): void {
    const dungeonId = snapshot.state.pendingDungeon?.dungeonId ?? '';
    const emptySnapshot: DungeonSessionSnapshot = {
      state: {
        dungeonId,
        phase: 'choosing-room',
        floorIndex: 0,
        roomIndex: null,
        randomState: 1,
        fighters: [],
        healingItems: [],
        usedItems: [],
        loot: [],
        duel: null,
        result: null,
      },
      interaction: { phase: 'error', message: dungeonSetupError ?? '迷宮啟動失敗' },
      turnSequence: 0,
      duelTurnOrder: [],
      duelCommands: {
        canAttack: false,
        canSkill: false,
        skillNeedsTarget: false,
        skillLabel: '個人技能',
        skillDescription: '',
        skillStatusText: '',
        skillEstimateText: null,
        canDefend: false,
        canUseItem: false,
        usableHealingItems: [],
        itemStatusText: '',
      },
      duelTargetOptions: new Map(),
      logEntries: [],
      feedbackItems: [],
      enemyDelayMilliseconds: getPreferredEnemyDelay(),
    };
    renderDungeonScreen(gameArea, {
      content,
      contentAddress,
      strategyState: snapshot.state,
      snapshot: emptySnapshot,
      problems,
      problemsExpanded: getProblemsExpanded(),
      onToggleProblems,
      onToggleEnemySpeed() {},
      onEnterRoom() {},
      onGoDeeper() {},
      onLeaveDungeon() {},
      onRetryStart() {
        startDungeonSession(session.getSnapshot());
      },
      onReturnToMap() {
        const latest = session.getSnapshot();
        const abortedRun = {
          ...emptySnapshot.state,
          phase: 'finished' as const,
          result: 'left' as const,
        };
        session.completeDungeon(abortedRun, latest.dungeonSequence);
      },
    });
  }

  const panelCallbacks: AdventurePanelCallbacks = {
    onSelectExplorer(officerId) {
      panelState = { ...panelState, selectedExplorerId: officerId, confirmingExplore: false };
      onRequestRender();
    },
    onRequestExplore() {
      panelState = { ...panelState, confirmingExplore: true, confirmingDungeon: false };
      onRequestRender();
    },
    onCancelExplore() {
      panelState = { ...panelState, confirmingExplore: false };
      onRequestRender();
    },
    onConfirmExplore(provinceId, officerId) {
      panelState = { ...panelState, confirmingExplore: false };
      session.submitCommand(
        { kind: 'explore', provinceId, officerId },
        session.getSnapshot().commandSequence,
      );
    },
    onSelectDungeon(dungeonId) {
      panelState = { ...panelState, selectedDungeonId: dungeonId, confirmingDungeon: false };
      onRequestRender();
    },
    onToggleDungeonOfficer(officerId) {
      const current = panelState.selectedDungeonOfficerIds;
      const updated = current.includes(officerId)
        ? current.filter((id) => id !== officerId)
        : current.length < 3
          ? [...current, officerId]
          : current;
      panelState = {
        ...panelState,
        selectedDungeonOfficerIds: updated,
        confirmingDungeon: false,
      };
      onRequestRender();
    },
    onRequestEnterDungeon() {
      panelState = { ...panelState, confirmingDungeon: true, confirmingExplore: false };
      onRequestRender();
    },
    onCancelEnterDungeon() {
      panelState = { ...panelState, confirmingDungeon: false };
      onRequestRender();
    },
    onConfirmEnterDungeon(dungeonId, officerIds) {
      panelState = {
        ...panelState,
        confirmingDungeon: false,
        selectedDungeonOfficerIds: [],
      };
      session.submitCommand(
        { kind: 'enter-dungeon', dungeonId, officerIds },
        session.getSnapshot().commandSequence,
      );
    },
    onInteractOfficer(officerId) {
      session.submitCommand(
        { kind: 'interact', officerId },
        session.getSnapshot().commandSequence,
      );
    },
    onUnequipOfficer(officerId, slot) {
      session.submitCommand(
        { kind: 'unequip', officerId, slot },
        session.getSnapshot().commandSequence,
      );
    },
    onTogglePermitEnabled(officerId, isEnabled) {
      session.submitCommand(
        { kind: 'set-permit-enabled', officerId, isEnabled },
        session.getSnapshot().commandSequence,
      );
    },
    onOpenItemsForOfficer(officerId) {
      controller.openModal('items', officerId);
    },
  };

  const controller: AdventureFlowController = {
    getPanelState(): AdventurePanelState {
      return panelState;
    },

    getPanelCallbacks(): AdventurePanelCallbacks {
      return panelCallbacks;
    },

    resetPanelState(): void {
      panelState = {
        ...panelState,
        confirmingExplore: false,
        confirmingDungeon: false,
      };
    },

    openModal(kind: AdventureModalKind, preselectedOfficerId?: string): void {
      if (content.adventure === null) return;
      returnFocusKey = captureFocusKey(gameArea);
      activeModal = kind;
      galleryPreviewPictureId = null;
      shopFeedback = null;
      itemsState = {
        ...itemsState,
        selectedOfficerId: preselectedOfficerId ?? itemsState.selectedOfficerId,
        confirmingPermanentEquip: false,
        feedbackMessage: null,
        isErrorFeedback: false,
      };
      onRequestRender();
    },

    closeModal(): void {
      if (activeModal === null) return;
      closeModalInternal();
    },

    hasActiveModal(): boolean {
      return activeModal !== null;
    },

    createModalOverlay(snapshot: StrategySessionSnapshot): AdventureOverlayResult | null {
      if (activeModal === null || content.adventure === null) return null;

      if (activeModal === 'items') {
        const element = createItemsOverlay({
          content,
          contentAddress,
          state: snapshot.state,
          strategyEngine,
          viewState: itemsState,
          onSelectItem(itemId) {
            itemsState = {
              ...itemsState,
              selectedItemId: itemId,
              confirmingPermanentEquip: false,
              feedbackMessage: null,
            };
            onRequestRender();
          },
          onSelectOfficer(officerId) {
            itemsState = {
              ...itemsState,
              selectedOfficerId: officerId,
              confirmingPermanentEquip: false,
              feedbackMessage: null,
            };
            onRequestRender();
          },
          onSelectAbility(ability) {
            itemsState = { ...itemsState, selectedAbility: ability, feedbackMessage: null };
            onRequestRender();
          },
          onUseItem(itemId, officerId, ability) {
            const applied = session.submitCommand(
              { kind: 'use-item', itemId, officerId, ability },
              session.getSnapshot().commandSequence,
            );
            const latest = session.getSnapshot();
            itemsState = {
              ...itemsState,
              confirmingPermanentEquip: false,
              feedbackMessage: applied ? '已使用道具。' : latest.errorMessage,
              isErrorFeedback: !applied,
            };
            if (getCurrentStoryView(latest.storyQueue) !== null) {
              activeModal = null;
            }
            onRequestRender();
          },
          onRequestEquip(itemId, officerId, isPermanent) {
            if (isPermanent) {
              itemsState = { ...itemsState, confirmingPermanentEquip: true, feedbackMessage: null };
              onRequestRender();
              return;
            }
            const applied = session.submitCommand(
              { kind: 'equip', itemId, officerId },
              session.getSnapshot().commandSequence,
            );
            itemsState = {
              ...itemsState,
              confirmingPermanentEquip: false,
              feedbackMessage: applied ? '已裝備完成。' : session.getSnapshot().errorMessage,
              isErrorFeedback: !applied,
            };
            onRequestRender();
          },
          onConfirmPermanentEquip(itemId, officerId) {
            const applied = session.submitCommand(
              { kind: 'equip', itemId, officerId },
              session.getSnapshot().commandSequence,
            );
            itemsState = {
              ...itemsState,
              confirmingPermanentEquip: false,
              feedbackMessage: applied
                ? '已裝上不可卸除的裝備。'
                : session.getSnapshot().errorMessage,
              isErrorFeedback: !applied,
            };
            onRequestRender();
          },
          onCancelPermanentEquip() {
            itemsState = { ...itemsState, confirmingPermanentEquip: false };
            onRequestRender();
          },
          onUnequip(officerId, slot) {
            const applied = session.submitCommand(
              { kind: 'unequip', officerId, slot },
              session.getSnapshot().commandSequence,
            );
            itemsState = {
              ...itemsState,
              feedbackMessage: applied ? '已卸除裝備並放回背包。' : session.getSnapshot().errorMessage,
              isErrorFeedback: !applied,
            };
            onRequestRender();
          },
          onTogglePermitEnabled(officerId, isEnabled) {
            const applied = session.submitCommand(
              { kind: 'set-permit-enabled', officerId, isEnabled },
              session.getSnapshot().commandSequence,
            );
            itemsState = {
              ...itemsState,
              feedbackMessage: applied
                ? isEnabled
                  ? '已啟用作戰許可證。'
                  : '已停用作戰許可證。'
                : session.getSnapshot().errorMessage,
              isErrorFeedback: !applied,
            };
            onRequestRender();
          },
          onClose: closeModalInternal,
        });
        return {
          overlayKind: 'adventure-items',
          element,
          preferredFocusKey: itemsState.confirmingPermanentEquip
            ? 'cancel-permanent-equip'
            : 'items-dialog-close',
        };
      }

      if (activeModal === 'shop') {
        const element = createShopOverlay({
          content,
          contentAddress,
          state: snapshot.state,
          strategyEngine,
          feedbackMessage: shopFeedback?.message ?? null,
          isErrorFeedback: shopFeedback?.isError ?? false,
          onBuyItem(itemId, currency) {
            const applied = session.submitCommand(
              { kind: 'buy-item', itemId, currency },
              session.getSnapshot().commandSequence,
            );
            shopFeedback = applied
              ? { message: '購買成功，已放入背包。', isError: false }
              : { message: session.getSnapshot().errorMessage ?? '購買失敗', isError: true };
            onRequestRender();
          },
          onClose: closeModalInternal,
        });
        return {
          overlayKind: 'adventure-shop',
          element,
          preferredFocusKey: 'shop-dialog-close',
        };
      }

      const element = createGalleryOverlay({
        content,
        contentAddress,
        state: snapshot.state,
        previewPictureId: galleryPreviewPictureId,
        onOpenPreview(pictureId) {
          galleryPreviewPictureId = pictureId;
          onRequestRender();
        },
        onClosePreview() {
          galleryPreviewPictureId = null;
          onRequestRender();
        },
        onClose: closeModalInternal,
      });
      return {
        overlayKind: galleryPreviewPictureId !== null ? 'adventure-gallery-preview' : 'adventure-gallery',
        element,
        preferredFocusKey:
          galleryPreviewPictureId !== null ? 'gallery-preview-back' : 'gallery-dialog-close',
      };
    },

    createStoryOverlayIfActive(snapshot: StrategySessionSnapshot): AdventureOverlayResult | null {
      const storyView = getCurrentStoryView(snapshot.storyQueue);
      if (storyView === null) return null;
      const element = createStoryOverlay({
        content,
        contentAddress,
        view: storyView,
        onAdvance() {
          session.advanceStory();
        },
        onSkipDialogue() {
          session.skipDialogue();
        },
        onSelectChoice(eventId, choiceId) {
          session.selectStoryChoice(eventId, choiceId, session.getSnapshot().commandSequence);
        },
      });
      const preferredFocusKey =
        storyView.kind === 'dialogue'
          ? 'dialogue-advance'
          : storyView.kind === 'picture'
            ? 'story-picture-continue'
            : storyView.kind === 'reward'
              ? 'story-reward-continue'
              : storyView.choices[0] !== undefined
                ? `story-choice-${storyView.choices[0].id}`
                : undefined;
      return {
        overlayKind: `story-${storyView.kind}`,
        element,
        preferredFocusKey,
      };
    },

    renderDungeonPhase(snapshot: StrategySessionSnapshot): void {
      activeModal = null;
      galleryPreviewPictureId = null;
      if (activeDungeonSession !== null && activeDungeonSequence === snapshot.dungeonSequence) {
        renderActiveDungeonSnapshot(activeDungeonSession.getSnapshot());
        return;
      }
      startDungeonSession(snapshot);
    },

    resetDungeonState(): void {
      disposeDungeonSession();
      dungeonSetupError = null;
    },

    handleKeyDown(event: KeyboardEvent, snapshot: StrategySessionSnapshot): boolean {
      if (activeModal !== null) {
        if (event.key === 'Escape') {
          event.preventDefault();
          if (activeModal === 'gallery' && galleryPreviewPictureId !== null) {
            galleryPreviewPictureId = null;
            onRequestRender();
          } else if (activeModal === 'items' && itemsState.confirmingPermanentEquip) {
            itemsState = { ...itemsState, confirmingPermanentEquip: false };
            onRequestRender();
          } else {
            closeModalInternal();
          }
        }
        return true;
      }

      const storyView = getCurrentStoryView(snapshot.storyQueue);
      if (storyView !== null && snapshot.enemySummaryLines.length === 0) {
        if (storyView.kind === 'choice') {
          return true;
        }
        if (storyView.kind === 'dialogue') {
          if (event.key === 'Escape') {
            event.preventDefault();
            session.skipDialogue();
            return true;
          }
          if (event.key === 'Enter' || event.key === ' ') {
            const active = document.activeElement;
            if (active instanceof HTMLButtonElement && active.dataset['focusKey'] === 'dialogue-skip') {
              return true;
            }
            event.preventDefault();
            session.advanceStory();
            return true;
          }
          return true;
        }
        if (event.key === 'Enter' || event.key === ' ' || event.key === 'Escape') {
          event.preventDefault();
          session.advanceStory();
        }
        return true;
      }

      if (snapshot.state.phase === 'dungeon') {
        if (event.key === 'Escape' && activeDungeonSession !== null) {
          const phase = activeDungeonSession.getSnapshot().interaction.phase;
          if (phase === 'duel-selecting-target' || phase === 'duel-choosing-item') {
            event.preventDefault();
            activeDungeonSession.cancelDuelSelection();
          }
        }
        return true;
      }

      if (event.key === 'Escape' && (panelState.confirmingExplore || panelState.confirmingDungeon)) {
        panelState = { ...panelState, confirmingExplore: false, confirmingDungeon: false };
        onRequestRender();
        return true;
      }

      return false;
    },

    dispose(): void {
      disposed = true;
      disposeDungeonSession();
    },
  };

  return controller;
}
