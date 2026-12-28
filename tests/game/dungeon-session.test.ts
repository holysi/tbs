import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  fastEnemyDelayMilliseconds,
  normalEnemyDelayMilliseconds,
  type BattleScheduler,
} from '../../source/game/battle-session.ts';
import { createDungeonSession } from '../../source/game/dungeon-session.ts';
import { loadSampleContent } from './support/sample-content.ts';
import { createStrategyEngine } from '../../source/rules/strategy/strategy-engine.ts';
import { battleEngine } from '../../source/rules/battle/battle-engine.ts';
import { createDungeonEngine } from '../../source/rules/dungeon/dungeon-engine.ts';
import { duelEngine } from '../../source/rules/duel/duel-engine.ts';

function createManualScheduler(): {
  scheduler: BattleScheduler;
  pendingCount(): number;
  lastDelay(): number | null;
  flushNext(): boolean;
} {
  let nextHandle = 1;
  let lastDelayMilliseconds: number | null = null;
  const tasks = new Map<number, () => void>();
  return {
    scheduler: {
      schedule(callback, delayMilliseconds) {
        const handle = nextHandle;
        nextHandle += 1;
        lastDelayMilliseconds = delayMilliseconds;
        tasks.set(handle, callback);
        return handle;
      },
      cancel(handle) {
        tasks.delete(handle);
      },
    },
    pendingCount() {
      return tasks.size;
    },
    lastDelay() {
      return lastDelayMilliseconds;
    },
    flushNext() {
      const first = tasks.entries().next();
      if (first.done) return false;
      const [handle, callback] = first.value;
      tasks.delete(handle);
      callback();
      return true;
    },
  };
}

test('迷宮會話可選寶箱房、通關一層後深入或帶著戰利品離開，且防止重複送出', () => {
  const content = loadSampleContent();
  const strategyEngine = createStrategyEngine(battleEngine);
  const baseState = strategyEngine.createCampaign(content, 11).state;
  const entered = strategyEngine.applyCommand(
    { ...baseState, knownDungeonIds: ['abandoned-mine'] },
    { kind: 'enter-dungeon', dungeonId: 'abandoned-mine', officerIds: ['oda-nobunaga'] },
    content,
  ).state;

  const setup = strategyEngine.createDungeonSetup(entered, content);
  const dungeonEngine = createDungeonEngine(duelEngine);
  const manual = createManualScheduler();

  const session = createDungeonSession({
    dungeonEngine,
    duelEngine,
    content,
    setup,
    scheduler: manual.scheduler,
    onChange() {},
  });

  session.start();
  const initial = session.getSnapshot();
  assert.equal(initial.state.phase, 'choosing-room');
  assert.equal(initial.interaction.phase, 'choosing-room');

  const sequence = initial.turnSequence;
  assert.equal(session.enterRoom(1, sequence), true);
  assert.equal(session.enterRoom(1, sequence), false);

  const afterTreasure = session.getSnapshot();
  assert.equal(afterTreasure.state.phase, 'floor-cleared');
  assert.ok(afterTreasure.state.loot.length >= 1);

  assert.equal(session.leaveDungeon(afterTreasure.turnSequence), true);
  const finished = session.getSnapshot();
  assert.equal(finished.state.phase, 'finished');
  assert.equal(finished.state.result, 'left');
  assert.ok(finished.state.loot.length >= 1);
  session.dispose();
});

test('迷宮個人戰支援敵方速度切換、自動排程敵方回合，且 dispose 會取消排程', () => {
  const content = loadSampleContent();
  const strategyEngine = createStrategyEngine(battleEngine);
  const baseState = strategyEngine.createCampaign(content, 11).state;
  const entered = strategyEngine.applyCommand(
    { ...baseState, knownDungeonIds: ['abandoned-mine'], inventory: [{ itemId: 'healing-salve', count: 1 }] },
    { kind: 'enter-dungeon', dungeonId: 'abandoned-mine', officerIds: ['oda-nobunaga'] },
    content,
  ).state;

  const setup = strategyEngine.createDungeonSetup(entered, content);
  const dungeonEngine = createDungeonEngine(duelEngine);
  const manual = createManualScheduler();

  const session = createDungeonSession({
    dungeonEngine,
    duelEngine,
    content,
    setup,
    scheduler: manual.scheduler,
    onChange() {},
  });

  session.start();
  assert.equal(session.getSnapshot().enemyDelayMilliseconds, normalEnemyDelayMilliseconds);
  session.toggleEnemySpeed();
  assert.equal(session.getSnapshot().enemyDelayMilliseconds, fastEnemyDelayMilliseconds);

  assert.equal(session.enterRoom(0, session.getSnapshot().turnSequence), true);
  let snapshot = session.getSnapshot();
  assert.equal(snapshot.state.phase, 'duel');
  assert.equal(snapshot.duelTurnOrder.length, 6);

  if (snapshot.interaction.phase === 'duel-player-idle') {
    assert.equal(session.submitDuelDefend(snapshot.turnSequence), true);
    snapshot = session.getSnapshot();
  }

  if (snapshot.interaction.phase === 'duel-enemy-waiting') {
    assert.ok(manual.pendingCount() >= 1);
    session.dispose();
    assert.equal(manual.pendingCount(), 0);
  } else {
    session.dispose();
  }
});
