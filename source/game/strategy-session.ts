import type { DungeonRunState } from '../contracts/adventure.ts';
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
import { formatWording } from '../content/wording.ts';
import { describeError } from './describe-error.ts';
import { type DialogueQueue } from './dialogue-state.ts';
import {
  advanceStoryQueue,
  appendStoryItems,
  createStoryQueue,
  extractStoryQueueItems,
  getCurrentStoryView,
  resolveStoryChoice,
  skipCurrentStoryDialogue,
  type StoryQueue,
} from './story-queue.ts';
import { formatStrategyEvent } from './strategy-formatters.ts';

export type StrategyLogEntry = {
  id: number;
  text: string;
};

export type RecruitedTalentNotice = {
  provinceId: string;
  searcherId: string;
  officerId: string;
  isRoaming: boolean;
};

export type StrategySessionSnapshot = {
  state: StrategyState;
  commandSequence: number;
  battleSequence: number;
  dungeonSequence: number;
  logEntries: StrategyLogEntry[];
  dialogueQueue: DialogueQueue;
  storyQueue: StoryQueue;
  enemySummaryLines: string[];
  siegeLines: string[];
  recruitedTalent: RecruitedTalentNotice | null;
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
  submitCommands(commands: StrategyCommand[], expectedCommandSequence: number): boolean;
  submitReplenishAll(expectedCommandSequence: number, officerIds?: string[]): boolean;
  completeBattle(battleState: BattleState, expectedBattleSequence: number): boolean;
  completeDungeon(runState: DungeonRunState, expectedDungeonSequence: number): boolean;
  getLastDungeonFinishStep(): StrategyStep | null;
  selectStoryChoice(
    eventId: string,
    choiceId: string,
    expectedCommandSequence: number,
  ): boolean;
  advanceStory(): void;
  advanceDialogue(): void;
  skipDialogue(): void;
  dismissEnemySummary(): void;
  dismissRecruitedTalent(): void;
  clearMessages(): void;
  setNotice(message: string | null): void;
  setError(message: string | null): void;
};

function createEmptyState(content: GameContent): StrategyState {
  return {
    scenarioId: content.campaign?.scenario.id ?? '',
    turn: 1,
    phase: 'player-actions',
    actionPoints: 0,
    randomState: 1,
    factions: [],
    provinces: [],
    scoutedProvinces: [],
    officers: [],
    finishedEventIds: [],
    waitingEnemyFactionIds: [],
    siegesThisTurn: 0,
    pendingBattle: null,
    pendingRetreat: null,
    pendingDungeon: null,
    inventory: [],
    discoveryProgress: [],
    knownDungeonIds: [],
    clearedDungeonIds: [],
    storyChoices: [],
    unlockedPictureIds: [],
    outcome: null,
  };
}

const siegeResultKinds = new Set<StrategyEvent['kind']>(['province-taken', 'province-held']);
const siegeEventKinds = new Set<StrategyEvent['kind']>(['battle-resolved', 'officer-captured']);
const distantEventKinds = new Set<StrategyEvent['kind']>([
  'officer-retreated',
  'officer-resting',
  'officer-returned',
  'reserves-fled',
]);

function projectDialogueQueue(storyQueue: StoryQueue): DialogueQueue {
  const segments = storyQueue.items
    .filter(
      (item): item is Extract<(typeof storyQueue.items)[number], { kind: 'dialogue' }> =>
        item.kind === 'dialogue',
    )
    .map((item) => ({
      eventId: item.eventId,
      title: item.title,
      background: item.background,
      lines: item.lines,
    }));
  const frontIsDialogue = storyQueue.items[0]?.kind === 'dialogue';
  return {
    segments,
    lineIndex: frontIsDialogue ? storyQueue.lineIndex : 0,
  };
}

export function createStrategySession(options: StrategySessionOptions): StrategySession {
  const { strategyEngine, saveStore, content, onChange } = options;

  let state: StrategyState = createEmptyState(content);
  let commandSequence = 0;
  let battleSequence = 0;
  let completedBattleSequence = 0;
  let dungeonSequence = 0;
  let completedDungeonSequence = 0;
  let lastDungeonFinishStep: StrategyStep | null = null;
  let nextLogId = 1;
  let logEntries: StrategyLogEntry[] = [];
  let storyQueue: StoryQueue = createStoryQueue();
  let collectingEnemySummary = false;
  let pendingEnemyLines: string[] = [];
  let enemySummaryLines: string[] = [];
  let siegeLines: string[] = [];
  let recruitedTalent: RecruitedTalentNotice | null = null;
  let noticeMessage: string | null = null;
  let errorMessage: string | null = null;
  let isSubmitting = false;

  function buildSnapshot(): StrategySessionSnapshot {
    return {
      state,
      commandSequence,
      battleSequence,
      dungeonSequence,
      logEntries: [...logEntries],
      dialogueQueue: projectDialogueQueue(storyQueue),
      storyQueue,
      enemySummaryLines: [...enemySummaryLines],
      siegeLines: [...siegeLines],
      recruitedTalent: recruitedTalent === null ? null : { ...recruitedTalent },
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
      noticeMessage = `自動存檔失敗：${describeError(error, '發生未預期的戰略規則錯誤')}`;
    }
  }

  function isDistant(event: StrategyEvent): boolean {
    if (!distantEventKinds.has(event.kind)) return false;
    const factionId =
      'factionId' in event
        ? event.factionId
        : 'officerId' in event
          ? state.officers.find((entry) => entry.officerId === event.officerId)?.factionId
          : undefined;
    return factionId !== content.campaign!.scenario.playerFactionId;
  }

  function collectEvents(events: StrategyEvent[], includeInEnemySummary: boolean): void {
    const storyItems = extractStoryQueueItems(events, state, content);
    storyQueue = appendStoryItems(storyQueue, storyItems);

    for (const event of events) {
      if (isDistant(event)) continue;
      if (event.kind === 'talent-recruited') {
        recruitedTalent = {
          provinceId: event.provinceId,
          searcherId: event.searcherId,
          officerId: event.officerId,
          isRoaming: event.isRoaming,
        };
      }
      const text = formatStrategyEvent(event, state, content);
      logEntries = [{ id: nextLogId, text }, ...logEntries].slice(0, 80);
      nextLogId += 1;
      if (event.kind === 'attack-declared') siegeLines = [];
      if (siegeEventKinds.has(event.kind)) siegeLines = [...siegeLines, text];
      if (!includeInEnemySummary && siegeResultKinds.has(event.kind)) noticeMessage = text;

      if (
        includeInEnemySummary &&
        event.kind !== 'dialogue-shown' &&
        event.kind !== 'story-started' &&
        event.kind !== 'choice-offered' &&
        event.kind !== 'picture-unlocked'
      ) {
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
    if (state.phase === 'dungeon' && previousPhase !== 'dungeon') {
      dungeonSequence += 1;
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
        dungeonSequence = 0;
        completedDungeonSequence = 0;
        lastDungeonFinishStep = null;
        logEntries = [];
        storyQueue = createStoryQueue();
        collectingEnemySummary = false;
        pendingEnemyLines = [];
        enemySummaryLines = [];
        siegeLines = [];
        recruitedTalent = null;
        applyStep(step, true);
        emitChange();
        return true;
      } catch (error) {
        errorMessage = `無法開始新局：${describeError(error, '發生未預期的戰略規則錯誤')}`;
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
      dungeonSequence = state.phase === 'dungeon' ? dungeonSequence + 1 : dungeonSequence;
      completedDungeonSequence = state.phase === 'dungeon' ? dungeonSequence - 1 : dungeonSequence;
      lastDungeonFinishStep = null;
      logEntries = [
        {
          id: nextLogId,
          text: `已讀取存檔（第 ${loadedState.turn} 回合）。`,
        },
      ];
      nextLogId += 1;
      storyQueue = createStoryQueue();
      collectingEnemySummary = false;
      pendingEnemyLines = [];
      enemySummaryLines = [];
      siegeLines = [];
      recruitedTalent = null;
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
        errorMessage = describeError(error, '發生未預期的戰略規則錯誤');
        emitChange();
        return false;
      } finally {
        isSubmitting = false;
      }
    },

    submitCommands(commands: StrategyCommand[], expectedCommandSequence: number): boolean {
      if (isSubmitting || commands.length === 0) return false;
      if (expectedCommandSequence !== commandSequence) return false;
      isSubmitting = true;
      errorMessage = null;
      noticeMessage = null;
      commandSequence += 1;
      try {
        for (const command of commands) applyStep(strategyEngine.applyCommand(state, command, content), false);
        return true;
      } catch (error) {
        errorMessage = describeError(error, '發生未預期的戰略規則錯誤');
        return false;
      } finally {
        isSubmitting = false;
        emitChange();
      }
    },

    submitReplenishAll(expectedCommandSequence: number, officerIds?: string[]): boolean {
      if (isSubmitting) return false;
      if (expectedCommandSequence !== commandSequence) return false;
      const plan = strategyEngine.planReplenishment(state, content, officerIds);
      if (plan.items.length === 0) {
        errorMessage = formatWording(content, 'strategy-replenish-all-unavailable');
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
          ? formatWording(content, 'strategy-replenish-all-partial-done', {
              count: String(replenishedCount),
              troops: String(totalTroops),
              gold: String(totalGold),
            })
          : formatWording(content, 'strategy-replenish-all-done', {
              count: String(replenishedCount),
              troops: String(totalTroops),
              gold: String(totalGold),
            });
        emitChange();
        return true;
      } catch (error) {
        errorMessage = describeError(error, '發生未預期的戰略規則錯誤');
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
        errorMessage = formatWording(content, 'strategy-battle-settle-failed', {
          message: describeError(error, '發生未預期的戰略規則錯誤'),
        });
        emitChange();
        return false;
      } finally {
        isSubmitting = false;
      }
    },

    completeDungeon(runState: DungeonRunState, expectedDungeonSequence: number): boolean {
      if (isSubmitting) return false;
      if (state.phase !== 'dungeon') return false;
      if (expectedDungeonSequence !== dungeonSequence) return false;
      if (completedDungeonSequence === expectedDungeonSequence) return false;

      isSubmitting = true;
      completedDungeonSequence = expectedDungeonSequence;
      lastDungeonFinishStep = null;
      errorMessage = null;
      noticeMessage = null;

      try {
        const step = strategyEngine.finishDungeon(state, runState, content);
        lastDungeonFinishStep = step;
        commandSequence += 1;
        applyStep(step, false);
        emitChange();
        return true;
      } catch (error) {
        completedDungeonSequence = expectedDungeonSequence - 1;
        lastDungeonFinishStep = null;
        errorMessage = `迷宮結算失敗：${describeError(error, '發生未預期的戰略規則錯誤')}`;
        emitChange();
        return false;
      } finally {
        isSubmitting = false;
      }
    },

    getLastDungeonFinishStep(): StrategyStep | null {
      return lastDungeonFinishStep;
    },

    selectStoryChoice(
      eventId: string,
      choiceId: string,
      expectedCommandSequence: number,
    ): boolean {
      if (isSubmitting) return false;
      if (expectedCommandSequence !== commandSequence) return false;
      const current = getCurrentStoryView(storyQueue);
      if (current === null || current.kind !== 'choice' || current.eventId !== eventId) {
        return false;
      }

      isSubmitting = true;
      errorMessage = null;
      noticeMessage = null;

      try {
        const step = strategyEngine.applyCommand(
          state,
          { kind: 'record-choice', eventId, choiceId },
          content,
        );
        commandSequence += 1;
        storyQueue = resolveStoryChoice(storyQueue, choiceId);
        applyStep(step, false);
        emitChange();
        return true;
      } catch (error) {
        errorMessage = `記錄劇情選項失敗：${describeError(error, '發生未預期的戰略規則錯誤')}`;
        emitChange();
        return false;
      } finally {
        isSubmitting = false;
      }
    },

    advanceStory(): void {
      if (storyQueue.items.length === 0) return;
      const updated = advanceStoryQueue(storyQueue);
      if (updated === storyQueue) return;
      storyQueue = updated;
      emitChange();
    },

    advanceDialogue(): void {
      if (storyQueue.items.length === 0) return;
      const updated = advanceStoryQueue(storyQueue);
      if (updated === storyQueue) return;
      storyQueue = updated;
      emitChange();
    },

    skipDialogue(): void {
      if (storyQueue.items.length === 0) return;
      const updated = skipCurrentStoryDialogue(storyQueue);
      if (updated === storyQueue) return;
      storyQueue = updated;
      emitChange();
    },

    dismissEnemySummary(): void {
      if (enemySummaryLines.length === 0) return;
      enemySummaryLines = [];
      emitChange();
    },

    dismissRecruitedTalent(): void {
      if (recruitedTalent === null) return;
      recruitedTalent = null;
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
