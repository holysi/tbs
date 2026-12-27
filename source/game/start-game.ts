import type { BattleEngine } from '../contracts/battle.ts';
import type { ContentLoadResult, ContentProblem, GameContent } from '../contracts/content.ts';
import {
  createBattleSession,
  normalEnemyDelayMilliseconds,
  type BattleScheduler,
  type BattleSession,
  type BattleSessionSnapshot,
} from './battle-session.ts';
import { captureFocusKey, restoreFocusByKey } from './element-helpers.ts';
import {
  buildBattleSetup,
  clickFormationSlot,
  cloneFormationState,
  type FormationState,
} from './formation-state.ts';
import { createFallbackFormation, resolvePracticeRoster } from './practice-roster.ts';
import { renderBattleScreen } from './render-battle-screen.ts';
import { renderFormationScreen } from './render-formation-screen.ts';
import { renderLoadErrorScreen, renderLoadingScreen } from './render-problems-panel.ts';

export type GameServices = {
  battleEngine: BattleEngine;
  loadContent: () => Promise<ContentLoadResult>;
  createSeed: () => number;
  contentAddress: string;
};

const activeCleanups = new WeakMap<HTMLElement, () => void>();

function createBrowserScheduler(): BattleScheduler {
  return {
    schedule(callback: () => void, delayMilliseconds: number): number {
      return window.setTimeout(callback, delayMilliseconds);
    },
    cancel(handle: number): void {
      window.clearTimeout(handle);
    },
  };
}

function buildPracticeRosterAddress(contentAddress: string): string {
  const normalized = contentAddress.trim().replace(/\/+$/, '');
  return normalized === '' ? '/practice-battle.json' : `${normalized}/practice-battle.json`;
}

async function fetchPracticeRoster(
  contentAddress: string,
  content: GameContent,
): Promise<ReturnType<typeof resolvePracticeRoster>> {
  const address = buildPracticeRosterAddress(contentAddress);
  try {
    const response = await fetch(address);
    if (!response.ok) {
      return createFallbackFormation(
        content,
        `讀取 practice-battle.json 失敗（HTTP ${response.status}），已改依內容順序配置雙方武將`,
      );
    }
    const rawText = await response.text();
    return resolvePracticeRoster(rawText, content);
  } catch {
    return createFallbackFormation(
      content,
      '無法連線讀取 practice-battle.json，已改依內容順序配置雙方武將',
    );
  }
}

export async function startGame(
  gameArea: HTMLElement,
  services: GameServices,
): Promise<void> {
  const previousCleanup = activeCleanups.get(gameArea);
  if (previousCleanup !== undefined) {
    previousCleanup();
  }

  let disposed = false;
  let loadedContent: GameContent | null = null;
  let problems: ContentProblem[] = [];
  let problemsExpanded = false;
  let defaultFormation: FormationState | null = null;
  let currentFormation: FormationState | null = null;
  let formationErrorMessage: string | null = null;
  let activeSession: BattleSession | null = null;
  let preferredEnemyDelayMilliseconds = normalEnemyDelayMilliseconds;
  let currentView: 'loading' | 'error' | 'formation' | 'battle' = 'loading';

  function disposeBattleSession(): void {
    if (activeSession !== null) {
      activeSession.dispose();
      activeSession = null;
    }
  }

  function renderFormationView(): void {
    if (disposed || loadedContent === null || currentFormation === null) return;
    const focusKey = captureFocusKey(gameArea);
    currentView = 'formation';
    renderFormationScreen(gameArea, {
      content: loadedContent,
      contentAddress: services.contentAddress,
      formation: currentFormation,
      problems,
      problemsExpanded,
      errorMessage: formationErrorMessage,
      onToggleProblems() {
        problemsExpanded = !problemsExpanded;
        renderFormationView();
      },
      onClickAttackerSlot(position) {
        if (currentFormation === null) return;
        formationErrorMessage = null;
        currentFormation = clickFormationSlot(currentFormation, position);
        renderFormationView();
      },
      onResetFormation() {
        if (defaultFormation === null) return;
        formationErrorMessage = null;
        currentFormation = cloneFormationState(defaultFormation);
        renderFormationView();
      },
      onStartBattle() {
        beginBattle();
      },
    });
    restoreFocusByKey(gameArea, focusKey);
  }

  function renderBattleView(
    snapshot: BattleSessionSnapshot,
    previousPhase: BattleSessionSnapshot['interaction']['phase'] | null,
  ): void {
    if (disposed || loadedContent === null) return;
    const focusKey = captureFocusKey(gameArea);
    currentView = 'battle';
    preferredEnemyDelayMilliseconds = snapshot.enemyDelayMilliseconds;

    renderBattleScreen(gameArea, {
      content: loadedContent,
      contentAddress: services.contentAddress,
      snapshot,
      problems,
      problemsExpanded,
      onToggleProblems() {
        problemsExpanded = !problemsExpanded;
        if (activeSession !== null) {
          renderBattleView(activeSession.getSnapshot(), snapshot.interaction.phase);
        }
      },
      onToggleEnemySpeed() {
        activeSession?.toggleEnemySpeed();
      },
      onSelectCommandKind(commandKind) {
        activeSession?.selectCommandKind(commandKind);
      },
      onCancelSelection() {
        activeSession?.cancelSelection();
      },
      onSubmitTarget(targetUnitId, turnSequence) {
        activeSession?.submitTarget(targetUnitId, turnSequence);
      },
      onSubmitWait(turnSequence) {
        activeSession?.submitWait(turnSequence);
      },
      onRequestRetreat() {
        activeSession?.requestRetreat();
      },
      onCancelRetreat() {
        activeSession?.cancelRetreat();
      },
      onConfirmRetreat(turnSequence) {
        activeSession?.confirmRetreat(turnSequence);
      },
      onRematch() {
        beginBattle();
      },
      onReturnToFormation() {
        disposeBattleSession();
        problemsExpanded = false;
        renderFormationView();
      },
    });

    if (
      snapshot.interaction.phase === 'selecting-target' &&
      previousPhase !== 'selecting-target'
    ) {
      const firstTarget = gameArea.querySelector<HTMLButtonElement>('.unit-card.is-targetable');
      if (firstTarget !== null) {
        firstTarget.focus();
        return;
      }
    }
    if (
      snapshot.interaction.phase === 'confirming-retreat' &&
      previousPhase !== 'confirming-retreat'
    ) {
      restoreFocusByKey(gameArea, 'cancel-retreat');
      return;
    }
    restoreFocusByKey(gameArea, focusKey);
  }

  function beginBattle(): void {
    if (disposed || loadedContent === null || currentFormation === null) return;
    disposeBattleSession();
    formationErrorMessage = null;
    problemsExpanded = false;

    let setup;
    try {
      setup = buildBattleSetup(currentFormation, loadedContent, services.createSeed());
    } catch (error) {
      formationErrorMessage =
        error instanceof Error && error.message.trim() !== ''
          ? error.message
          : '無法建立合戰設定，請確認布陣。';
      renderFormationView();
      return;
    }

    let lastPhase: BattleSessionSnapshot['interaction']['phase'] | null = null;
    activeSession = createBattleSession({
      battleEngine: services.battleEngine,
      content: loadedContent,
      setup,
      scheduler: createBrowserScheduler(),
      initialEnemyDelayMilliseconds: preferredEnemyDelayMilliseconds,
      onChange(snapshot) {
        const previousPhase = lastPhase;
        lastPhase = snapshot.interaction.phase;
        renderBattleView(snapshot, previousPhase);
      },
    });
    activeSession.start();
  }

  function handleKeyDown(event: KeyboardEvent): void {
    if (disposed || event.key !== 'Escape') return;
    if (currentView === 'formation' && currentFormation !== null && currentFormation.selectedUnitId !== null) {
      currentFormation = { ...currentFormation, selectedUnitId: null };
      renderFormationView();
      return;
    }
    if (currentView === 'battle' && activeSession !== null) {
      const phase = activeSession.getSnapshot().interaction.phase;
      if (phase === 'selecting-target') {
        activeSession.cancelSelection();
      } else if (phase === 'confirming-retreat') {
        activeSession.cancelRetreat();
      }
    }
  }

  window.addEventListener('keydown', handleKeyDown);

  const cleanup = (): void => {
    disposed = true;
    disposeBattleSession();
    window.removeEventListener('keydown', handleKeyDown);
  };
  activeCleanups.set(gameArea, cleanup);

  async function loadAndInitialize(): Promise<void> {
    if (disposed) return;
    disposeBattleSession();
    currentView = 'loading';
    renderLoadingScreen(gameArea);

    let loadResult: ContentLoadResult;
    try {
      loadResult = await services.loadContent();
    } catch (error) {
      if (disposed) return;
      currentView = 'error';
      const message =
        error instanceof Error && error.message.trim() !== ''
          ? error.message
          : '載入遊戲內容時發生未知錯誤';
      renderLoadErrorScreen(
        gameArea,
        [{ file: 'content', entry: '全部', field: 'load', message }],
        () => {
          void loadAndInitialize();
        },
      );
      return;
    }

    if (disposed) return;
    if (loadResult.content === null) {
      currentView = 'error';
      renderLoadErrorScreen(gameArea, loadResult.problems, () => {
        void loadAndInitialize();
      });
      return;
    }

    loadedContent = loadResult.content;
    const rosterResult = await fetchPracticeRoster(services.contentAddress, loadedContent);
    if (disposed) return;

    problems = [...loadResult.problems, ...rosterResult.problems];
    problemsExpanded = false;
    defaultFormation = cloneFormationState(rosterResult.formation);
    currentFormation = cloneFormationState(rosterResult.formation);
    formationErrorMessage = null;
    renderFormationView();
  }

  await loadAndInitialize();
}
