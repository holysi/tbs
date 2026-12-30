import type { BattleEngine, BattleSetup, BattleSide, BattleState } from '../contracts/battle.ts';
import type { GameContent } from '../contracts/content.ts';
import { formatWording } from '../content/wording.ts';
import type { SoundCue } from '../contracts/sound.ts';
import type { BattleScheduler } from './action-playback.ts';
import {
  createBattleSession,
  type BattleInteractionState,
  type BattleSession,
  type BattleSessionSnapshot,
} from './battle-session.ts';
import { describeError } from './describe-error.ts';
import { captureFocusKey, restoreFocusByKey } from './element-helpers.ts';
import { clickFormationSlot, cloneFormationState, type FormationState } from './formation-state.ts';
import { renderBattleScreen } from './render-battle-screen.ts';
import { renderFormationScreen } from './render-formation-screen.ts';
import type { ViewPreferences } from './view-preferences.ts';

export type StagedBattle = {
  formation: FormationState;
  playerSide: BattleSide;
  formationTitle: string;
  battleTitle: string;
  createSetup: (formation: FormationState) => BattleSetup;
};

export type BattleStageOptions = {
  gameArea: HTMLElement;
  content: GameContent;
  contentAddress: string;
  battleEngine: BattleEngine;
  scheduler: BattleScheduler;
  preferences: ViewPreferences;
  onSounds: ((cues: SoundCue[]) => void) | undefined;
} & (
  | { mode: 'practice'; onReturnToTitle: () => void }
  | { mode: 'campaign'; onReturnToMap: (finalState: BattleState) => void }
);

export type BattleStage = {
  open(battle: StagedBattle): void;
  render(): void;
  handleEscapeKey(): void;
  close(): void;
};

export function createBattleStage(options: BattleStageOptions): BattleStage {
  const { gameArea, content, contentAddress, battleEngine, scheduler, preferences, onSounds } = options;

  let stagedBattle: StagedBattle | null = null;
  let formation: FormationState | null = null;
  let formationErrorMessage: string | null = null;
  let session: BattleSession | null = null;

  function disposeSession(): void {
    session?.dispose();
    session = null;
  }

  function changeFormation(changedFormation: FormationState): void {
    formation = changedFormation;
    formationErrorMessage = null;
    renderFormation();
  }

  function renderFormation(): void {
    if (stagedBattle === null || formation === null) return;
    const battle = stagedBattle;
    const currentFormation = formation;
    const focusKey = captureFocusKey(gameArea);
    renderFormationScreen(gameArea, {
      content,
      contentAddress,
      formation: currentFormation,
      playerSide: battle.playerSide,
      screenTitle: battle.formationTitle,
      problems: preferences.problems,
      problemsExpanded: preferences.areProblemsExpanded,
      errorMessage: formationErrorMessage,
      onToggleProblems() {
        preferences.areProblemsExpanded = !preferences.areProblemsExpanded;
        renderFormation();
      },
      onClickPlayerSlot: (position) =>
        changeFormation(clickFormationSlot(currentFormation, position, battle.playerSide)),
      onResetFormation: () => changeFormation(cloneFormationState(battle.formation)),
      onStartBattle: startBattle,
      ...(options.mode === 'practice' ? { onReturnToTitle: options.onReturnToTitle } : {}),
    });
    restoreFocusByKey(gameArea, focusKey);
  }

  function renderBattle(
    snapshot: BattleSessionSnapshot,
    previousPhase: BattleInteractionState['phase'] | null,
  ): void {
    if (stagedBattle === null) return;
    const focusKey = captureFocusKey(gameArea);
    const { phase } = snapshot.interaction;
    preferences.enemyDelayMilliseconds = snapshot.enemyDelayMilliseconds;

    renderBattleScreen(gameArea, {
      content,
      contentAddress,
      snapshot,
      mode: options.mode,
      screenTitle: stagedBattle.battleTitle,
      problems: preferences.problems,
      problemsExpanded: preferences.areProblemsExpanded,
      onToggleProblems() {
        preferences.areProblemsExpanded = !preferences.areProblemsExpanded;
        if (session !== null) renderBattle(session.getSnapshot(), phase);
      },
      onToggleEnemySpeed: () => session?.toggleEnemySpeed(),
      onSelectCommandKind: (commandKind) => session?.selectCommandKind(commandKind),
      onCancelSelection: () => session?.cancelSelection(),
      onSubmitTarget: (targetUnitId, turnSequence) => session?.submitTarget(targetUnitId, turnSequence),
      onSubmitWait: (turnSequence) => session?.submitWait(turnSequence),
      onRequestRetreat: () => session?.requestRetreat(),
      onCancelRetreat: () => session?.cancelRetreat(),
      onConfirmRetreat: (turnSequence) => session?.confirmRetreat(turnSequence),
      onSkipTacticShow: () => session?.skipTacticShow(),
      onReturnToFormation() {
        disposeSession();
        preferences.areProblemsExpanded = false;
        renderFormation();
      },
      ...(options.mode === 'practice'
        ? { onRematch: startBattle }
        : {
            onReturnToMap() {
              disposeSession();
              options.onReturnToMap(snapshot.state);
            },
          }),
    });

    if (phase === 'selecting-target' && previousPhase !== 'selecting-target') {
      const firstTarget = gameArea.querySelector<HTMLButtonElement>('.unit-card.is-targetable');
      if (firstTarget !== null) {
        firstTarget.focus();
        return;
      }
    }
    const isNewRetreatPrompt = phase === 'confirming-retreat' && previousPhase !== 'confirming-retreat';
    restoreFocusByKey(gameArea, isNewRetreatPrompt ? 'cancel-retreat' : focusKey);
  }

  function startBattle(): void {
    if (stagedBattle === null || formation === null) return;
    disposeSession();
    formationErrorMessage = null;
    preferences.areProblemsExpanded = false;

    let setup: BattleSetup;
    try {
      setup = stagedBattle.createSetup(formation);
    } catch (error) {
      formationErrorMessage = describeError(
        error,
        formatWording(content, 'formation-setup-error', {}),
      );
      renderFormation();
      return;
    }

    let lastPhase: BattleInteractionState['phase'] | null = null;
    session = createBattleSession({
      battleEngine,
      content,
      setup,
      playerSide: stagedBattle.playerSide,
      scheduler,
      initialEnemyDelayMilliseconds: preferences.enemyDelayMilliseconds,
      onChange(snapshot) {
        const previousPhase = lastPhase;
        lastPhase = snapshot.interaction.phase;
        renderBattle(snapshot, previousPhase);
      },
      onSounds,
    });
    session.start();
  }

  return {
    open(battle: StagedBattle): void {
      disposeSession();
      stagedBattle = battle;
      changeFormation(cloneFormationState(battle.formation));
    },

    render(): void {
      if (session !== null) renderBattle(session.getSnapshot(), null);
      else renderFormation();
    },

    handleEscapeKey(): void {
      if (session !== null) {
        const { phase } = session.getSnapshot().interaction;
        if (phase === 'selecting-target') session.cancelSelection();
        else if (phase === 'confirming-retreat') session.cancelRetreat();
        return;
      }
      if (formation !== null && formation.selectedUnitId !== null) {
        formation = { ...formation, selectedUnitId: null };
        renderFormation();
      }
    },

    close(): void {
      disposeSession();
      stagedBattle = null;
      formation = null;
      formationErrorMessage = null;
    },
  };
}
