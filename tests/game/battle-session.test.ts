import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BattleEngine, BattleState } from '../../source/contracts/battle.ts';
import { feedbackDurationMilliseconds } from '../../source/game/battle-feedback.ts';
import {
  createBattleSession,
  fastEnemyDelayMilliseconds,
  normalEnemyDelayMilliseconds,
  type BattleScheduler,
} from '../../source/game/battle-session.ts';
import { buildBattleSetup } from '../../source/game/formation-state.ts';
import { resolvePracticeRoster } from '../../source/game/practice-roster.ts';
import { createPracticeBattleEngine } from './support/practice-battle-engine.ts';
import { loadSampleContent, readSamplePracticeRosterText } from './support/sample-content.ts';

type ScheduledTask = {
  id: number;
  delayMilliseconds: number;
  runAtMilliseconds: number;
  callback: () => void;
  cancelled: boolean;
};

function createManualScheduler(): {
  scheduler: BattleScheduler;
  tasks: ScheduledTask[];
  runNext(): boolean;
  advanceBy(milliseconds: number): number;
  pendingCount(): number;
} {
  let nextId = 1;
  let nowMilliseconds = 0;
  const tasks: ScheduledTask[] = [];
  const scheduler: BattleScheduler = {
    schedule(callback, delayMilliseconds) {
      const task: ScheduledTask = {
        id: nextId,
        delayMilliseconds,
        runAtMilliseconds: nowMilliseconds + delayMilliseconds,
        callback,
        cancelled: false,
      };
      nextId += 1;
      tasks.push(task);
      return task.id;
    },
    cancel(handle) {
      const target = tasks.find((task) => task.id === handle);
      if (target !== undefined) {
        target.cancelled = true;
      }
    },
  };
  function findEarliestPendingTask(): ScheduledTask | undefined {
    let earliest: ScheduledTask | undefined;
    for (const task of tasks) {
      if (task.cancelled) continue;
      if (earliest === undefined || task.runAtMilliseconds < earliest.runAtMilliseconds) {
        earliest = task;
      }
    }
    return earliest;
  }
  return {
    scheduler,
    tasks,
    runNext() {
      const nextTask = findEarliestPendingTask();
      if (nextTask === undefined) return false;
      nowMilliseconds = Math.max(nowMilliseconds, nextTask.runAtMilliseconds);
      nextTask.cancelled = true;
      nextTask.callback();
      return true;
    },
    advanceBy(milliseconds: number) {
      const targetTime = nowMilliseconds + milliseconds;
      let ranCount = 0;
      while (true) {
        const nextTask = findEarliestPendingTask();
        if (nextTask === undefined || nextTask.runAtMilliseconds > targetTime) break;
        nowMilliseconds = Math.max(nowMilliseconds, nextTask.runAtMilliseconds);
        nextTask.cancelled = true;
        nextTask.callback();
        ranCount += 1;
      }
      nowMilliseconds = targetTime;
      return ranCount;
    },
    pendingCount() {
      return tasks.filter((task) => !task.cancelled).length;
    },
  };
}

function createStartingBattle(): {
  content: ReturnType<typeof loadSampleContent>;
  setup: ReturnType<typeof buildBattleSetup>;
} {
  const content = loadSampleContent();
  const formation = resolvePracticeRoster(readSamplePracticeRosterText(), content).formation;
  const setup = buildBattleSetup(formation, content, 77);
  return { content, setup };
}

test('敵方行動時拒絕玩家指令，且離開合戰時取消尚未執行的敵方行動', () => {
  const { content, setup } = createStartingBattle();
  const baseEngine = createPracticeBattleEngine();
  let applyCount = 0;
  const trackedEngine: BattleEngine = {
    ...baseEngine,
    createBattle(battleSetup, battleContent): BattleState {
      const state = baseEngine.createBattle(battleSetup, battleContent);
      const enemyUnit = state.units.find((unit) => unit.side === 'defender');
      assert.ok(enemyUnit);
      return { ...state, activeUnitId: enemyUnit.unitId };
    },
    applyCommand(state, command, battleContent) {
      applyCount += 1;
      return baseEngine.applyCommand(state, command, battleContent);
    },
  };

  const manual = createManualScheduler();
  const session = createBattleSession({
    battleEngine: trackedEngine,
    content,
    setup,
    scheduler: manual.scheduler,
    onChange() {},
  });

  session.start();
  const initialSnapshot = session.getSnapshot();
  assert.equal(initialSnapshot.interaction.phase, 'enemy-waiting');
  assert.equal(manual.pendingCount(), 1);
  assert.equal(manual.tasks[0]?.delayMilliseconds, normalEnemyDelayMilliseconds);

  assert.equal(session.selectCommandKind('attack'), false);
  assert.equal(session.submitWait(initialSnapshot.turnSequence), false);
  assert.equal(session.confirmRetreat(initialSnapshot.turnSequence), false);
  assert.equal(applyCount, 0);

  session.dispose();
  assert.equal(manual.pendingCount(), 0);
  assert.equal(manual.runNext(), false);
  assert.equal(applyCount, 0);
});

test('連續點擊同一回合指令只會送出一次', () => {
  const { content, setup } = createStartingBattle();
  const baseEngine = createPracticeBattleEngine();
  let applyCount = 0;
  const trackedEngine: BattleEngine = {
    ...baseEngine,
    createBattle(battleSetup, battleContent): BattleState {
      const state = baseEngine.createBattle(battleSetup, battleContent);
      const attackerUnits = state.units.filter((unit) => unit.side === 'attacker');
      const firstAttacker = attackerUnits[0];
      assert.ok(firstAttacker);
      const adjustedUnits = state.units.map((unit) => ({
        ...unit,
        nextActionAt: unit.side === 'attacker' ? 10 : 500,
      }));
      return { ...state, units: adjustedUnits, activeUnitId: firstAttacker.unitId };
    },
    applyCommand(state, command, battleContent) {
      applyCount += 1;
      return baseEngine.applyCommand(state, command, battleContent);
    },
  };

  const manual = createManualScheduler();
  const session = createBattleSession({
    battleEngine: trackedEngine,
    content,
    setup,
    scheduler: manual.scheduler,
    onChange() {},
  });

  session.start();
  const snapshot = session.getSnapshot();
  assert.equal(snapshot.interaction.phase, 'player-idle');

  const firstClick = session.submitWait(snapshot.turnSequence);
  const secondClick = session.submitWait(snapshot.turnSequence);
  assert.equal(firstClick, true);
  assert.equal(secondClick, false);
  assert.equal(applyCount, 1);

  const nextSnapshot = session.getSnapshot();
  assert.equal(session.selectCommandKind('attack'), true);
  const enemy = nextSnapshot.state.units.find(
    (unit) => unit.side === 'defender' && unit.position.row === 'front',
  );
  assert.ok(enemy);
  const attackClickOne = session.submitTarget(enemy.unitId, nextSnapshot.turnSequence);
  const attackClickTwo = session.submitTarget(enemy.unitId, nextSnapshot.turnSequence);
  assert.equal(attackClickOne, true);
  assert.equal(attackClickTwo, false);
  assert.equal(applyCount, 2);
});

test('撤退需先確認，取消可返回指令，確認後結束合戰並將最新紀錄排在最前', () => {
  const { content, setup } = createStartingBattle();
  const baseEngine = createPracticeBattleEngine();
  const trackedEngine: BattleEngine = {
    ...baseEngine,
    createBattle(battleSetup, battleContent): BattleState {
      const state = baseEngine.createBattle(battleSetup, battleContent);
      const firstAttacker = state.units.find((unit) => unit.side === 'attacker');
      assert.ok(firstAttacker);
      const adjustedUnits = state.units.map((unit) => ({
        ...unit,
        nextActionAt: unit.side === 'attacker' ? 10 : 500,
      }));
      return { ...state, units: adjustedUnits, activeUnitId: firstAttacker.unitId };
    },
  };

  const manual = createManualScheduler();
  const session = createBattleSession({
    battleEngine: trackedEngine,
    content,
    setup,
    scheduler: manual.scheduler,
    onChange() {},
  });

  session.start();
  const turnZero = session.getSnapshot().turnSequence;
  assert.equal(session.submitWait(turnZero), true);
  assert.equal(session.requestRetreat(), true);
  assert.equal(session.getSnapshot().interaction.phase, 'confirming-retreat');
  assert.equal(session.cancelRetreat(), true);
  assert.equal(session.getSnapshot().interaction.phase, 'player-idle');

  assert.equal(session.requestRetreat(), true);
  const turnOne = session.getSnapshot().turnSequence;
  assert.equal(session.confirmRetreat(turnOne), true);

  const finalSnapshot = session.getSnapshot();
  assert.equal(finalSnapshot.interaction.phase, 'ended');
  assert.equal(finalSnapshot.state.outcome?.reason, 'retreat');
  assert.match(finalSnapshot.logEntries[0]?.text ?? '', /撤退/);
  assert.match(finalSnapshot.logEntries[1]?.text ?? '', /待機/);
});

test('敵方行動間隔可由 700 毫秒切換成 200 毫秒，規則錯誤時進入錯誤狀態', () => {
  const { content, setup } = createStartingBattle();
  const baseEngine = createPracticeBattleEngine();
  let shouldThrow = false;
  const engine: BattleEngine = {
    ...baseEngine,
    createBattle(battleSetup, battleContent): BattleState {
      const state = baseEngine.createBattle(battleSetup, battleContent);
      const firstDefender = state.units.find((unit) => unit.side === 'defender');
      assert.ok(firstDefender);
      const adjustedUnits = state.units.map((unit) => ({
        ...unit,
        nextActionAt: unit.side === 'defender' ? 10 : 500,
      }));
      return { ...state, units: adjustedUnits, activeUnitId: firstDefender.unitId };
    },
    chooseCommand(state, battleContent) {
      if (shouldThrow) throw new Error('規則計算異常');
      return baseEngine.chooseCommand(state, battleContent);
    },
  };

  const manual = createManualScheduler();
  const session = createBattleSession({
    battleEngine: engine,
    content,
    setup,
    scheduler: manual.scheduler,
    onChange() {},
  });

  session.start();
  assert.equal(session.getSnapshot().enemyDelayMilliseconds, normalEnemyDelayMilliseconds);
  assert.equal(manual.tasks[0]?.delayMilliseconds, 700);

  session.toggleEnemySpeed();
  assert.equal(session.getSnapshot().enemyDelayMilliseconds, fastEnemyDelayMilliseconds);
  assert.equal(manual.runNext(), true);
  assert.equal(manual.tasks.at(-1)?.delayMilliseconds, 200);

  shouldThrow = true;
  assert.equal(manual.runNext(), true);
  const errorSnapshot = session.getSnapshot();
  assert.equal(errorSnapshot.interaction.phase, 'error');
  if (errorSnapshot.interaction.phase === 'error') {
    assert.match(errorSnapshot.interaction.message, /規則計算異常/);
  }
  assert.equal(manual.pendingCount(), 0);
});

test('建立合戰失敗時進入錯誤狀態而不中斷程式', () => {
  const { content, setup } = createStartingBattle();
  const baseEngine = createPracticeBattleEngine();
  const failingEngine: BattleEngine = {
    ...baseEngine,
    createBattle() {
      throw new Error('布陣配置不合法');
    },
  };

  const manual = createManualScheduler();
  const session = createBattleSession({
    battleEngine: failingEngine,
    content,
    setup,
    scheduler: manual.scheduler,
    onChange() {},
  });

  session.start();
  const snapshot = session.getSnapshot();
  assert.equal(snapshot.interaction.phase, 'error');
  if (snapshot.interaction.phase === 'error') {
    assert.match(snapshot.interaction.message, /布陣配置不合法/);
  }
});

test('取消選擇目標後清空可選目標清單並回到待命狀態', () => {
  const { content, setup } = createStartingBattle();
  const baseEngine = createPracticeBattleEngine();
  const trackedEngine: BattleEngine = {
    ...baseEngine,
    createBattle(battleSetup, battleContent): BattleState {
      const state = baseEngine.createBattle(battleSetup, battleContent);
      const firstAttacker = state.units.find((unit) => unit.side === 'attacker');
      assert.ok(firstAttacker);
      return { ...state, activeUnitId: firstAttacker.unitId };
    },
  };

  const manual = createManualScheduler();
  const session = createBattleSession({
    battleEngine: trackedEngine,
    content,
    setup,
    scheduler: manual.scheduler,
    onChange() {},
  });

  session.start();
  assert.equal(session.selectCommandKind('attack'), true);
  assert.equal(session.getSnapshot().interaction.phase, 'selecting-target');
  assert.ok(session.getSnapshot().targetOptions.size > 0);

  assert.equal(session.cancelSelection(), true);
  assert.equal(session.getSnapshot().interaction.phase, 'player-idle');
  assert.equal(session.getSnapshot().targetOptions.size, 0);
});

test('受擊回饋在最後一擊命中 900 毫秒後自動消失，且不阻擋下一次玩家操作', () => {
  const { content, setup } = createStartingBattle();
  const baseEngine = createPracticeBattleEngine();
  const trackedEngine: BattleEngine = {
    ...baseEngine,
    createBattle(battleSetup, battleContent): BattleState {
      const state = baseEngine.createBattle(battleSetup, battleContent);
      const attackerFront = state.units.find(
        (unit) => unit.side === 'attacker' && unit.characterId === 'kinoshita-hideyoshi',
      );
      assert.ok(attackerFront);
      const adjustedUnits = state.units.map((unit) => ({
        ...unit,
        nextActionAt:
          unit.unitId === attackerFront.unitId ? 5 : unit.side === 'attacker' ? 10 : 500,
      }));
      return { ...state, units: adjustedUnits, activeUnitId: attackerFront.unitId };
    },
  };

  const manual = createManualScheduler();
  const session = createBattleSession({
    battleEngine: trackedEngine,
    content,
    setup,
    scheduler: manual.scheduler,
    onChange() {},
  });

  session.start();
  const initialSnapshot = session.getSnapshot();
  assert.equal(initialSnapshot.feedbackItems.length, 0);

  assert.equal(session.selectCommandKind('attack'), true);
  const frontEnemy = initialSnapshot.state.units.find(
    (unit) => unit.side === 'defender' && unit.position.row === 'front',
  );
  assert.ok(frontEnemy);
  assert.equal(session.submitTarget(frontEnemy.unitId, initialSnapshot.turnSequence), true);

  const afterHit = session.getSnapshot();
  assert.equal(afterHit.interaction.phase, 'player-idle');
  assert.ok(
    afterHit.feedbackItems.some(
      (item) => item.unitId === frontEnemy.unitId && item.kind === 'damage' && item.text.startsWith('−'),
    ),
  );
  assert.ok(
    afterHit.feedbackItems.some(
      (item) => item.kind === 'counter' && item.text.startsWith('−'),
    ),
  );

  assert.equal(session.submitWait(afterHit.turnSequence), true);
  assert.equal(session.getSnapshot().feedbackItems.length, afterHit.feedbackItems.length);

  const lastImpact = Math.max(...afterHit.feedbackItems.map((item) => item.delayMilliseconds ?? 0));
  assert.ok(lastImpact > 0);
  manual.advanceBy(lastImpact + feedbackDurationMilliseconds - 1);
  assert.equal(session.getSnapshot().feedbackItems.length, afterHit.feedbackItems.length);

  manual.advanceBy(1);
  assert.equal(session.getSnapshot().feedbackItems.length, 0);
});

test('離開合戰時會取消尚未到期的受擊回饋計時器', () => {
  const { content, setup } = createStartingBattle();
  const baseEngine = createPracticeBattleEngine();
  const trackedEngine: BattleEngine = {
    ...baseEngine,
    createBattle(battleSetup, battleContent): BattleState {
      const state = baseEngine.createBattle(battleSetup, battleContent);
      const firstAttacker = state.units.find((unit) => unit.side === 'attacker');
      assert.ok(firstAttacker);
      const adjustedUnits = state.units.map((unit) => ({
        ...unit,
        nextActionAt: unit.side === 'attacker' ? 10 : 500,
      }));
      return { ...state, units: adjustedUnits, activeUnitId: firstAttacker.unitId };
    },
  };

  const manual = createManualScheduler();
  const session = createBattleSession({
    battleEngine: trackedEngine,
    content,
    setup,
    scheduler: manual.scheduler,
    onChange() {},
  });

  session.start();
  const snapshot = session.getSnapshot();
  assert.equal(session.selectCommandKind('attack'), true);
  const frontEnemy = snapshot.state.units.find(
    (unit) => unit.side === 'defender' && unit.position.row === 'front',
  );
  assert.ok(frontEnemy);
  assert.equal(session.submitTarget(frontEnemy.unitId, snapshot.turnSequence), true);
  assert.ok(manual.pendingCount() >= 1);

  session.dispose();
  assert.equal(manual.pendingCount(), 0);
});

test('玩家為防守方時操作防守部隊、不可撤退，並由敵方進攻部隊自動行動', () => {
  const { content, setup } = createStartingBattle();
  const baseEngine = createPracticeBattleEngine();
  let enemyChooseCount = 0;
  const trackedEngine: BattleEngine = {
    ...baseEngine,
    createBattle(battleSetup, battleContent): BattleState {
      const state = baseEngine.createBattle(battleSetup, battleContent);
      const firstDefender = state.units.find((unit) => unit.side === 'defender');
      assert.ok(firstDefender);
      const adjustedUnits = state.units.map((unit) => ({
        ...unit,
        nextActionAt: unit.unitId === firstDefender.unitId ? 5 : unit.side === 'attacker' ? 10 : 500,
      }));
      return { ...state, units: adjustedUnits, activeUnitId: firstDefender.unitId };
    },
    chooseCommand(state, battleContent) {
      enemyChooseCount += 1;
      return baseEngine.chooseCommand(state, battleContent);
    },
  };

  const manual = createManualScheduler();
  const session = createBattleSession({
    battleEngine: trackedEngine,
    content,
    setup,
    playerSide: 'defender',
    scheduler: manual.scheduler,
    onChange() {},
  });

  session.start();
  const initialSnapshot = session.getSnapshot();
  assert.equal(initialSnapshot.playerSide, 'defender');
  assert.equal(initialSnapshot.interaction.phase, 'player-idle');
  assert.equal(initialSnapshot.availableCommands.canRetreat, false);
  assert.equal(session.requestRetreat(), false);

  assert.equal(session.submitWait(initialSnapshot.turnSequence), true);
  assert.equal(session.getSnapshot().interaction.phase, 'enemy-waiting');
  assert.equal(manual.pendingCount(), 1);
  assert.equal(manual.runNext(), true);
  assert.equal(enemyChooseCount, 1);

  session.dispose();
});
