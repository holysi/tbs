import type {
  DungeonCommand,
  DungeonEvent,
  DungeonRunSetup,
  DungeonRunState,
} from '../contracts/adventure.ts';
import type { GameContent } from '../contracts/content.ts';
import type {
  DuelCommand,
  DuelEngine,
  DuelEvent,
  DuelFighter,
  DungeonEngine,
} from '../contracts/duel.ts';
import type { SoundCue } from '../contracts/sound.ts';
import {
  findImpactMilliseconds,
  findLastImpact,
  findResultDelayMilliseconds,
  scheduleHits,
} from './action-timing.ts';
import { createEffectItems, createSoundCues, describeDuelHits, type EffectItem } from './battle-effects.ts';
import { feedbackDurationMilliseconds } from './battle-feedback.ts';
import {
  fastEnemyDelayMilliseconds,
  normalEnemyDelayMilliseconds,
  type BattleScheduler,
} from './battle-session.ts';
import { extractDuelFeedback, type DuelFeedbackItem } from './duel-feedback.ts';
import {
  buildDuelTargetOptions,
  formatDungeonEvent,
  summarizeDuelCommands,
  type DuelCommandSummary,
  type DuelTargetOption,
  type DuelTargetSelection,
} from './duel-formatters.ts';

export type DungeonLogEntry = {
  id: number;
  text: string;
};

export type DungeonInteractionState =
  | { phase: 'choosing-room' }
  | { phase: 'floor-cleared' }
  | { phase: 'duel-player-idle' }
  | { phase: 'duel-selecting-target'; selection: DuelTargetSelection }
  | { phase: 'duel-choosing-item' }
  | { phase: 'duel-enemy-waiting' }
  | { phase: 'busy' }
  | { phase: 'finished' }
  | { phase: 'error'; message: string };

export type DungeonSessionSnapshot = {
  state: DungeonRunState;
  interaction: DungeonInteractionState;
  turnSequence: number;
  duelTurnOrder: string[];
  duelCommands: DuelCommandSummary;
  duelTargetOptions: Map<string, DuelTargetOption>;
  logEntries: DungeonLogEntry[];
  feedbackItems: DuelFeedbackItem[];
  effectItems: EffectItem[];
  enemyDelayMilliseconds: number;
};

export type DungeonSessionOptions = {
  dungeonEngine: DungeonEngine;
  duelEngine: DuelEngine;
  content: GameContent;
  setup: DungeonRunSetup;
  scheduler: BattleScheduler;
  initialEnemyDelayMilliseconds?: number;
  onChange: (snapshot: DungeonSessionSnapshot) => void;
  onSounds?: ((cues: SoundCue[]) => void) | undefined;
};

export type DungeonSession = {
  start(): void;
  getSnapshot(): DungeonSessionSnapshot;
  enterRoom(roomIndex: number, expectedSequence: number): boolean;
  goDeeper(expectedSequence: number): boolean;
  leaveDungeon(expectedSequence: number): boolean;
  selectDuelAttack(): boolean;
  selectDuelSkill(skillId: string, expectedSequence: number): boolean;
  selectDuelSkillByShortcut(shortcutNumber: number, expectedSequence: number): boolean;
  selectDuelItem(itemId?: string): boolean;
  cancelDuelSelection(): boolean;
  submitDuelTarget(targetFighterId: string, expectedSequence: number): boolean;
  submitDuelDefend(expectedSequence: number): boolean;
  toggleEnemySpeed(): void;
  dispose(): void;
};

function describeError(error: unknown): string {
  if (error instanceof Error && error.message.trim() !== '') {
    return error.message;
  }
  return '發生未預期的迷宮規則錯誤';
}

const emptyDuelCommandSummary: DuelCommandSummary = {
  canAttack: false,
  skills: [],
  canDefend: false,
  canUseItem: false,
  usableHealingItems: [],
  itemStatusText: '',
};

export function createDungeonSession(options: DungeonSessionOptions): DungeonSession {
  const { dungeonEngine, duelEngine, content, setup, scheduler, onChange, onSounds } = options;

  let state: DungeonRunState = {
    dungeonId: setup.dungeonId,
    phase: 'choosing-room',
    floorIndex: 0,
    roomIndex: null,
    randomState: setup.seed,
    fighters: [],
    healingItems: [],
    usedItems: [],
    loot: [],
    defeatedEnemyIds: [],
    duel: null,
    result: null,
  };
  let interaction: DungeonInteractionState = { phase: 'busy' };
  let turnSequence = 0;
  let nextLogId = 1;
  let nextFeedbackId = 1;
  let nextEffectId = 1;
  let logEntries: DungeonLogEntry[] = [];
  let activeFeedback: DuelFeedbackItem[] = [];
  let activeEffects: EffectItem[] = [];
  let enemyDelayMilliseconds =
    options.initialEnemyDelayMilliseconds === fastEnemyDelayMilliseconds
      ? fastEnemyDelayMilliseconds
      : normalEnemyDelayMilliseconds;
  let pendingEnemyTimer: number | null = null;
  const feedbackTimers = new Set<number>();
  let disposed = false;

  let cachedTurnOrder: string[] = [];
  let cachedDuelCommands: DuelCommand[] = [];
  let cachedCommandSummary: DuelCommandSummary = { ...emptyDuelCommandSummary };
  let cachedTargetOptions = new Map<string, DuelTargetOption>();

  function cancelEnemyTimer(): void {
    if (pendingEnemyTimer !== null) {
      scheduler.cancel(pendingEnemyTimer);
      pendingEnemyTimer = null;
    }
  }

  function cancelFeedbackTimers(): void {
    for (const handle of feedbackTimers) {
      scheduler.cancel(handle);
    }
    feedbackTimers.clear();
  }

  function enterError(error: unknown): void {
    cancelEnemyTimer();
    cancelFeedbackTimers();
    activeFeedback = [];
    activeEffects = [];
    interaction = {
      phase: 'error',
      message: `迷宮探索發生錯誤：${describeError(error)}`,
    };
    cachedTurnOrder = [];
    cachedDuelCommands = [];
    cachedCommandSummary = { ...emptyDuelCommandSummary };
    cachedTargetOptions = new Map();
    if (!disposed) {
      onChange(buildSnapshot());
    }
  }

  function refreshDerivedData(): boolean {
    try {
      if (state.phase === 'duel' && state.duel !== null) {
        cachedTurnOrder =
          state.duel.outcome === null ? duelEngine.previewTurnOrder(state.duel, 6) : [];
        cachedDuelCommands =
          state.duel.outcome === null ? duelEngine.listCommands(state.duel, content) : [];
        cachedCommandSummary = summarizeDuelCommands(
          state.duel,
          cachedDuelCommands,
          content,
          duelEngine,
        );
        if (interaction.phase === 'duel-selecting-target') {
          cachedTargetOptions = buildDuelTargetOptions(
            state.duel,
            cachedDuelCommands,
            interaction.selection,
            content,
            duelEngine,
          );
        } else {
          cachedTargetOptions = new Map();
        }
      } else {
        cachedTurnOrder = [];
        cachedDuelCommands = [];
        cachedCommandSummary = { ...emptyDuelCommandSummary };
        cachedTargetOptions = new Map();
      }
      return true;
    } catch (error) {
      enterError(error);
      return false;
    }
  }

  function buildSnapshot(): DungeonSessionSnapshot {
    return {
      state,
      interaction,
      turnSequence,
      duelTurnOrder: [...cachedTurnOrder],
      duelCommands: {
        ...cachedCommandSummary,
        skills: cachedCommandSummary.skills.map((skill) => ({ ...skill })),
        usableHealingItems: cachedCommandSummary.usableHealingItems.map((item) => ({ ...item })),
      },
      duelTargetOptions: new Map(cachedTargetOptions),
      logEntries: [...logEntries],
      feedbackItems: [...activeFeedback],
      effectItems: [...activeEffects],
      enemyDelayMilliseconds,
    };
  }

  function emitChange(): void {
    if (disposed) return;
    if (!refreshDerivedData()) return;
    onChange(buildSnapshot());
  }

  function listDuelEvents(events: DungeonEvent[]): DuelEvent[] {
    return events.flatMap((event) => (event.kind === 'duel' ? [event.event] : []));
  }

  function recordEvents(events: DungeonEvent[], previousFighters?: DuelFighter[]): void {
    const fighters = state.duel?.fighters ?? previousFighters;
    const duelEvents = listDuelEvents(events);
    const hits = scheduleHits(describeDuelHits(duelEvents, fighters ?? [], content), content.soundHits);
    const hasFallen = duelEvents.some((event) => event.kind === 'fell');
    onSounds?.(createSoundCues(hits, hasFallen, content.soundHits));
    for (const event of events) {
      const text = formatDungeonEvent(event, state, content, fighters);
      logEntries = [{ id: nextLogId, text }, ...logEntries].slice(0, 80);
      nextLogId += 1;
    }
  }

  function scheduleDuelFeedback(events: DungeonEvent[]): void {
    const duelEvents = listDuelEvents(events);
    const hits = scheduleHits(
      describeDuelHits(duelEvents, state.duel?.fighters ?? [], content),
      content.soundHits,
    );
    const created = extractDuelFeedback(duelEvents, nextFeedbackId).map((item) => ({
      ...item,
      delayMilliseconds: findImpactMilliseconds(hits, item.fighterId),
    }));
    const createdEffects = createEffectItems(hits, nextEffectId);
    if (created.length === 0 && createdEffects.length === 0) return;
    nextEffectId += createdEffects.length;
    activeEffects = [...activeEffects, ...createdEffects];
    nextFeedbackId += created.length;
    activeFeedback = [...activeFeedback, ...created];
    const createdIds = new Set(created.map((item) => item.id));
    let completed = false;
    let handle = 0;
    handle = scheduler.schedule(() => {
      completed = true;
      feedbackTimers.delete(handle);
      if (disposed) return;
      activeFeedback = activeFeedback.filter((item) => !createdIds.has(item.id));
      activeEffects = activeEffects.filter((item) => !createdEffects.includes(item));
      onChange(buildSnapshot());
    }, feedbackDurationMilliseconds + Math.round(findLastImpact(hits) * 1000));
    if (!completed) {
      feedbackTimers.add(handle);
    }
  }

  function scheduleEnemyDuelTurn(): void {
    cancelEnemyTimer();
    if (disposed) return;
    const expectedSequence = turnSequence;
    pendingEnemyTimer = scheduler.schedule(() => {
      pendingEnemyTimer = null;
      if (disposed) return;
      if (interaction.phase !== 'duel-enemy-waiting') return;
      if (turnSequence !== expectedSequence) return;
      executeEnemyDuelTurn();
    }, enemyDelayMilliseconds);
  }

  function syncInteractionPhase(): void {
    if (state.phase === 'finished') {
      cancelEnemyTimer();
      cancelFeedbackTimers();
      activeFeedback = [];
      activeEffects = [];
      interaction = { phase: 'finished' };
      emitChange();
      return;
    }
    if (state.phase === 'choosing-room') {
      cancelEnemyTimer();
      cancelFeedbackTimers();
      activeFeedback = [];
      activeEffects = [];
      interaction = { phase: 'choosing-room' };
      emitChange();
      return;
    }
    if (state.phase === 'floor-cleared') {
      cancelEnemyTimer();
      cancelFeedbackTimers();
      activeFeedback = [];
      activeEffects = [];
      interaction = { phase: 'floor-cleared' };
      emitChange();
      return;
    }
    if (state.duel === null) {
      enterError(new Error('找不到進行中的個人戰狀態'));
      return;
    }
    const activeFighter = state.duel.fighters.find(
      (entry) => entry.fighterId === state.duel?.activeFighterId,
    );
    if (activeFighter === undefined) {
      enterError(new Error('找不到下一名可行動的參戰者'));
      return;
    }
    if (activeFighter.side === 'enemy') {
      interaction = { phase: 'duel-enemy-waiting' };
      emitChange();
      if (!disposed && interaction.phase === 'duel-enemy-waiting') {
        scheduleEnemyDuelTurn();
      }
      return;
    }
    interaction = { phase: 'duel-player-idle' };
    emitChange();
  }

  function showLastHit(nextState: DungeonRunState, events: DungeonEvent[]): boolean {
    const { duel } = state;
    if (duel === null) return false;
    const duelEvents = listDuelEvents(events);
    const hits = scheduleHits(describeDuelHits(duelEvents, duel.fighters, content), content.soundHits);
    const delayMilliseconds = findResultDelayMilliseconds(hits);
    if (delayMilliseconds === 0) return false;
    const fighters = duel.fighters.map((fighter) => {
      const damage = duelEvents.reduce(
        (total, event) =>
          event.kind === 'damage' && event.targetId === fighter.fighterId
            ? total + event.amount
            : total,
        0,
      );
      return { ...fighter, health: Math.max(0, fighter.health - damage) };
    });
    state = { ...state, duel: { ...duel, fighters } };
    scheduleDuelFeedback(events);
    cancelEnemyTimer();
    emitChange();
    pendingEnemyTimer = scheduler.schedule(() => {
      pendingEnemyTimer = null;
      if (disposed) return;
      state = nextState;
      syncInteractionPhase();
    }, delayMilliseconds);
    return true;
  }

  function executeCommand(command: DungeonCommand): void {
    const previousFighters = state.duel?.fighters;
    interaction = { phase: 'busy' };
    turnSequence += 1;
    try {
      const step = dungeonEngine.applyCommand(state, command, content);
      if (step.state.duel === null && previousFighters !== undefined) {
        recordEvents(step.events, previousFighters);
        if (showLastHit(step.state, step.events)) return;
        state = step.state;
        syncInteractionPhase();
        return;
      }
      state = step.state;
      recordEvents(step.events, previousFighters);
      if (state.phase === 'duel' && state.duel !== null) {
        scheduleDuelFeedback(step.events);
      } else {
        cancelFeedbackTimers();
        activeFeedback = [];
        activeEffects = [];
      }
    } catch (error) {
      enterError(error);
      return;
    }
    syncInteractionPhase();
  }

  function executeEnemyDuelTurn(): void {
    if (state.phase !== 'duel' || state.duel === null) return;
    interaction = { phase: 'busy' };
    try {
      const command = duelEngine.chooseCommand(state.duel, content);
      executeCommand({ kind: 'duel', command });
    } catch (error) {
      enterError(error);
    }
  }

  function canAcceptDuelPlayerAction(expectedSequence?: number): boolean {
    if (disposed || state.phase !== 'duel' || state.duel === null) return false;
    if (
      interaction.phase !== 'duel-player-idle' &&
      interaction.phase !== 'duel-selecting-target' &&
      interaction.phase !== 'duel-choosing-item'
    ) {
      return false;
    }
    if (expectedSequence !== undefined && expectedSequence !== turnSequence) return false;
    const active = state.duel.fighters.find(
      (entry) => entry.fighterId === state.duel?.activeFighterId,
    );
    return active !== undefined && active.side === 'player';
  }

  return {
    start(): void {
      if (disposed) return;
      cancelEnemyTimer();
      cancelFeedbackTimers();
      logEntries = [];
      activeFeedback = [];
      activeEffects = [];
      turnSequence = 0;
      try {
        state = dungeonEngine.startRun(setup, content);
      } catch (error) {
        enterError(error);
        return;
      }
      syncInteractionPhase();
    },

    getSnapshot(): DungeonSessionSnapshot {
      return buildSnapshot();
    },

    enterRoom(roomIndex: number, expectedSequence: number): boolean {
      if (disposed || interaction.phase !== 'choosing-room') return false;
      if (expectedSequence !== turnSequence) return false;
      executeCommand({ kind: 'enter-room', roomIndex });
      return true;
    },

    goDeeper(expectedSequence: number): boolean {
      if (disposed || interaction.phase !== 'floor-cleared') return false;
      if (expectedSequence !== turnSequence) return false;
      executeCommand({ kind: 'go-deeper' });
      return true;
    },

    leaveDungeon(expectedSequence: number): boolean {
      if (
        disposed ||
        (interaction.phase !== 'choosing-room' && interaction.phase !== 'floor-cleared')
      ) {
        return false;
      }
      if (expectedSequence !== turnSequence) return false;
      executeCommand({ kind: 'leave' });
      return true;
    },

    selectDuelAttack(): boolean {
      if (!canAcceptDuelPlayerAction() || !cachedCommandSummary.canAttack) return false;
      if (
        interaction.phase === 'duel-selecting-target' &&
        interaction.selection.mode === 'attack'
      ) {
        interaction = { phase: 'duel-player-idle' };
      } else {
        interaction = { phase: 'duel-selecting-target', selection: { mode: 'attack' } };
      }
      emitChange();
      return true;
    },

    selectDuelSkill(skillId: string, expectedSequence: number): boolean {
      const skillOption = cachedCommandSummary.skills.find((entry) => entry.skillId === skillId);
      if (
        !canAcceptDuelPlayerAction(expectedSequence) ||
        skillOption === undefined ||
        !skillOption.canUse
      ) {
        return false;
      }
      if (!skillOption.needsTarget) {
        executeCommand({
          kind: 'duel',
          command: { kind: 'skill', skillId: skillOption.skillId, targetId: null },
        });
        return true;
      }
      if (
        interaction.phase === 'duel-selecting-target' &&
        interaction.selection.mode === 'skill' &&
        interaction.selection.skillId === skillOption.skillId
      ) {
        interaction = { phase: 'duel-player-idle' };
      } else {
        interaction = {
          phase: 'duel-selecting-target',
          selection: { mode: 'skill', skillId: skillOption.skillId },
        };
      }
      emitChange();
      return true;
    },

    selectDuelSkillByShortcut(shortcutNumber: number, expectedSequence: number): boolean {
      const skillOption = cachedCommandSummary.skills.find(
        (entry) => entry.shortcutNumber === shortcutNumber,
      );
      if (skillOption === undefined) return false;
      return this.selectDuelSkill(skillOption.skillId, expectedSequence);
    },

    selectDuelItem(itemId?: string): boolean {
      if (!canAcceptDuelPlayerAction() || !cachedCommandSummary.canUseItem) return false;
      const items = cachedCommandSummary.usableHealingItems;
      if (itemId !== undefined) {
        if (!items.some((entry) => entry.itemId === itemId)) return false;
        interaction = {
          phase: 'duel-selecting-target',
          selection: { mode: 'use-item', itemId },
        };
        emitChange();
        return true;
      }
      if (items.length === 1) {
        const onlyItem = items[0]!;
        if (
          interaction.phase === 'duel-selecting-target' &&
          interaction.selection.mode === 'use-item' &&
          interaction.selection.itemId === onlyItem.itemId
        ) {
          interaction = { phase: 'duel-player-idle' };
        } else {
          interaction = {
            phase: 'duel-selecting-target',
            selection: { mode: 'use-item', itemId: onlyItem.itemId },
          };
        }
        emitChange();
        return true;
      }
      interaction =
        interaction.phase === 'duel-choosing-item'
          ? { phase: 'duel-player-idle' }
          : { phase: 'duel-choosing-item' };
      emitChange();
      return true;
    },

    cancelDuelSelection(): boolean {
      if (!canAcceptDuelPlayerAction()) return false;
      if (
        interaction.phase !== 'duel-selecting-target' &&
        interaction.phase !== 'duel-choosing-item'
      ) {
        return false;
      }
      interaction = { phase: 'duel-player-idle' };
      emitChange();
      return true;
    },

    submitDuelTarget(targetFighterId: string, expectedSequence: number): boolean {
      if (!canAcceptDuelPlayerAction(expectedSequence)) return false;
      if (interaction.phase !== 'duel-selecting-target') return false;
      const option = cachedTargetOptions.get(targetFighterId);
      if (option === undefined) return false;
      executeCommand({ kind: 'duel', command: option.command });
      return true;
    },

    submitDuelDefend(expectedSequence: number): boolean {
      if (!canAcceptDuelPlayerAction(expectedSequence) || !cachedCommandSummary.canDefend) {
        return false;
      }
      executeCommand({ kind: 'duel', command: { kind: 'defend' } });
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

    dispose(): void {
      disposed = true;
      cancelEnemyTimer();
      cancelFeedbackTimers();
    },
  };
}
