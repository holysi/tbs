import type { SoundCue, SoundHits } from '../contracts/sound.ts';
import {
  findImpactMilliseconds,
  findLastImpact,
  findResultDelayMilliseconds,
  scheduleHits,
  type TimedHit,
} from './action-timing.ts';
import { createEffectItems, createSoundCues, type EffectHit, type EffectItem } from './battle-effects.ts';
import { feedbackDurationMilliseconds } from './battle-feedback.ts';

export const normalEnemyDelayMilliseconds = 700;
export const fastEnemyDelayMilliseconds = 200;

export type BattleScheduler = {
  schedule(callback: () => void, delayMilliseconds: number): number;
  cancel(handle: number): void;
};

export type PlaybackItems<Feedback, Motion> = {
  feedbackItems: Feedback[];
  effectItems: EffectItem[];
  motionItems: Motion[];
};

export type PlayedAction<Feedback, Motion> = {
  hits: EffectHit[];
  hasFallen: boolean;
  createFeedback(startingId: number): Feedback[];
  findTargetId(feedback: Feedback): string;
  createMotions?(hits: TimedHit[], startingId: number): Motion[];
};

export type ActionPlaybackOptions = {
  scheduler: BattleScheduler;
  soundHits: SoundHits | undefined;
  initialEnemyDelayMilliseconds: number | undefined;
  onItemsExpired: () => void;
  onSounds: ((cues: SoundCue[]) => void) | undefined;
};

export type ActionPlayback<Feedback, Motion> = {
  play(action: PlayedAction<Feedback, Motion>): number;
  getItems(): PlaybackItems<Feedback, Motion>;
  clearItems(): void;
  scheduleNext(callback: () => void, delayMilliseconds: number): void;
  scheduleEnemyTurn(callback: () => void): void;
  cancelNext(): void;
  getEnemyDelayMilliseconds(): number;
  toggleEnemySpeed(): void;
  dispose(): void;
};

type IdentifiedItem = { id: number };

export function createActionPlayback<
  Feedback extends IdentifiedItem,
  Motion extends IdentifiedItem = never,
>(options: ActionPlaybackOptions): ActionPlayback<Feedback, Motion> {
  const { scheduler, soundHits, onItemsExpired, onSounds } = options;
  let enemyDelayMilliseconds =
    options.initialEnemyDelayMilliseconds === fastEnemyDelayMilliseconds
      ? fastEnemyDelayMilliseconds
      : normalEnemyDelayMilliseconds;
  let nextId = 1;
  let activeItems: PlaybackItems<Feedback, Motion>[] = [];
  let nextTimer: number | null = null;
  const expirationTimers = new Set<number>();
  let disposed = false;

  function cancelNext(): void {
    if (nextTimer === null) return;
    scheduler.cancel(nextTimer);
    nextTimer = null;
  }

  function clearItems(): void {
    for (const timer of expirationTimers) scheduler.cancel(timer);
    expirationTimers.clear();
    activeItems = [];
  }

  function scheduleExpiration(items: PlaybackItems<Feedback, Motion>, delayMilliseconds: number): void {
    let completed = false;
    let timer = 0;
    timer = scheduler.schedule(() => {
      completed = true;
      expirationTimers.delete(timer);
      if (disposed) return;
      activeItems = activeItems.filter((entry) => entry !== items);
      onItemsExpired();
    }, delayMilliseconds);
    if (!completed) expirationTimers.add(timer);
  }

  function scheduleNext(callback: () => void, delayMilliseconds: number): void {
    cancelNext();
    if (disposed) return;
    nextTimer = scheduler.schedule(() => {
      nextTimer = null;
      if (!disposed) callback();
    }, delayMilliseconds);
  }

  return {
    play(action): number {
      const hits = scheduleHits(action.hits, soundHits);
      onSounds?.(createSoundCues(hits, action.hasFallen, soundHits));
      const items: PlaybackItems<Feedback, Motion> = {
        feedbackItems: action.createFeedback(nextId).map((item) => ({
          ...item,
          delayMilliseconds: findImpactMilliseconds(hits, action.findTargetId(item)),
        })),
        effectItems: createEffectItems(hits, nextId),
        motionItems: action.createMotions?.(hits, nextId) ?? [],
      };
      const longest = Math.max(
        items.feedbackItems.length,
        items.effectItems.length,
        items.motionItems.length,
      );
      if (longest > 0) {
        nextId += longest;
        activeItems = [...activeItems, items];
        scheduleExpiration(items, feedbackDurationMilliseconds + Math.round(findLastImpact(hits) * 1000));
      }
      return findResultDelayMilliseconds(hits);
    },

    getItems(): PlaybackItems<Feedback, Motion> {
      return {
        feedbackItems: activeItems.flatMap((entry) => entry.feedbackItems),
        effectItems: activeItems.flatMap((entry) => entry.effectItems),
        motionItems: activeItems.flatMap((entry) => entry.motionItems),
      };
    },

    clearItems,
    scheduleNext,

    scheduleEnemyTurn(callback: () => void): void {
      scheduleNext(callback, enemyDelayMilliseconds);
    },

    cancelNext,

    getEnemyDelayMilliseconds(): number {
      return enemyDelayMilliseconds;
    },

    toggleEnemySpeed(): void {
      enemyDelayMilliseconds =
        enemyDelayMilliseconds === normalEnemyDelayMilliseconds
          ? fastEnemyDelayMilliseconds
          : normalEnemyDelayMilliseconds;
    },

    dispose(): void {
      disposed = true;
      cancelNext();
      clearItems();
    },
  };
}
