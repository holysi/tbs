import type {
  BattleCommand,
  BattleEngine,
  BattleEvent,
  BattleSetup,
  BattleSide,
  BattleState,
} from '../contracts/battle.ts';
import type { GameContent } from '../contracts/content.ts';
import type { SoundCue } from '../contracts/sound.ts';
import {
  findImpactMilliseconds,
  findLastImpact,
  findResultDelayMilliseconds,
  scheduleHits,
} from './action-timing.ts';
import { createEffectItems, createSoundCues, describeBattleHits, type EffectItem } from './battle-effects.ts';
import {
  extractBattleFeedback,
  feedbackDurationMilliseconds,
  type UnitFeedbackItem,
} from './battle-feedback.ts';
import { formatBattleEvent } from './battle-formatters.ts';
import {
  buildTargetOptions,
  summarizeAvailableCommands,
  type AvailableCommandsSummary,
  type TargetCommandKind,
  type TargetOption,
} from './battle-targeting.ts';
import {
  describeTacticShow,
  fastTacticShowMilliseconds,
  normalTacticShowMilliseconds,
  type TacticShow,
} from './tactic-show.ts';
import { describeUnitMotions, type UnitMotionItem } from './unit-motions.ts';

export const normalEnemyDelayMilliseconds = 700;
export const fastEnemyDelayMilliseconds = 200;

export type BattleScheduler = {
  schedule(callback: () => void, delayMilliseconds: number): number;
  cancel(handle: number): void;
};

export type BattleLogEntry = {
  id: number;
  text: string;
};

export type BattleInteractionState =
  | { phase: 'player-idle' }
  | { phase: 'selecting-target'; commandKind: TargetCommandKind }
  | { phase: 'confirming-retreat' }
  | { phase: 'busy' }
  | { phase: 'enemy-waiting' }
  | { phase: 'ended' }
  | { phase: 'error'; message: string };

export type BattleSessionSnapshot = {
  battleId: number;
  playerSide: BattleSide;
  state: BattleState;
  interaction: BattleInteractionState;
  turnSequence: number;
  turnOrder: string[];
  availableCommands: AvailableCommandsSummary;
  targetOptions: Map<string, TargetOption>;
  logEntries: BattleLogEntry[];
  feedbackItems: UnitFeedbackItem[];
  effectItems: EffectItem[];
  motionItems: UnitMotionItem[];
  tacticShow: TacticShow | null;
  enemyDelayMilliseconds: number;
};

export type BattleSessionOptions = {
  battleEngine: BattleEngine;
  content: GameContent;
  setup: BattleSetup;
  playerSide?: BattleSide;
  scheduler: BattleScheduler;
  initialEnemyDelayMilliseconds?: number;
  onChange: (snapshot: BattleSessionSnapshot) => void;
  onSounds?: ((cues: SoundCue[]) => void) | undefined;
};

export type BattleSession = {
  start(): void;
  getSnapshot(): BattleSessionSnapshot;
  selectCommandKind(commandKind: TargetCommandKind): boolean;
  cancelSelection(): boolean;
  submitTarget(targetUnitId: string, expectedTurnSequence: number): boolean;
  submitWait(expectedTurnSequence: number): boolean;
  requestRetreat(): boolean;
  cancelRetreat(): boolean;
  confirmRetreat(expectedTurnSequence: number): boolean;
  toggleEnemySpeed(): void;
  skipTacticShow(): void;
  dispose(): void;
};

let nextBattleSessionId = 1;

function describeError(error: unknown): string {
  if (error instanceof Error && error.message.trim() !== '') {
    return error.message;
  }
  return '發生未預期的規則錯誤';
}

export function createBattleSession(options: BattleSessionOptions): BattleSession {
  const { battleEngine, content, setup, scheduler, onChange, onSounds } = options;
  const playerSide: BattleSide = options.playerSide ?? 'attacker';

  let battleId = 0;
  let state: BattleState = {
    units: [],
    activeUnitId: null,
    randomState: setup.seed,
    outcome: null,
  };
  let interaction: BattleInteractionState = { phase: 'busy' };
  let turnSequence = 0;
  let nextLogId = 1;
  let nextFeedbackId = 1;
  let nextEffectId = 1;
  let logEntries: BattleLogEntry[] = [];
  let activeFeedback: UnitFeedbackItem[] = [];
  let activeEffects: EffectItem[] = [];
  let nextMotionId = 1;
  let activeMotions: UnitMotionItem[] = [];
  let nextTacticShowId = 1;
  let tacticShow: TacticShow | null = null;
  let finishTacticShow: (() => void) | null = null;
  let enemyDelayMilliseconds =
    options.initialEnemyDelayMilliseconds === fastEnemyDelayMilliseconds
      ? fastEnemyDelayMilliseconds
      : normalEnemyDelayMilliseconds;
  let pendingTimerHandle: number | null = null;
  const feedbackTimerHandles = new Set<number>();
  let disposed = false;

  let cachedTurnOrder: string[] = [];
  let cachedCommands: BattleCommand[] = [];
  let cachedSummary: AvailableCommandsSummary = {
    canAttack: false,
    canTrait: false,
    canWait: false,
    canRetreat: false,
    traitLabel: '特性',
    traitDescription: '',
    traitStatusText: '',
  };
  let cachedTargets = new Map<string, TargetOption>();

  function cancelPendingTimer(): void {
    if (pendingTimerHandle !== null) {
      scheduler.cancel(pendingTimerHandle);
      pendingTimerHandle = null;
    }
  }

  function cancelFeedbackTimers(): void {
    for (const handle of feedbackTimerHandles) {
      scheduler.cancel(handle);
    }
    feedbackTimerHandles.clear();
  }

  function clearFeedback(): void {
    cancelFeedbackTimers();
    activeFeedback = [];
    activeEffects = [];
    activeMotions = [];
  }

  function clearTacticShow(): void {
    tacticShow = null;
    finishTacticShow = null;
  }

  function enterError(error: unknown): void {
    cancelPendingTimer();
    clearFeedback();
    clearTacticShow();
    interaction = {
      phase: 'error',
      message: `合戰執行發生錯誤：${describeError(error)}`,
    };
    cachedCommands = [];
    cachedTargets = new Map();
    if (!disposed) {
      onChange(buildSnapshot());
    }
  }

  function refreshDerivedData(): boolean {
    try {
      cachedTurnOrder =
        state.outcome === null ? battleEngine.previewTurnOrder(state, content, 8) : [];
      cachedCommands =
        state.outcome === null ? battleEngine.listCommands(state, content) : [];
      const baseSummary = summarizeAvailableCommands(state, cachedCommands, content);
      cachedSummary = {
        ...baseSummary,
        canRetreat: playerSide === 'attacker' && baseSummary.canRetreat,
      };
      if (interaction.phase === 'selecting-target') {
        cachedTargets = buildTargetOptions(
          state,
          cachedCommands,
          interaction.commandKind,
          content,
          battleEngine,
        );
      } else {
        cachedTargets = new Map();
      }
      return true;
    } catch (error) {
      enterError(error);
      return false;
    }
  }

  function buildSnapshot(): BattleSessionSnapshot {
    return {
      battleId,
      playerSide,
      state,
      interaction,
      turnSequence,
      turnOrder: [...cachedTurnOrder],
      availableCommands: { ...cachedSummary },
      targetOptions: new Map(cachedTargets),
      logEntries: [...logEntries],
      feedbackItems: [...activeFeedback],
      effectItems: [...activeEffects],
      motionItems: [...activeMotions],
      tacticShow,
      enemyDelayMilliseconds,
    };
  }

  function emitChange(): void {
    if (disposed) return;
    if (!refreshDerivedData()) return;
    onChange(buildSnapshot());
  }

  function recordEvents(events: BattleEvent[]): void {
    const hits = scheduleHits(describeBattleHits(events, state.units, content), content.soundHits);
    const hasFallen = events.some((event) => event.kind === 'routed');
    onSounds?.(createSoundCues(hits, hasFallen, content.soundHits));
    for (const event of events) {
      const entry: BattleLogEntry = {
        id: nextLogId,
        text: formatBattleEvent(event, state.units, content, playerSide),
      };
      nextLogId += 1;
      logEntries = [entry, ...logEntries];
    }
  }

  function scheduleFeedback(events: BattleEvent[]): void {
    const hits = scheduleHits(describeBattleHits(events, state.units, content), content.soundHits);
    const created = extractBattleFeedback(events, nextFeedbackId).map((item) => ({
      ...item,
      delayMilliseconds: findImpactMilliseconds(hits, item.unitId),
    }));
    const createdEffects = createEffectItems(hits, nextEffectId);
    const createdMotions = describeUnitMotions(events, hits, nextMotionId);
    if (created.length + createdEffects.length + createdMotions.length === 0) return;
    nextMotionId += createdMotions.length;
    activeMotions = [...activeMotions, ...createdMotions];
    nextEffectId += createdEffects.length;
    activeEffects = [...activeEffects, ...createdEffects];
    nextFeedbackId += created.length;
    activeFeedback = [...activeFeedback, ...created];
    const createdIds = new Set(created.map((item) => item.id));
    let completed = false;
    let timerHandle = 0;
    timerHandle = scheduler.schedule(() => {
      completed = true;
      feedbackTimerHandles.delete(timerHandle);
      if (disposed) return;
      activeFeedback = activeFeedback.filter((item) => !createdIds.has(item.id));
      activeEffects = activeEffects.filter((item) => !createdEffects.includes(item));
      activeMotions = activeMotions.filter((item) => !createdMotions.includes(item));
      onChange(buildSnapshot());
    }, feedbackDurationMilliseconds + Math.round(findLastImpact(hits) * 1000));
    if (!completed) {
      feedbackTimerHandles.add(timerHandle);
    }
  }

  function scheduleEnemyTurn(): void {
    cancelPendingTimer();
    if (disposed) return;
    const scheduledTurnSequence = turnSequence;
    pendingTimerHandle = scheduler.schedule(() => {
      pendingTimerHandle = null;
      if (disposed) return;
      if (interaction.phase !== 'enemy-waiting') return;
      if (turnSequence !== scheduledTurnSequence) return;
      executeEnemyTurn();
    }, enemyDelayMilliseconds);
  }

  function advanceTurnState(): void {
    if (state.outcome !== null) {
      cancelPendingTimer();
      interaction = { phase: 'ended' };
      emitChange();
      return;
    }
    const activeUnit = state.units.find((unit) => unit.unitId === state.activeUnitId);
    if (activeUnit === undefined) {
      enterError(new Error('找不到下一支可行動的部隊'));
      return;
    }
    if (activeUnit.side !== playerSide) {
      interaction = { phase: 'enemy-waiting' };
      emitChange();
      if (!disposed && interaction.phase === 'enemy-waiting') {
        scheduleEnemyTurn();
      }
      return;
    }
    interaction = { phase: 'player-idle' };
    emitChange();
  }

  function executeCommand(command: BattleCommand): void {
    interaction = { phase: 'busy' };
    turnSequence += 1;
    const description = describeTacticShow(state, command, content);
    if (description === null) {
      resolveCommand(command);
      return;
    }
    cancelPendingTimer();
    tacticShow = {
      ...description,
      id: nextTacticShowId,
      durationMilliseconds:
        enemyDelayMilliseconds === fastEnemyDelayMilliseconds
          ? fastTacticShowMilliseconds
          : normalTacticShowMilliseconds,
    };
    nextTacticShowId += 1;
    finishTacticShow = () => {
      cancelPendingTimer();
      clearTacticShow();
      resolveCommand(command);
    };
    pendingTimerHandle = scheduler.schedule(
      () => finishTacticShow?.(),
      tacticShow.durationMilliseconds,
    );
    onSounds?.([{ sound: 'tactic', delaySeconds: 0 }]);
    emitChange();
  }

  function showResultAfter(delayMilliseconds: number): void {
    cancelPendingTimer();
    if (delayMilliseconds === 0) {
      clearFeedback();
      advanceTurnState();
      return;
    }
    emitChange();
    pendingTimerHandle = scheduler.schedule(() => {
      pendingTimerHandle = null;
      if (disposed) return;
      clearFeedback();
      advanceTurnState();
    }, delayMilliseconds);
  }

  function resolveCommand(command: BattleCommand): void {
    try {
      const step = battleEngine.applyCommand(state, command, content);
      state = step.state;
      recordEvents(step.events);
      scheduleFeedback(step.events);
      if (state.outcome !== null) {
        const hits = scheduleHits(
          describeBattleHits(step.events, state.units, content),
          content.soundHits,
        );
        showResultAfter(findResultDelayMilliseconds(hits));
        return;
      }
    } catch (error) {
      enterError(error);
      return;
    }
    advanceTurnState();
  }

  function executeEnemyTurn(): void {
    interaction = { phase: 'busy' };
    try {
      const chosenCommand = battleEngine.chooseCommand(state, content);
      executeCommand(chosenCommand);
    } catch (error) {
      enterError(error);
    }
  }

  function canAcceptPlayerAction(expectedTurnSequence?: number): boolean {
    if (disposed) return false;
    if (state.outcome !== null) return false;
    if (
      interaction.phase === 'busy' ||
      interaction.phase === 'enemy-waiting' ||
      interaction.phase === 'ended' ||
      interaction.phase === 'error'
    ) {
      return false;
    }
    if (expectedTurnSequence !== undefined && expectedTurnSequence !== turnSequence) {
      return false;
    }
    const activeUnit = state.units.find((unit) => unit.unitId === state.activeUnitId);
    return activeUnit !== undefined && activeUnit.side === playerSide;
  }

  return {
    start(): void {
      if (disposed) return;
      cancelPendingTimer();
      clearFeedback();
      clearTacticShow();
      battleId = nextBattleSessionId;
      nextBattleSessionId += 1;
      logEntries = [];
      turnSequence = 0;
      try {
        state = battleEngine.createBattle(setup, content);
      } catch (error) {
        enterError(error);
        return;
      }
      advanceTurnState();
    },

    getSnapshot(): BattleSessionSnapshot {
      return buildSnapshot();
    },

    selectCommandKind(commandKind: TargetCommandKind): boolean {
      if (!canAcceptPlayerAction()) return false;
      if (commandKind === 'attack' && !cachedSummary.canAttack) return false;
      if (commandKind === 'trait' && !cachedSummary.canTrait) return false;
      if (
        interaction.phase === 'selecting-target' &&
        interaction.commandKind === commandKind
      ) {
        interaction = { phase: 'player-idle' };
      } else {
        interaction = { phase: 'selecting-target', commandKind };
      }
      emitChange();
      return true;
    },

    cancelSelection(): boolean {
      if (!canAcceptPlayerAction()) return false;
      if (interaction.phase !== 'selecting-target') return false;
      interaction = { phase: 'player-idle' };
      emitChange();
      return true;
    },

    submitTarget(targetUnitId: string, expectedTurnSequence: number): boolean {
      if (!canAcceptPlayerAction(expectedTurnSequence)) return false;
      if (interaction.phase !== 'selecting-target') return false;
      const option = cachedTargets.get(targetUnitId);
      if (option === undefined) return false;
      executeCommand(option.command);
      return true;
    },

    submitWait(expectedTurnSequence: number): boolean {
      if (!canAcceptPlayerAction(expectedTurnSequence)) return false;
      if (!cachedSummary.canWait) return false;
      executeCommand({ kind: 'wait' });
      return true;
    },

    requestRetreat(): boolean {
      if (playerSide !== 'attacker') return false;
      if (!canAcceptPlayerAction()) return false;
      if (!cachedSummary.canRetreat) return false;
      interaction = { phase: 'confirming-retreat' };
      emitChange();
      return true;
    },

    cancelRetreat(): boolean {
      if (!canAcceptPlayerAction()) return false;
      if (interaction.phase !== 'confirming-retreat') return false;
      interaction = { phase: 'player-idle' };
      emitChange();
      return true;
    },

    confirmRetreat(expectedTurnSequence: number): boolean {
      if (playerSide !== 'attacker') return false;
      if (!canAcceptPlayerAction(expectedTurnSequence)) return false;
      if (interaction.phase !== 'confirming-retreat') return false;
      if (!cachedSummary.canRetreat) return false;
      executeCommand({ kind: 'retreat' });
      return true;
    },

    toggleEnemySpeed(): void {
      if (disposed) return;
      enemyDelayMilliseconds =
        enemyDelayMilliseconds === normalEnemyDelayMilliseconds
          ? fastEnemyDelayMilliseconds
          : normalEnemyDelayMilliseconds;
      onChange(buildSnapshot());
    },

    skipTacticShow(): void {
      if (disposed) return;
      finishTacticShow?.();
    },

    dispose(): void {
      disposed = true;
      clearTacticShow();
      cancelPendingTimer();
      cancelFeedbackTimers();
    },
  };
}
