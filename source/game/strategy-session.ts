import type { BattleState } from '../contracts/battle.ts';
import type { GameContent } from '../contracts/content.ts';
import type { SaveStore } from '../contracts/save.ts';
import type {
  StrategyCommand,
  StrategyEngine,
  StrategyEvent,
  StrategyState,
  StrategyStep,
} from '../contracts/strategy.ts';
import {
  advanceDialogueQueue,
  createDialogueQueue,
  enqueueDialogueSegment,
  skipCurrentDialogueSegment,
  type DialogueQueue,
} from './dialogue-state.ts';
import { formatStrategyEvent, planReplenishAll } from './strategy-formatters.ts';

export type StrategyLogEntry = {
  id: number;
  text: string;
};

export type StrategySessionSnapshot = {
  state: StrategyState;
  commandSequence: number;
  battleSequence: number;
  logEntries: StrategyLogEntry[];
  dialogueQueue: DialogueQueue;
  enemySummaryLines: string[];
  noticeMessage: string | null;
  errorMessage: string | null;
};

export type StrategySessionOptions = {
  strategyEngine: StrategyEngine;
  saveStore: SaveStore;
  content: GameContent;
  onChange: (snapshot: StrategySessionSnapshot) => void;
};

export type StrategySession = {
  startNewCampaign(seed: number): boolean;
  loadCampaignState(loadedState: StrategyState, noticeMessage: string | null): void;
  getSnapshot(): StrategySessionSnapshot;
  submitCommand(command: StrategyCommand, expectedCommandSequence: number): boolean;
  submitReplenishAll(expectedCommandSequence: number): boolean;
  completeBattle(battleState: BattleState, expectedBattleSequence: number): boolean;
  advanceDialogue(): void;
  skipDialogue(): void;
  dismissEnemySummary(): void;
  clearMessages(): void;
  setNotice(message: string | null): void;
  setError(message: string | null): void;
};

function describeError(error: unknown): string {
  if (error instanceof Error && error.message.trim() !== '') {
    return error.message;
  }
  return '發生未預期的戰略規則錯誤';
}

function createEmptyState(content: GameContent): StrategyState {
  return {
    scenarioId: content.campaign?.scenario.id ?? '',
    turn: 1,
    phase: 'player-actions',
    actionPoints: content.campaign?.settings.actionPointsPerTurn ?? 0,
    randomState: 1,
    factions: [],
    provinces: [],
    officers: [],
    finishedEventIds: [],
    waitingEnemyFactionIds: [],
    pendingBattle: null,
    outcome: null,
  };
}

export function createStrategySession(options: StrategySessionOptions): StrategySession {
  const { strategyEngine, saveStore, content, onChange } = options;

  let state: StrategyState = createEmptyState(content);
  let commandSequence = 0;
  let battleSequence = 0;
  let completedBattleSequence = 0;
  let nextLogId = 1;
  let logEntries: StrategyLogEntry[] = [];
  let dialogueQueue: DialogueQueue = createDialogueQueue();
  let collectingEnemySummary = false;
  let pendingEnemyLines: string[] = [];
  let enemySummaryLines: string[] = [];
  let noticeMessage: string | null = null;
  let errorMessage: string | null = null;
  let isSubmitting = false;

  function buildSnapshot(): StrategySessionSnapshot {
    return {
      state,
      commandSequence,
      battleSequence,
      logEntries: [...logEntries],
      dialogueQueue,
      enemySummaryLines: [...enemySummaryLines],
      noticeMessage,
      errorMessage,
    };
  }

  function emitChange(): void {
    onChange(buildSnapshot());
  }

  function performAutomaticSave(): void {
    if (state.phase !== 'player-actions') return;
    try {
      const result = saveStore.save('automatic', state, '自動存檔', content);
      if (!result.isSaved) {
        noticeMessage = `自動存檔失敗：${result.reason}`;
      }
    } catch (error) {
      noticeMessage = `自動存檔失敗：${describeError(error)}`;
    }
  }

  function collectEvents(events: StrategyEvent[], includeInEnemySummary: boolean): void {
    let latestStoryName = '';
    for (const event of events) {
      if (event.kind === 'story-started') {
        latestStoryName = event.name;
      }
      if (event.kind === 'dialogue-shown') {
        dialogueQueue = enqueueDialogueSegment(dialogueQueue, {
          eventId: event.eventId,
          title: latestStoryName,
          lines: event.lines,
        });
      }
      const text = formatStrategyEvent(event, state, content);
      logEntries = [{ id: nextLogId, text }, ...logEntries].slice(0, 80);
      nextLogId += 1;

      if (includeInEnemySummary && event.kind !== 'dialogue-shown' && event.kind !== 'story-started') {
        pendingEnemyLines.push(text);
      }
    }
  }

  function applyStep(step: StrategyStep, enteredNewTurnAutomatically: boolean): void {
    const previousTurn = state.turn;
    const previousPhase = state.phase;
    state = step.state;

    collectEvents(step.events, collectingEnemySummary);

    if (state.phase === 'battle' && previousPhase !== 'battle') {
      battleSequence += 1;
    }

    const reachedNewPlayerTurn =
      state.phase === 'player-actions' &&
      (enteredNewTurnAutomatically || state.turn > previousTurn);

    if (collectingEnemySummary && (state.phase === 'player-actions' || state.phase === 'finished')) {
      collectingEnemySummary = false;
      if (state.phase === 'player-actions' && pendingEnemyLines.length > 0) {
        enemySummaryLines = [...pendingEnemyLines];
      }
      pendingEnemyLines = [];
    }

    if (reachedNewPlayerTurn) {
      performAutomaticSave();
    }
  }

  return {
    startNewCampaign(seed: number): boolean {
      if (isSubmitting) return false;
      isSubmitting = true;
      errorMessage = null;
      noticeMessage = null;
      try {
        const step = strategyEngine.createCampaign(content, seed);
        commandSequence += 1;
        battleSequence = 0;
        completedBattleSequence = 0;
        logEntries = [];
        dialogueQueue = createDialogueQueue();
        collectingEnemySummary = false;
        pendingEnemyLines = [];
        enemySummaryLines = [];
        applyStep(step, true);
        emitChange();
        return true;
      } catch (error) {
        errorMessage = `無法開始新局：${describeError(error)}`;
        emitChange();
        return false;
      } finally {
        isSubmitting = false;
      }
    },

    loadCampaignState(loadedState: StrategyState, loadNotice: string | null): void {
      state = loadedState;
      commandSequence += 1;
      battleSequence = state.phase === 'battle' ? battleSequence + 1 : battleSequence;
      completedBattleSequence = state.phase === 'battle' ? battleSequence - 1 : battleSequence;
      logEntries = [
        {
          id: nextLogId,
          text: `已讀取存檔（第 ${loadedState.turn} 回合）。`,
        },
      ];
      nextLogId += 1;
      dialogueQueue = createDialogueQueue();
      collectingEnemySummary = false;
      pendingEnemyLines = [];
      enemySummaryLines = [];
      errorMessage = null;
      noticeMessage = loadNotice;
      emitChange();
    },

    getSnapshot(): StrategySessionSnapshot {
      return buildSnapshot();
    },

    submitCommand(command: StrategyCommand, expectedCommandSequence: number): boolean {
      if (isSubmitting) return false;
      if (expectedCommandSequence !== commandSequence) return false;
      isSubmitting = true;
      errorMessage = null;
      noticeMessage = null;

      if (command.kind === 'end-turn') {
        collectingEnemySummary = true;
        pendingEnemyLines = [];
        enemySummaryLines = [];
      }

      try {
        const step = strategyEngine.applyCommand(state, command, content);
        commandSequence += 1;
        applyStep(step, false);
        emitChange();
        return true;
      } catch (error) {
        if (command.kind === 'end-turn') {
          collectingEnemySummary = false;
          pendingEnemyLines = [];
        }
        errorMessage = describeError(error);
        emitChange();
        return false;
      } finally {
        isSubmitting = false;
      }
    },

    submitReplenishAll(expectedCommandSequence: number): boolean {
      if (isSubmitting) return false;
      if (expectedCommandSequence !== commandSequence) return false;
      const plan = planReplenishAll(state, content, strategyEngine);
      if (plan.items.length === 0) {
        errorMessage = '目前沒有可補充兵力的武將或金錢不足';
        emitChange();
        return false;
      }

      isSubmitting = true;
      errorMessage = null;
      noticeMessage = null;
      let replenishedCount = 0;
      let totalTroops = 0;
      let totalGold = 0;

      try {
        commandSequence += 1;
        for (const item of plan.items) {
          const step = strategyEngine.applyCommand(
            state,
            { kind: 'replenish', officerId: item.officerId, troops: item.troops },
            content,
          );
          applyStep(step, false);
          replenishedCount += 1;
          totalTroops += item.troops;
          totalGold += item.gold;
        }
        noticeMessage = plan.isPartial
          ? `金錢有限，已依序為 ${replenishedCount} 名武將補充 ${totalTroops} 人（花費 ${totalGold} 金）。`
          : `已為 ${replenishedCount} 名武將補滿 ${totalTroops} 人（花費 ${totalGold} 金）。`;
        emitChange();
        return true;
      } catch (error) {
        errorMessage = describeError(error);
        emitChange();
        return false;
      } finally {
        isSubmitting = false;
      }
    },

    completeBattle(battleState: BattleState, expectedBattleSequence: number): boolean {
      if (isSubmitting) return false;
      if (state.phase !== 'battle') return false;
      if (expectedBattleSequence !== battleSequence) return false;
      if (completedBattleSequence === expectedBattleSequence) return false;

      isSubmitting = true;
      completedBattleSequence = expectedBattleSequence;
      errorMessage = null;
      noticeMessage = null;

      try {
        const step = strategyEngine.finishBattle(state, battleState, content);
        commandSequence += 1;
        applyStep(step, false);
        emitChange();
        return true;
      } catch (error) {
        completedBattleSequence = expectedBattleSequence - 1;
        errorMessage = `合戰結算失敗：${describeError(error)}`;
        emitChange();
        return false;
      } finally {
        isSubmitting = false;
      }
    },

    advanceDialogue(): void {
      if (dialogueQueue.segments.length === 0) return;
      dialogueQueue = advanceDialogueQueue(dialogueQueue);
      emitChange();
    },

    skipDialogue(): void {
      if (dialogueQueue.segments.length === 0) return;
      dialogueQueue = skipCurrentDialogueSegment(dialogueQueue);
      emitChange();
    },

    dismissEnemySummary(): void {
      if (enemySummaryLines.length === 0) return;
      enemySummaryLines = [];
      emitChange();
    },

    clearMessages(): void {
      if (errorMessage === null && noticeMessage === null) return;
      errorMessage = null;
      noticeMessage = null;
      emitChange();
    },

    setNotice(message: string | null): void {
      noticeMessage = message;
      emitChange();
    },

    setError(message: string | null): void {
      errorMessage = message;
      emitChange();
    },
  };
}
