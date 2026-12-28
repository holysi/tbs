import assert from 'node:assert/strict';
import test from 'node:test';
import type { BattleCommand, BattleEngine } from '../../source/contracts/battle.ts';
import { duelEngine } from '../../source/rules/duel/duel-engine.ts';
import { createDungeonEngine } from '../../source/rules/dungeon/dungeon-engine.ts';
import { buildBattleSetup } from '../../source/game/formation-state.ts';
import { createBattleSession } from '../../source/game/battle-session.ts';
import { createDungeonSession } from '../../source/game/dungeon-session.ts';
import { resolvePracticeRoster } from '../../source/game/practice-roster.ts';
import { createFakeStrategyEngine } from './support/fake-strategy-engine.ts';
import { createPracticeBattleEngine } from './support/practice-battle-engine.ts';
import { loadSampleContent, readSamplePracticeRosterText } from './support/sample-content.ts';

function createTimers() {
  let nextHandle = 1;
  const tasks = new Map<number, { delay: number; callback: () => void }>();
  return {
    scheduler: {
      schedule(callback: () => void, delay: number): number {
        tasks.set(nextHandle, { delay, callback });
        nextHandle += 1;
        return nextHandle - 1;
      },
      cancel(handle: number): void {
        tasks.delete(handle);
      },
    },
    count: () => tasks.size,
    runShortest(): void {
      const [handle, task] = [...tasks].sort((left, right) => left[1].delay - right[1].delay)[0]!;
      tasks.delete(handle);
      task.callback();
    },
  };
}

test('分出勝負的一擊播完後才顯示合戰結果，等待時不接受操作', () => {
  const content = loadSampleContent();
  const formation = resolvePracticeRoster(readSamplePracticeRosterText(), content).formation;
  const baseEngine = createPracticeBattleEngine();
  const engine: BattleEngine = {
    ...baseEngine,
    createBattle(setup, battleContent) {
      const state = baseEngine.createBattle(setup, battleContent);
      return { ...state, activeUnitId: state.units.find((unit) => unit.side === 'attacker')!.unitId };
    },
    listCommands(state): BattleCommand[] {
      const target = state.units.find((unit) => unit.side === 'defender')!;
      return [{ kind: 'attack', targetUnitId: target.unitId }, { kind: 'wait' }];
    },
    applyCommand(state) {
      const source = state.units.find((unit) => unit.side === 'attacker')!;
      const target = state.units.find((unit) => unit.side === 'defender')!;
      return {
        state: { ...state, activeUnitId: null, outcome: { winner: 'attacker', reason: 'all-routed' } },
        events: [{
          kind: 'damage', sourceUnitId: source.unitId, targetUnitId: target.unitId, amount: 9,
          isCounter: false, isTrait: false, hasAdvantage: false, isCritical: false,
        }],
      };
    },
  };
  const timers = createTimers();
  const session = createBattleSession({
    battleEngine: engine, content, setup: buildBattleSetup(formation, content, 77),
    scheduler: timers.scheduler, onChange() {},
  });
  session.start();
  const before = session.getSnapshot();
  session.selectCommandKind('attack');
  const target = before.state.units.find((unit) => unit.side === 'defender')!;
  assert.equal(session.submitTarget(target.unitId, before.turnSequence), true);
  const during = session.getSnapshot();
  assert.equal(during.interaction.phase, 'busy');
  assert.equal(during.effectItems.length, 1);
  assert.equal(session.submitWait(during.turnSequence), false);
  timers.runShortest();
  assert.equal(session.getSnapshot().interaction.phase, 'ended');
  assert.equal(session.getSnapshot().effectItems.length, 0);
  assert.equal(timers.count(), 0);
});

test('個人戰最後一擊播完後才離開戰鬥畫面，倒下的敵人體力歸零', () => {
  const content = loadSampleContent();
  const strategyEngine = createFakeStrategyEngine();
  const baseState = strategyEngine.createCampaign(content, 11).state;
  const entered = strategyEngine.applyCommand(
    { ...baseState, knownDungeonIds: ['abandoned-mine'] },
    { kind: 'enter-dungeon', dungeonId: 'abandoned-mine', officerIds: ['oda-nobunaga'] },
    content,
  ).state;
  const setup = strategyEngine.createDungeonSetup(entered, content);
  for (const fighter of setup.fighters) fighter.attack = 9999;
  const timers = createTimers();
  const session = createDungeonSession({
    dungeonEngine: createDungeonEngine(duelEngine), duelEngine, content, setup,
    scheduler: timers.scheduler, onChange() {},
  });
  session.start();
  session.enterRoom(0, session.getSnapshot().turnSequence);
  assert.equal(session.getSnapshot().state.phase, 'duel');
  for (let step = 0; step < 200; step += 1) {
    const snapshot = session.getSnapshot();
    const enemies = snapshot.state.duel?.fighters.filter((entry) => entry.side === 'enemy') ?? [];
    if (enemies.every((entry) => entry.health === 0)) break;
    if (snapshot.interaction.phase === 'duel-player-idle') {
      session.selectDuelAttack();
      const target = enemies.find((entry) => entry.health > 0)!;
      session.submitDuelTarget(target.fighterId, snapshot.turnSequence);
    } else {
      timers.runShortest();
    }
  }
  const during = session.getSnapshot();
  assert.equal(during.interaction.phase, 'busy');
  assert.equal(during.state.phase, 'duel');
  assert.ok(during.effectItems.length > 0);
  for (let step = 0; step < 5 && session.getSnapshot().interaction.phase === 'busy'; step += 1) {
    timers.runShortest();
  }
  assert.equal(session.getSnapshot().state.phase, 'floor-cleared');
  assert.equal(session.getSnapshot().interaction.phase, 'floor-cleared');
  assert.equal(timers.count(), 0);
});
