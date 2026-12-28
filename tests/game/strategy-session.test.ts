import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { StrategyEngine } from '../../source/contracts/strategy.ts';
import { createFakeDuelEngine } from './support/fake-duel-engine.ts';
import { createFakeDungeonEngine } from './support/fake-dungeon-engine.ts';
import { getCurrentStoryView } from '../../source/game/story-queue.ts';
import { createStrategySession } from '../../source/game/strategy-session.ts';
import { createFakeSaveStore } from './support/fake-save-store.ts';
import { createFakeStrategyEngine } from './support/fake-strategy-engine.ts';
import { createPracticeBattleEngine } from './support/practice-battle-engine.ts';
import { loadSampleContent } from './support/sample-content.ts';

test('新局進入第 1 回合自動存檔並排入開局對話，自動存檔失敗時顯示原因但遊戲繼續', () => {
  const content = loadSampleContent();
  const strategyEngine = createFakeStrategyEngine();
  const saveController = createFakeSaveStore({
    failAutomaticSaveReason: '瀏覽器儲存空間已滿',
  });

  const session = createStrategySession({
    strategyEngine,
    saveStore: saveController.store,
    content,
    onChange() {},
  });

  session.startNewCampaign(42);
  const snapshot = session.getSnapshot();
  assert.equal(snapshot.state.turn, 1);
  assert.equal(snapshot.state.phase, 'player-actions');
  assert.equal(saveController.getSaveCallCount('automatic'), 1);
  assert.match(snapshot.noticeMessage ?? '', /自動存檔失敗.*儲存空間已滿/);
  assert.ok(snapshot.dialogueQueue.segments.length >= 1);
});

test('連續點擊同一序號指令只會送出一次給戰略規則', () => {
  const content = loadSampleContent();
  const baseEngine = createFakeStrategyEngine();
  let applyCount = 0;
  const trackedEngine: StrategyEngine = {
    ...baseEngine,
    applyCommand(state, command, gameContent) {
      applyCount += 1;
      return baseEngine.applyCommand(state, command, gameContent);
    },
  };
  const saveController = createFakeSaveStore();

  const session = createStrategySession({
    strategyEngine: trackedEngine,
    saveStore: saveController.store,
    content,
    onChange() {},
  });

  session.startNewCampaign(101);
  const snapshot = session.getSnapshot();
  const sequence = snapshot.commandSequence;

  const first = session.submitCommand(
    { kind: 'construct', officerId: 'kinoshita-hideyoshi' },
    sequence,
  );
  const second = session.submitCommand(
    { kind: 'construct', officerId: 'kinoshita-hideyoshi' },
    sequence,
  );

  assert.equal(first, true);
  assert.equal(second, false);
  assert.equal(applyCount, 1);
  assert.equal(session.getSnapshot().state.actionPoints, 3);
});

test('合戰返回地圖時 finishBattle 只會被呼叫一次，且防守戰後繼續後續敵方行動並顯示摘要', () => {
  const content = loadSampleContent();
  const baseEngine = createFakeStrategyEngine({
    enemyAttackOnEndTurn: true,
    secondEnemyAttackAfterDefense: false,
  });
  let finishCount = 0;
  const trackedEngine: StrategyEngine = {
    ...baseEngine,
    finishBattle(state, battle, gameContent) {
      finishCount += 1;
      return baseEngine.finishBattle(state, battle, gameContent);
    },
  };
  const saveController = createFakeSaveStore();
  const battleEngine = createPracticeBattleEngine();

  const session = createStrategySession({
    strategyEngine: trackedEngine,
    saveStore: saveController.store,
    content,
    onChange() {},
  });

  session.startNewCampaign(77);
  session.skipDialogue();

  const turnOneSequence = session.getSnapshot().commandSequence;
  assert.equal(session.submitCommand({ kind: 'end-turn' }, turnOneSequence), true);
  const choosingSnapshot = session.getSnapshot();
  assert.equal(choosingSnapshot.state.phase, 'choosing-defenders');
  assert.equal(choosingSnapshot.state.pendingBattle?.playerSide, 'defender');

  const chooseSequence = choosingSnapshot.commandSequence;
  assert.equal(
    session.submitCommand({ kind: 'choose-defenders', officerIds: ['oda-nobunaga', 'kinoshita-hideyoshi'] }, chooseSequence),
    true,
  );

  const battlePhaseSnapshot = session.getSnapshot();
  assert.equal(battlePhaseSnapshot.state.phase, 'battle');
  const placements = trackedEngine.suggestPlacements(battlePhaseSnapshot.state, 'defender', content);
  const battleSetup = trackedEngine.createBattleSetup(battlePhaseSnapshot.state, placements, content);
  const battleState = battleEngine.createBattle(battleSetup, content);
  const endedBattle = {
    ...battleState,
    activeUnitId: null,
    outcome: { winner: 'defender' as const, reason: 'all-routed' as const },
  };

  const firstFinish = session.completeBattle(endedBattle, battlePhaseSnapshot.battleSequence);
  const secondFinish = session.completeBattle(endedBattle, battlePhaseSnapshot.battleSequence);

  assert.equal(firstFinish, true);
  assert.equal(secondFinish, false);
  assert.equal(finishCount, 1);

  const afterDefense = session.getSnapshot();
  assert.equal(afterDefense.state.turn, 2);
  assert.equal(afterDefense.state.phase, 'player-actions');
  assert.equal(saveController.getSaveCallCount('automatic'), 2);
  assert.ok(afterDefense.enemySummaryLines.length >= 2);
});

test('規則發生錯誤時顯示說明並保留目前狀態，不讓狀態清空', () => {
  const content = loadSampleContent();
  const baseEngine = createFakeStrategyEngine();
  const failingEngine: StrategyEngine = {
    ...baseEngine,
    applyCommand() {
      throw new Error('規則處理發生例外');
    },
  };
  const saveController = createFakeSaveStore();

  const session = createStrategySession({
    strategyEngine: failingEngine,
    saveStore: saveController.store,
    content,
    onChange() {},
  });

  session.startNewCampaign(15);
  const before = session.getSnapshot();
  const applied = session.submitCommand(
    { kind: 'construct', officerId: 'kinoshita-hideyoshi' },
    before.commandSequence,
  );

  assert.equal(applied, false);
  const after = session.getSnapshot();
  assert.equal(after.state.turn, before.state.turn);
  assert.equal(after.state.actionPoints, before.state.actionPoints);
  assert.match(after.errorMessage ?? '', /規則處理發生例外/);
});

test('迷宮結束返回地圖時 finishDungeon 只會被呼叫一次', () => {
  const content = loadSampleContent();
  const baseEngine = createFakeStrategyEngine();
  let finishDungeonCount = 0;
  const trackedEngine: StrategyEngine = {
    ...baseEngine,
    finishDungeon(state, run, gameContent) {
      finishDungeonCount += 1;
      return baseEngine.finishDungeon(state, run, gameContent);
    },
  };
  const saveController = createFakeSaveStore();
  const duelEngine = createFakeDuelEngine();
  const dungeonEngine = createFakeDungeonEngine(duelEngine);

  const session = createStrategySession({
    strategyEngine: trackedEngine,
    saveStore: saveController.store,
    content,
    onChange() {},
  });

  const initial = trackedEngine.createCampaign(content, 21).state;
  session.loadCampaignState({ ...initial, knownDungeonIds: ['abandoned-mine'] }, null);

  const enterSequence = session.getSnapshot().commandSequence;
  assert.equal(
    session.submitCommand(
      { kind: 'enter-dungeon', dungeonId: 'abandoned-mine', officerIds: ['oda-nobunaga'] },
      enterSequence,
    ),
    true,
  );

  const inDungeonSnapshot = session.getSnapshot();
  assert.equal(inDungeonSnapshot.state.phase, 'dungeon');

  const setup = trackedEngine.createDungeonSetup(inDungeonSnapshot.state, content);
  const started = dungeonEngine.startRun(setup, content);
  const afterTreasure = dungeonEngine.applyCommand(started, { kind: 'enter-room', roomIndex: 1 }, content).state;
  const finishedRun = dungeonEngine.applyCommand(afterTreasure, { kind: 'leave' }, content).state;

  const first = session.completeDungeon(finishedRun, inDungeonSnapshot.dungeonSequence);
  const second = session.completeDungeon(finishedRun, inDungeonSnapshot.dungeonSequence);

  assert.equal(first, true);
  assert.equal(second, false);
  assert.equal(finishDungeonCount, 1);
  assert.equal(session.getSnapshot().state.phase, 'player-actions');
});

test('選擇劇情選項後立即呼叫 record-choice 並播放該選項對話，且不跳過後續圖片與獎勵', () => {
  const content = loadSampleContent();
  const baseEngine = createFakeStrategyEngine();
  const recordedChoices: Array<{ eventId: string; choiceId: string }> = [];
  const customEngine: StrategyEngine = {
    ...baseEngine,
    applyCommand(state, command, gameContent) {
      if (command.kind === 'interact') {
        const step = baseEngine.applyCommand(state, command, gameContent);
        return {
          state: step.state,
          events: [
            ...step.events,
            { kind: 'story-started', eventId: 'nobunaga-acquaintance', name: '相識：市集' },
            {
              kind: 'choice-offered',
              eventId: 'nobunaga-acquaintance',
              prompt: '你的回答是？',
              choices: [
                {
                  id: 'open-roads',
                  text: '廢了關所',
                  lines: [
                    { characterId: 'oda-nobunaga', speakerName: '織田信長', text: '很好，就這麼辦。' },
                  ],
                },
              ],
            },
            { kind: 'picture-unlocked', pictureId: 'nobunaga-market' },
            { kind: 'ability-raised', officerId: 'oda-nobunaga', ability: 'intellect', amount: 1 },
          ],
        };
      }
      if (command.kind === 'record-choice') {
        recordedChoices.push({ eventId: command.eventId, choiceId: command.choiceId });
      }
      return baseEngine.applyCommand(state, command, gameContent);
    },
  };
  const saveController = createFakeSaveStore();

  const session = createStrategySession({
    strategyEngine: customEngine,
    saveStore: saveController.store,
    content,
    onChange() {},
  });

  session.startNewCampaign(33);
  session.skipDialogue();

  const sequence = session.getSnapshot().commandSequence;
  assert.equal(session.submitCommand({ kind: 'interact', officerId: 'oda-nobunaga' }, sequence), true);

  const atChoice = getCurrentStoryView(session.getSnapshot().storyQueue);
  assert.ok(atChoice !== null && atChoice.kind === 'choice');

  session.skipDialogue();
  assert.equal(getCurrentStoryView(session.getSnapshot().storyQueue)?.kind, 'choice');

  const choiceSequence = session.getSnapshot().commandSequence;
  assert.equal(session.selectStoryChoice('nobunaga-acquaintance', 'open-roads', choiceSequence), true);
  assert.deepEqual(recordedChoices, [{ eventId: 'nobunaga-acquaintance', choiceId: 'open-roads' }]);

  const replyView = getCurrentStoryView(session.getSnapshot().storyQueue);
  assert.ok(replyView !== null && replyView.kind === 'dialogue');
  assert.equal(replyView.line.text, '很好，就這麼辦。');

  session.advanceStory();
  assert.equal(getCurrentStoryView(session.getSnapshot().storyQueue)?.kind, 'picture');

  session.advanceStory();
  assert.equal(getCurrentStoryView(session.getSnapshot().storyQueue)?.kind, 'reward');

  session.advanceStory();
  assert.equal(getCurrentStoryView(session.getSnapshot().storyQueue), null);
});
