import type { SoundCue } from '../contracts/sound.ts';
import type { BattleEngine } from '../contracts/battle.ts';
import type { ContentProblem, GameContent } from '../contracts/content.ts';
import { normalEnemyDelayMilliseconds, type BattleScheduler } from './action-playback.ts';
import { createBattleSession, type BattleSession, type BattleSessionSnapshot } from './battle-session.ts';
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

export type PracticeFlowOptions = {
  gameArea: HTMLElement;
  content: GameContent;
  contentAddress: string;
  battleEngine: BattleEngine;
  createSeed: () => number;
  baseProblems: ContentProblem[];
  scheduler: BattleScheduler;
  onSounds?: ((cues: SoundCue[]) => void) | undefined;
  onReturnToTitle: () => void;
};

export type PracticeFlow = {
  start(): Promise<void>;
  handleKeyDown(event: KeyboardEvent): void;
  dispose(): void;
};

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

export function createPracticeFlow(options: PracticeFlowOptions): PracticeFlow {
  const {
    gameArea,
    content,
    contentAddress,
    battleEngine,
    createSeed,
    baseProblems,
    scheduler,
    onSounds,
    onReturnToTitle,
  } = options;

  let disposed = false;
  let problems: ContentProblem[] = [...baseProblems];
  let problemsExpanded = false;
  let defaultFormation: FormationState | null = null;
  let currentFormation: FormationState | null = null;
  let formationErrorMessage: string | null = null;
  let activeSession: BattleSession | null = null;
  let preferredEnemyDelayMilliseconds = normalEnemyDelayMilliseconds;
  let currentSubView: 'formation' | 'battle' = 'formation';

  function disposeBattleSession(): void {
    if (activeSession !== null) {
      activeSession.dispose();
      activeSession = null;
    }
  }

  function renderFormationView(): void {
    if (disposed || currentFormation === null) return;
    const focusKey = captureFocusKey(gameArea);
    currentSubView = 'formation';
    renderFormationScreen(gameArea, {
      content,
      contentAddress,
      formation: currentFormation,
      playerSide: 'attacker',
      screenTitle: `${content.name}｜練習合戰布陣`,
      problems,
      problemsExpanded,
      errorMessage: formationErrorMessage,
      onToggleProblems() {
        problemsExpanded = !problemsExpanded;
        renderFormationView();
      },
      onClickPlayerSlot(position) {
        if (currentFormation === null) return;
        formationErrorMessage = null;
        currentFormation = clickFormationSlot(currentFormation, position, 'attacker');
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
      onReturnToTitle() {
        disposeBattleSession();
        onReturnToTitle();
      },
    });
    restoreFocusByKey(gameArea, focusKey);
  }

  function renderBattleView(
    snapshot: BattleSessionSnapshot,
    previousPhase: BattleSessionSnapshot['interaction']['phase'] | null,
  ): void {
    if (disposed) return;
    const focusKey = captureFocusKey(gameArea);
    currentSubView = 'battle';
    preferredEnemyDelayMilliseconds = snapshot.enemyDelayMilliseconds;

    renderBattleScreen(gameArea, {
      content,
      contentAddress,
      snapshot,
      mode: 'practice',
      screenTitle: `${content.name}｜練習合戰`,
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
      onSkipTacticShow() {
        activeSession?.skipTacticShow();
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
    if (disposed || currentFormation === null) return;
    disposeBattleSession();
    formationErrorMessage = null;
    problemsExpanded = false;

    let setup;
    try {
      setup = buildBattleSetup(currentFormation, content, createSeed());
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
      battleEngine,
      content,
      setup,
      playerSide: 'attacker',
      scheduler,
      initialEnemyDelayMilliseconds: preferredEnemyDelayMilliseconds,
      onChange(snapshot) {
        const previousPhase = lastPhase;
        lastPhase = snapshot.interaction.phase;
        renderBattleView(snapshot, previousPhase);
      },
      onSounds,
    });
    activeSession.start();
  }

  return {
    async start(): Promise<void> {
      const rosterResult = await fetchPracticeRoster(contentAddress, content);
      if (disposed) return;
      problems = [...baseProblems, ...rosterResult.problems];
      problemsExpanded = false;
      defaultFormation = cloneFormationState(rosterResult.formation);
      currentFormation = cloneFormationState(rosterResult.formation);
      formationErrorMessage = null;
      renderFormationView();
    },

    handleKeyDown(event: KeyboardEvent): void {
      if (disposed || event.key !== 'Escape') return;
      if (
        currentSubView === 'formation' &&
        currentFormation !== null &&
        currentFormation.selectedUnitId !== null
      ) {
        currentFormation = { ...currentFormation, selectedUnitId: null };
        renderFormationView();
        return;
      }
      if (currentSubView === 'battle' && activeSession !== null) {
        const phase = activeSession.getSnapshot().interaction.phase;
        if (phase === 'selecting-target') {
          activeSession.cancelSelection();
        } else if (phase === 'confirming-retreat') {
          activeSession.cancelRetreat();
        }
      }
    },

    dispose(): void {
      disposed = true;
      disposeBattleSession();
    },
  };
}
