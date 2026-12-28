import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BattleCommand, BattleEngine, BattleEvent } from '../../source/contracts/battle.ts';
import { createBattleSession, type BattleSession } from '../../source/game/battle-session.ts';
import { buildBattleSetup } from '../../source/game/formation-state.ts';
import { resolvePracticeRoster } from '../../source/game/practice-roster.ts';
import {
  fastTacticShowMilliseconds,
  normalTacticShowMilliseconds,
} from '../../source/game/tactic-show.ts';
import { scheduleHits } from '../../source/game/action-timing.ts';
import { describeUnitMotions } from '../../source/game/unit-motions.ts';
import { createPracticeBattleEngine } from './support/practice-battle-engine.ts';
import { loadSampleContent, readSamplePracticeRosterText } from './support/sample-content.ts';

type Task = { handle: number; delay: number; callback: () => void };

function startTacticBattle(): {
  session: BattleSession;
  sounds: string[];
  tasks: Task[];
  runShow(delay: number): void;
  useTactic(): void;
  countApplied(): number;
} {
  const content = loadSampleContent();
  const formation = resolvePracticeRoster(readSamplePracticeRosterText(), content).formation;
  const baseEngine = createPracticeBattleEngine();
  let applied = 0;
  let nextHandle = 1;
  const tasks: Task[] = [];
  const sounds: string[] = [];
  const engine: BattleEngine = {
    ...baseEngine,
    createBattle(setup, battleContent) {
      const state = baseEngine.createBattle(setup, battleContent);
      const active = state.units.find((unit) => unit.side === 'attacker')!;
      return { ...state, activeUnitId: active.unitId };
    },
    listCommands(state): BattleCommand[] {
      const target = state.units.find((unit) => unit.side === 'defender')!;
      return [{ kind: 'trait', targetUnitId: target.unitId }, { kind: 'wait' }];
    },
    applyCommand(state, _command, battleContent) {
      applied += 1;
      return baseEngine.applyCommand(state, { kind: 'wait' }, battleContent);
    },
  };
  const session = createBattleSession({
    battleEngine: engine,
    content,
    setup: buildBattleSetup(formation, content, 77),
    scheduler: {
      schedule(callback, delay) {
        tasks.push({ handle: nextHandle, delay, callback });
        nextHandle += 1;
        return nextHandle - 1;
      },
      cancel(handle) {
        const index = tasks.findIndex((task) => task.handle === handle);
        if (index >= 0) tasks.splice(index, 1);
      },
    },
    onChange() {},
    onSounds: (cues) => sounds.push(...cues.map((cue) => cue.sound)),
  });
  session.start();
  return {
    session,
    sounds,
    tasks,
    runShow(delay) {
      const index = tasks.findIndex((task) => task.delay === delay);
      assert.ok(index >= 0);
      tasks.splice(index, 1)[0]?.callback();
    },
    useTactic() {
      const { state, turnSequence } = session.getSnapshot();
      const target = state.units.find((unit) => unit.side === 'defender')!;
      assert.equal(session.selectCommandKind('trait'), true);
      assert.equal(session.submitTarget(target.unitId, turnSequence), true);
    },
    countApplied: () => applied,
  };
}

test('發動戰法先播放演出，播完才結算，期間不接受其他指令', () => {
  const battle = startTacticBattle();
  battle.useTactic();
  const snapshot = battle.session.getSnapshot();
  const active = snapshot.state.units.find((unit) => unit.unitId === snapshot.state.activeUnitId);
  assert.equal(snapshot.tacticShow?.unitName, active?.name);
  assert.ok(snapshot.tacticShow?.tacticName);
  assert.deepEqual(battle.sounds, ['tactic']);
  assert.equal(snapshot.interaction.phase, 'busy');
  assert.equal(battle.session.submitWait(snapshot.turnSequence), false);
  assert.equal(battle.countApplied(), 0);

  battle.runShow(normalTacticShowMilliseconds);
  assert.equal(battle.countApplied(), 1);
  assert.equal(battle.session.getSnapshot().tacticShow, null);
});

test('按下演出可略過，而且只結算一次', () => {
  const battle = startTacticBattle();
  battle.useTactic();
  battle.session.skipTacticShow();
  battle.session.skipTacticShow();
  assert.equal(battle.countApplied(), 1);
  assert.equal(battle.tasks.some((task) => task.delay === normalTacticShowMilliseconds), false);
});

test('加速時演出縮短，演出途中離開合戰不會再結算', () => {
  const battle = startTacticBattle();
  battle.session.toggleEnemySpeed();
  battle.useTactic();
  assert.equal(battle.session.getSnapshot().tacticShow?.durationMilliseconds, fastTacticShowMilliseconds);
  battle.session.dispose();
  battle.session.skipTacticShow();
  assert.equal(battle.tasks.length, 0);
  assert.equal(battle.countApplied(), 0);
});

test('標準演出為一秒，加速時更短', () => {
  assert.equal(normalTacticShowMilliseconds, 1000);
  assert.ok(fastTacticShowMilliseconds < normalTacticShowMilliseconds);
});

test('攻擊方前衝、受擊方抖動，全體攻擊只前衝一次，反擊接在後面', () => {
  const damage = {
    kind: 'damage', sourceUnitId: '甲', targetUnitId: '乙', amount: 1,
    isCounter: false, isTrait: true, hasAdvantage: false, isCritical: false,
  } as const;
  const events: BattleEvent[] = [
    damage,
    { ...damage, targetUnitId: '丙', isCritical: true },
    { kind: 'missed', sourceUnitId: '乙', targetUnitId: '甲', isCounter: true, isTrait: false },
    { kind: 'guard-prepared', sourceUnitId: '丁', targetUnitId: '甲' },
    { kind: 'waited', sourceUnitId: '甲' },
  ];
  const base = { effect: 'slash', isCritical: false, isMissed: false, isCounter: false } as const;
  const hits = scheduleHits([
    { ...base, targetId: '乙' },
    { ...base, targetId: '丙' },
    { ...base, targetId: '甲', isMissed: true, isCounter: true },
  ], { slash: [0.37] });
  const motions = describeUnitMotions(events, hits, 4);
  assert.deepEqual(
    motions.map((item) => [item.id, item.unitId, item.kind]),
    [
      [4, '甲', 'lunge'], [5, '乙', 'shake'], [6, '丙', 'heavy-shake'],
      [7, '乙', 'lunge'], [8, '甲', 'dodge'], [9, '丁', 'empower'],
    ],
  );
  assert.equal(motions[1]!.delayMilliseconds, 370);
  assert.equal(motions[2]!.delayMilliseconds, 370);
  assert.ok(motions[3]!.delayMilliseconds > motions[1]!.delayMilliseconds);
});
