import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createActionPlayback,
  fastEnemyDelayMilliseconds,
  normalEnemyDelayMilliseconds,
} from '../../source/game/action-playback.ts';

type Note = { id: number; unitId: string; delayMilliseconds?: number };

function createHarness() {
  let nextHandle = 1;
  const tasks = new Map<number, { callback: () => void; delayMilliseconds: number }>();
  let expiredCount = 0;
  const playback = createActionPlayback<Note>({
    scheduler: {
      schedule(callback, delayMilliseconds) {
        const handle = nextHandle;
        nextHandle += 1;
        tasks.set(handle, { callback, delayMilliseconds });
        return handle;
      },
      cancel: (handle) => void tasks.delete(handle),
    },
    soundHits: {},
    initialEnemyDelayMilliseconds: undefined,
    onItemsExpired: () => {
      expiredCount += 1;
    },
    onSounds: undefined,
  });
  function runNext(): void {
    const [handle, task] = [...tasks][0]!;
    tasks.delete(handle);
    task.callback();
  }
  function hit(unitId: string): number {
    return playback.play({
      hits: [{ targetId: unitId, effect: 'slash', isCritical: false, isMissed: false, isCounter: false }],
      hasFallen: false,
      createFeedback: (id) => [{ id, unitId }],
      findTargetId: (note) => note.unitId,
    });
  }
  return { playback, tasks, runNext, hit, getExpiredCount: () => expiredCount };
}

test('每次攻擊的回饋各自到期，代號不重複，並回報結果應延後多久', () => {
  const { playback, runNext, hit, getExpiredCount } = createHarness();
  assert.ok(hit('first') > 0);
  hit('second');
  const { feedbackItems, effectItems } = playback.getItems();
  assert.equal(new Set(feedbackItems.map((item) => item.id)).size, 2);
  assert.ok(feedbackItems[0]!.delayMilliseconds! > 0);
  assert.equal(effectItems.length, 2);
  runNext();
  assert.deepEqual(playback.getItems().feedbackItems.map((item) => item.unitId), ['second']);
  assert.equal(getExpiredCount(), 1);
});

test('下一步只保留最後一次安排，敵方速度可切換，離開時取消全部計時', () => {
  const { playback, tasks, hit } = createHarness();
  const delays = () => [...tasks.values()].map((task) => task.delayMilliseconds);
  playback.scheduleEnemyTurn(() => {});
  assert.deepEqual(delays(), [normalEnemyDelayMilliseconds]);
  playback.toggleEnemySpeed();
  playback.scheduleEnemyTurn(() => {});
  assert.deepEqual(delays(), [fastEnemyDelayMilliseconds]);
  hit('first');
  assert.equal(tasks.size, 2);
  playback.dispose();
  assert.equal(tasks.size, 0);
  playback.scheduleNext(() => {}, 1);
  assert.equal(tasks.size, 0);
});
