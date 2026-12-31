import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { DungeonRunState } from '../../source/contracts/adventure.ts';
import type { GameContent } from '../../source/contracts/content.ts';
import { neutralWording } from '../../source/content/wording.ts';
import { extractBattleFeedback } from '../../source/game/battle-feedback.ts';
import {
  buildUnitDisplay,
  formatBattleEvent,
  getSurnameInitial,
} from '../../source/game/battle-formatters.ts';
import { createBattleSession } from '../../source/game/battle-session.ts';
import { createBattleStage } from '../../source/game/battle-stage.ts';
import { extractDuelFeedback } from '../../source/game/duel-feedback.ts';
import {
  buildDungeonResultSummary,
  describeDefeatedEnemies,
  formatDuelEvent,
  formatDungeonEvent,
  summarizeDuelCommands,
} from '../../source/game/duel-formatters.ts';
import { createDungeonSession } from '../../source/game/dungeon-session.ts';
import { buildBattleSetup } from '../../source/game/formation-state.ts';
import { resolvePracticeRoster } from '../../source/game/practice-roster.ts';
import { renderBattleScreen } from '../../source/game/render-battle-screen.ts';
import { renderDuelScreen } from '../../source/game/render-duel-screen.ts';
import { renderDungeonScreen } from '../../source/game/render-dungeon-screen.ts';
import { renderFormationScreen } from '../../source/game/render-formation-screen.ts';
import { battleEngine } from '../../source/rules/battle/battle-engine.ts';
import { duelEngine } from '../../source/rules/duel/duel-engine.ts';
import { createDungeonEngine } from '../../source/rules/dungeon/dungeon-engine.ts';
import { createStrategyEngine } from '../../source/rules/strategy/strategy-engine.ts';
import { installFakeDom, type FakeElement } from '../support/fake-dom.ts';
import { loadSampleContent, readSamplePracticeRosterText } from './support/sample-content.ts';

const forbiddenEraPattern = /合戰|式神|結界|傷藥|武將|戰法|護衛|布陣|陣勢/;

function createRewrittenWording(): Record<string, string> {
  const rewritten: Record<string, string> = {};
  for (const [key, value] of Object.entries(neutralWording)) {
    rewritten[key] = value
      .replaceAll('戰鬥', '會戰')
      .replaceAll('角色', '騎士')
      .replaceAll('編隊', '陣列')
      .replaceAll('回復道具', '靈藥')
      .replaceAll('特性', '戰技')
      .replaceAll('保護', '庇護');
  }
  rewritten['battle-divider-crest'] = '鋒';
  rewritten['formation-divider-crest'] = '盾';
  rewritten['portrait-fallback'] = '騎';
  return rewritten;
}

function createMedievalContent(wording: Record<string, string>): GameContent {
  const base = loadSampleContent();
  return {
    ...base,
    name: '圓桌騎士錄',
    wording,
    troopTypes: base.troopTypes.map((troop) => {
      if (troop.trait.kind === 'guard-ally') {
        return { ...troop, name: '重裝步兵', trait: { ...troop.trait, name: '盾牆' } };
      }
      if (troop.trait.kind === 'shield-ally') {
        return { ...troop, name: '聖職者', trait: { ...troop.trait, name: '聖盾' } };
      }
      return troop;
    }),
    adventure: {
      ...base.adventure!,
      items: base.adventure!.items.map((item) =>
        item.effect.kind === 'heal-in-duel' ? { ...item, name: '治療藥水' } : item,
      ),
      personalSkills: base.adventure!.personalSkills.map((skill) => {
        if (skill.id === 'bellflower-barrier') return { ...skill, name: '聖光庇護' };
        if (skill.id === 'spirit-flame') return { ...skill, name: '聖火之舞' };
        return skill;
      }),
    },
  };
}

function collectDomTexts(root: FakeElement): string[] {
  const texts: string[] = [];
  const visit = (element: FakeElement): void => {
    const label = element.getAttribute('aria-label');
    if (label !== null && label.trim() !== '') texts.push(label);
    if (element.children.length === 0 && element.textContent.trim() !== '') {
      texts.push(element.textContent);
    }
    for (const child of element.children) visit(child);
  };
  visit(root);
  return texts;
}

function attachStyleSetProperty(dom: ReturnType<typeof installFakeDom>): void {
  const originalCreateElement = dom.document.createElement.bind(dom.document);
  dom.document.createElement = (tagName: string): FakeElement => {
    const created = originalCreateElement(tagName);
    Object.defineProperty(created.style, 'setProperty', {
      value: (property: string, value: string) => {
        created.style[property] = value;
      },
      enumerable: false,
      configurable: true,
    });
    return created;
  };
}

function collectAllOutputs(content: GameContent): {
  texts: string[];
  crests: string[];
  fallbackInitial: string;
} {
  const dom = installFakeDom();
  attachStyleSetProperty(dom);
  const texts: string[] = [];
  const crests: string[] = [];
  const fallbackInitial = getSurnameInitial('', content);
  try {
    const roster = resolvePracticeRoster(readSamplePracticeRosterText(), content);
    const formation = roster.formation;

    renderFormationScreen(dom.root as unknown as HTMLElement, {
      content,
      contentAddress: '/content/medieval',
      formation,
      problems: [],
      problemsExpanded: false,
      errorMessage: null,
      onToggleProblems() {},
      onClickPlayerSlot() {},
      onResetFormation() {},
      onStartBattle() {},
    });
    texts.push(...collectDomTexts(dom.root));
    const formationCrest = dom.root.querySelector('.divider-crest');
    if (formationCrest !== null) crests.push(formationCrest.textContent);

    renderFormationScreen(dom.root as unknown as HTMLElement, {
      content,
      contentAddress: '/content/medieval',
      formation: { ...formation, selectedUnitId: formation.attacker[0]!.unitId },
      problems: [],
      problemsExpanded: false,
      errorMessage: null,
      onToggleProblems() {},
      onClickPlayerSlot() {},
      onResetFormation() {},
      onStartBattle() {},
    });
    texts.push(...collectDomTexts(dom.root));

    const stage = createBattleStage({
      gameArea: dom.root as unknown as HTMLElement,
      content,
      contentAddress: '/content/medieval',
      battleEngine,
      scheduler: { schedule: () => 1, cancel() {} },
      preferences: { enemyDelayMilliseconds: 600, problems: [], areProblemsExpanded: false },
      onSounds: undefined,
      mode: 'practice',
      onReturnToTitle() {},
    });
    stage.open({
      formation,
      playerSide: 'attacker',
      formationTitle: '圓桌騎士錄｜行軍整隊',
      battleTitle: '圓桌騎士錄｜王城攻防',
      createSetup() {
        throw new Error('');
      },
    });
    const startButton = dom.root.querySelector('button[data-focus-key="start-battle"]');
    assert.ok(startButton !== null);
    startButton.click();
    texts.push(...collectDomTexts(dom.root));
    stage.close();

    try {
      buildBattleSetup(
        {
          attacker: [
            {
              unitId: 'missing',
              characterId: 'missing-hero',
              troops: 500,
              position: { row: 'front', column: 0 },
            },
          ],
          defender: [],
          selectedUnitId: null,
        },
        content,
        1,
      );
    } catch (error) {
      if (error instanceof Error) texts.push(error.message);
    }

    const setup = buildBattleSetup(formation, content, 123);
    const battleState = battleEngine.createBattle(setup, content);
    const hideyoshi = battleState.units.find((unit) => unit.characterId === 'kinoshita-hideyoshi')!;
    const nobunaga = battleState.units.find((unit) => unit.characterId === 'oda-nobunaga')!;
    const mitsuhide = battleState.units.find((unit) => unit.characterId === 'akechi-mitsuhide')!;
    const decoratedUnits = battleState.units.map((unit) =>
      unit.unitId === nobunaga.unitId
        ? { ...unit, guardedByUnitId: hideyoshi.unitId, isShielded: true }
        : unit,
    );
    const decoratedState = { ...battleState, units: decoratedUnits };

    texts.push(
      formatBattleEvent(
        { kind: 'guard-prepared', sourceUnitId: hideyoshi.unitId, targetUnitId: nobunaga.unitId },
        decoratedUnits,
        content,
      ),
      formatBattleEvent(
        { kind: 'shield-prepared', sourceUnitId: mitsuhide.unitId, targetUnitId: nobunaga.unitId },
        decoratedUnits,
        content,
      ),
      formatBattleEvent(
        { kind: 'shield-triggered', targetUnitId: nobunaga.unitId },
        decoratedUnits,
        content,
      ),
      formatBattleEvent({ kind: 'waited', sourceUnitId: hideyoshi.unitId }, decoratedUnits, content),
      formatBattleEvent(
        { kind: 'battle-ended', outcome: { winner: 'attacker', reason: 'all-routed' } },
        decoratedUnits,
        content,
      ),
      ...extractBattleFeedback(
        [{ kind: 'guard-triggered', sourceUnitId: hideyoshi.unitId, targetUnitId: nobunaga.unitId }],
        content,
        1,
        decoratedUnits,
      ).map((item) => item.text),
    );
    const unitDisplay = buildUnitDisplay(
      decoratedUnits.find((unit) => unit.unitId === nobunaga.unitId)!,
      decoratedUnits,
      nobunaga.unitId,
      content,
      '/content/medieval',
    );
    if (unitDisplay.guardText !== null) texts.push(unitDisplay.guardText);
    if (unitDisplay.shieldText !== null) texts.push(unitDisplay.shieldText);

    const baseBattleSnapshot = {
      battleId: 1,
      playerSide: 'attacker' as const,
      state: decoratedState,
      interaction: { phase: 'player-idle' as const },
      turnSequence: 1,
      turnOrder: [],
      availableCommands: {
        canAttack: true,
        canTrait: true,
        canWait: true,
        canRetreat: true,
        traitLabel: '齊射',
        traitDescription: '',
        traitStatusText: '',
      },
      targetOptions: new Map(),
      logEntries: [],
      feedbackItems: [],
      effectItems: [],
      motionItems: [],
      tacticShow: {
        id: 1,
        unitName: nobunaga.name,
        tacticName: '齊射',
        portrait: null,
        side: 'attacker' as const,
        durationMilliseconds: 900,
      },
      enemyDelayMilliseconds: 600,
    };

    renderBattleScreen(dom.root as unknown as HTMLElement, {
      content,
      contentAddress: '/content/medieval',
      snapshot: baseBattleSnapshot,
      mode: 'practice',
      problems: [],
      problemsExpanded: false,
      onToggleProblems() {},
      onToggleEnemySpeed() {},
      onSelectCommandKind() {},
      onCancelSelection() {},
      onSubmitTarget() {},
      onSubmitWait() {},
      onRequestRetreat() {},
      onCancelRetreat() {},
      onConfirmRetreat() {},
      onSkipTacticShow() {},
      onReturnToFormation() {},
    });
    texts.push(...collectDomTexts(dom.root));
    const battleCrest = dom.root.querySelector('.divider-crest');
    if (battleCrest !== null) crests.push(battleCrest.textContent);

    renderBattleScreen(dom.root as unknown as HTMLElement, {
      content,
      contentAddress: '/content/medieval',
      snapshot: {
        ...baseBattleSnapshot,
        battleId: 2,
        state: { ...decoratedState, activeUnitId: null },
        interaction: { phase: 'enemy-waiting' },
      },
      mode: 'practice',
      problems: [],
      problemsExpanded: false,
      onToggleProblems() {},
      onToggleEnemySpeed() {},
      onSelectCommandKind() {},
      onCancelSelection() {},
      onSubmitTarget() {},
      onSubmitWait() {},
      onRequestRetreat() {},
      onCancelRetreat() {},
      onConfirmRetreat() {},
      onSkipTacticShow() {},
      onReturnToFormation() {},
    });
    texts.push(...collectDomTexts(dom.root));

    renderBattleScreen(dom.root as unknown as HTMLElement, {
      content,
      contentAddress: '/content/medieval',
      snapshot: {
        ...baseBattleSnapshot,
        battleId: 3,
        interaction: { phase: 'ended' },
        state: { ...decoratedState, outcome: { winner: 'attacker', reason: 'all-routed' } },
      },
      mode: 'practice',
      problems: [],
      problemsExpanded: false,
      onToggleProblems() {},
      onToggleEnemySpeed() {},
      onSelectCommandKind() {},
      onCancelSelection() {},
      onSubmitTarget() {},
      onSubmitWait() {},
      onRequestRetreat() {},
      onCancelRetreat() {},
      onConfirmRetreat() {},
      onSkipTacticShow() {},
      onRematch() {},
      onReturnToFormation() {},
    });
    texts.push(...collectDomTexts(dom.root));

    renderBattleScreen(dom.root as unknown as HTMLElement, {
      content,
      contentAddress: '/content/medieval',
      snapshot: {
        ...baseBattleSnapshot,
        battleId: 4,
        interaction: { phase: 'ended' },
        state: { ...decoratedState, outcome: null },
      },
      mode: 'practice',
      problems: [],
      problemsExpanded: false,
      onToggleProblems() {},
      onToggleEnemySpeed() {},
      onSelectCommandKind() {},
      onCancelSelection() {},
      onSubmitTarget() {},
      onSubmitWait() {},
      onRequestRetreat() {},
      onCancelRetreat() {},
      onConfirmRetreat() {},
      onSkipTacticShow() {},
      onReturnToFormation() {},
    });
    texts.push(...collectDomTexts(dom.root));

    const failingSession = createBattleSession({
      battleEngine,
      content,
      setup: { seed: 1, attacker: [], defender: [] },
      scheduler: { schedule: () => 1, cancel() {} },
      onChange() {},
    });
    failingSession.start();
    const errorSnapshot = failingSession.getSnapshot();
    failingSession.dispose();

    renderBattleScreen(dom.root as unknown as HTMLElement, {
      content,
      contentAddress: '/content/medieval',
      snapshot: errorSnapshot,
      mode: 'campaign',
      problems: [],
      problemsExpanded: false,
      onToggleProblems() {},
      onToggleEnemySpeed() {},
      onSelectCommandKind() {},
      onCancelSelection() {},
      onSubmitTarget() {},
      onSubmitWait() {},
      onRequestRetreat() {},
      onCancelRetreat() {},
      onConfirmRetreat() {},
      onSkipTacticShow() {},
      onReturnToFormation() {},
    });
    texts.push(...collectDomTexts(dom.root));

    renderBattleScreen(dom.root as unknown as HTMLElement, {
      content,
      contentAddress: '/content/medieval',
      snapshot: errorSnapshot,
      mode: 'practice',
      problems: [],
      problemsExpanded: false,
      onToggleProblems() {},
      onToggleEnemySpeed() {},
      onSelectCommandKind() {},
      onCancelSelection() {},
      onSubmitTarget() {},
      onSubmitWait() {},
      onRequestRetreat() {},
      onCancelRetreat() {},
      onConfirmRetreat() {},
      onSkipTacticShow() {},
      onReturnToFormation() {},
    });
    texts.push(...collectDomTexts(dom.root));

    const strategyEngine = createStrategyEngine(battleEngine);
    const dungeonEngine = createDungeonEngine(duelEngine);
    const baseStrategy = strategyEngine.createCampaign(content, 11).state;
    const enteredStrategy = strategyEngine.applyCommand(
      { ...baseStrategy, knownDungeonIds: ['abandoned-mine'], inventory: [] },
      { kind: 'enter-dungeon', dungeonId: 'abandoned-mine', officerIds: ['oda-nobunaga'] },
      content,
    ).state;
    const dungeonSetup = strategyEngine.createDungeonSetup(enteredStrategy, content);
    const dungeonSession = createDungeonSession({
      dungeonEngine,
      duelEngine,
      content,
      setup: dungeonSetup,
      scheduler: { schedule: () => 1, cancel() {} },
      onChange() {},
    });
    dungeonSession.start();
    const choosingSnapshot = dungeonSession.getSnapshot();
    renderDungeonScreen(dom.root as unknown as HTMLElement, {
      content,
      contentAddress: '/content/medieval',
      strategyState: enteredStrategy,
      snapshot: choosingSnapshot,
      problems: [],
      problemsExpanded: false,
      onToggleProblems() {},
      onToggleEnemySpeed() {},
      onEnterRoom() {},
      onGoDeeper() {},
      onLeaveDungeon() {},
      onReturnToMap() {},
    });
    texts.push(...collectDomTexts(dom.root));

    const floorClearedSnapshot = {
      ...choosingSnapshot,
      state: { ...choosingSnapshot.state, phase: 'floor-cleared' as const },
      interaction: { phase: 'floor-cleared' as const },
    };
    renderDungeonScreen(dom.root as unknown as HTMLElement, {
      content,
      contentAddress: '/content/medieval',
      strategyState: enteredStrategy,
      snapshot: floorClearedSnapshot,
      problems: [],
      problemsExpanded: false,
      onToggleProblems() {},
      onToggleEnemySpeed() {},
      onEnterRoom() {},
      onGoDeeper() {},
      onLeaveDungeon() {},
      onReturnToMap() {},
    });
    texts.push(...collectDomTexts(dom.root));

    dungeonSession.enterRoom(0, choosingSnapshot.turnSequence);
    const duelSnapshot = dungeonSession.getSnapshot();
    const duel = duelSnapshot.state.duel!;
    const playerFighter = duel.fighters.find((entry) => entry.side === 'player')!;
    const duelWithProtectedAndNoSkills = {
      ...duel,
      activeFighterId: playerFighter.fighterId,
      fighters: duel.fighters.map((fighter) =>
        fighter.fighterId === playerFighter.fighterId
          ? { ...fighter, isProtected: true, skills: [] }
          : fighter,
      ),
    };
    const duelCommands = duelEngine.listCommands(duelWithProtectedAndNoSkills, content);
    const commandSummary = summarizeDuelCommands(
      duelWithProtectedAndNoSkills,
      duelCommands,
      content,
      duelEngine,
    );
    renderDuelScreen(dom.root as unknown as HTMLElement, {
      content,
      contentAddress: '/content/medieval',
      snapshot: {
        ...duelSnapshot,
        state: { ...duelSnapshot.state, duel: duelWithProtectedAndNoSkills },
        interaction: { phase: 'duel-player-idle' },
        duelCommands: commandSummary,
      },
      problems: [],
      problemsExpanded: false,
      onToggleProblems() {},
      onToggleEnemySpeed() {},
      onSelectAttack() {},
      onSelectSkill() {},
      onSelectDefend() {},
      onSelectItem() {},
      onCancelSelection() {},
      onSubmitTarget() {},
    });
    texts.push(...collectDomTexts(dom.root));

    texts.push(
      formatDuelEvent(
        { kind: 'party-protected', sourceId: playerFighter.fighterId, skillName: '聖光庇護' },
        duel.fighters,
        content,
      ),
      ...extractDuelFeedback(
        [{ kind: 'party-protected', sourceId: playerFighter.fighterId, skillName: '聖光庇護' }],
        content,
      ).map((item) => item.text),
      formatDungeonEvent({ kind: 'party-rested', healShare: 0.3 }, choosingSnapshot.state, content),
      describeDefeatedEnemies(2, 40, content),
    );

    const firstClearRun: DungeonRunState = {
      ...choosingSnapshot.state,
      phase: 'finished',
      result: 'cleared',
      defeatedEnemyIds: ['mine-bandit'],
    };
    const defeatedRun: DungeonRunState = {
      ...choosingSnapshot.state,
      phase: 'finished',
      result: 'defeated',
      defeatedEnemyIds: ['mine-bandit'],
    };
    texts.push(
      buildDungeonResultSummary(firstClearRun, enteredStrategy, content).subtitle,
      buildDungeonResultSummary(defeatedRun, enteredStrategy, content).subtitle,
    );
    renderDungeonScreen(dom.root as unknown as HTMLElement, {
      content,
      contentAddress: '/content/medieval',
      strategyState: enteredStrategy,
      snapshot: { ...choosingSnapshot, state: firstClearRun, interaction: { phase: 'finished' } },
      problems: [],
      problemsExpanded: false,
      onToggleProblems() {},
      onToggleEnemySpeed() {},
      onEnterRoom() {},
      onGoDeeper() {},
      onLeaveDungeon() {},
      onReturnToMap() {},
    });
    texts.push(...collectDomTexts(dom.root));

    dungeonSession.dispose();
  } finally {
    dom.restore();
  }
  return { texts, crests, fallbackInitial };
}

test('全部改寫用語檔與內容名稱後，三種戰鬥畫面不含時代用語且顯示改寫內容', () => {
  const medieval = createMedievalContent(createRewrittenWording());
  const { texts, crests, fallbackInitial } = collectAllOutputs(medieval);
  const violations = texts.filter((text) => forbiddenEraPattern.test(text));
  assert.deepEqual(violations, []);
  assert.deepEqual(crests, ['盾', '鋒']);
  assert.equal(fallbackInitial, '騎');
  assert.ok(texts.some((text) => text.includes('會戰')));
  assert.ok(texts.some((text) => text.includes('騎士')));
  assert.ok(texts.some((text) => text.includes('盾牆')));
  assert.ok(texts.some((text) => text.includes('治療藥水')));
  assert.ok(texts.some((text) => text.includes('戰技')));
});

test('缺少用語檔改用中性文字時，三種戰鬥畫面也不含時代用語', () => {
  const neutral = createMedievalContent({});
  const { texts, crests, fallbackInitial } = collectAllOutputs(neutral);
  const violations = texts.filter((text) => forbiddenEraPattern.test(text));
  assert.deepEqual(violations, []);
  assert.equal(crests.includes('合'), false);
  assert.equal(crests.includes('陣'), false);
  assert.equal(fallbackInitial, '人');
});

test('原句改成代入內容包名稱後，戰國版顯示文字與原句完全相同', () => {
  const dom = installFakeDom();
  attachStyleSetProperty(dom);
  try {
    const content = loadSampleContent();
    const roster = resolvePracticeRoster(readSamplePracticeRosterText(), content);
    const setup = buildBattleSetup(roster.formation, content, 123);
    const battleState = battleEngine.createBattle(setup, content);
    const hideyoshi = battleState.units.find((unit) => unit.characterId === 'kinoshita-hideyoshi')!;
    const nobunaga = battleState.units.find((unit) => unit.characterId === 'oda-nobunaga')!;
    const guardedUnits = battleState.units.map((unit) =>
      unit.unitId === nobunaga.unitId ? { ...unit, guardedByUnitId: hideyoshi.unitId } : unit,
    );

    assert.equal(
      formatBattleEvent(
        { kind: 'guard-prepared', sourceUnitId: hideyoshi.unitId, targetUnitId: nobunaga.unitId },
        guardedUnits,
        content,
      ),
      '木下秀吉 開始護衛 織田信長，將替其承受下一次攻擊。',
    );
    const unitDisplay = buildUnitDisplay(
      guardedUnits.find((unit) => unit.unitId === nobunaga.unitId)!,
      guardedUnits,
      null,
      content,
      '/content/sengoku',
    );
    assert.equal(unitDisplay.guardText, '護衛：木下秀吉');
    assert.equal(unitDisplay.shieldText, null);
    assert.equal(
      extractBattleFeedback(
        [{ kind: 'guard-triggered', sourceUnitId: hideyoshi.unitId, targetUnitId: nobunaga.unitId }],
        content,
        1,
        guardedUnits,
      )[0]?.text,
      '護衛',
    );

    const strategyEngine = createStrategyEngine(battleEngine);
    const dungeonEngine = createDungeonEngine(duelEngine);
    const baseStrategy = strategyEngine.createCampaign(content, 11).state;
    const enteredStrategy = strategyEngine.applyCommand(
      { ...baseStrategy, knownDungeonIds: ['abandoned-mine'], inventory: [] },
      { kind: 'enter-dungeon', dungeonId: 'abandoned-mine', officerIds: ['oda-nobunaga'] },
      content,
    ).state;
    const dungeonSetup = strategyEngine.createDungeonSetup(enteredStrategy, content);
    const run = dungeonEngine.startRun(dungeonSetup, content);
    const inDuel = dungeonEngine.applyCommand(run, { kind: 'enter-room', roomIndex: 0 }, content).state;
    const duel = inDuel.duel!;
    const summary = summarizeDuelCommands(
      duel,
      duelEngine.listCommands(duel, content),
      content,
      duelEngine,
    );
    assert.equal(summary.itemStatusText, '沒有剩餘傷藥');

    const defeatedSummary = buildDungeonResultSummary(
      { ...run, phase: 'finished', result: 'defeated' },
      enteredStrategy,
      content,
    );
    assert.equal(
      defeatedSummary.subtitle,
      '全隊體力歸零，失去本次取得的戰利品（已使用的傷藥仍會扣除）。',
    );

    const baseSnapshot = {
      state: run,
      interaction: { phase: 'choosing-room' as const },
      turnSequence: 1,
      duelTurnOrder: [],
      duelCommands: summary,
      duelTargetOptions: new Map(),
      logEntries: [],
      feedbackItems: [],
      effectItems: [],
      enemyDelayMilliseconds: 600,
    };
    renderDungeonScreen(dom.root as unknown as HTMLElement, {
      content,
      contentAddress: '/content/sengoku',
      strategyState: enteredStrategy,
      snapshot: baseSnapshot,
      problems: [],
      problemsExpanded: false,
      onToggleProblems() {},
      onToggleEnemySpeed() {},
      onEnterRoom() {},
      onGoDeeper() {},
      onLeaveDungeon() {},
      onReturnToMap() {},
    });
    const choosingTexts = collectDomTexts(dom.root);
    assert.ok(choosingTexts.includes('攜帶傷藥'));
    assert.ok(choosingTexts.includes('無剩餘傷藥。'));

    renderDungeonScreen(dom.root as unknown as HTMLElement, {
      content,
      contentAddress: '/content/sengoku',
      strategyState: enteredStrategy,
      snapshot: {
        ...baseSnapshot,
        state: { ...run, phase: 'floor-cleared' },
        interaction: { phase: 'floor-cleared' },
      },
      problems: [],
      problemsExpanded: false,
      onToggleProblems() {},
      onToggleEnemySpeed() {},
      onEnterRoom() {},
      onGoDeeper() {},
      onLeaveDungeon() {},
      onReturnToMap() {},
    });
    const clearedTexts = collectDomTexts(dom.root);
    assert.ok(
      clearedTexts.includes(
        '提醒：若在後續戰鬥中全滅戰敗，將會失去本次迷宮取得的全部戰利品（已使用的傷藥仍會扣除）。',
      ),
    );
  } finally {
    dom.restore();
  }
});

test('存在多種回復道具時，有特定使用或攜帶道具則顯示其名稱，否則改用整句用語', () => {
  const dom = installFakeDom();
  attachStyleSetProperty(dom);
  try {
    const base = createMedievalContent(createRewrittenWording());
    const content: GameContent = {
      ...base,
      adventure: {
        ...base.adventure!,
        items: [
          ...base.adventure!.items,
          {
            id: 'holy-spring',
            name: '聖泉水',
            category: 'consumable',
            description: '恢復體力。',
            icon: 'items/healing-salve.png',
            effect: { kind: 'heal-in-duel', share: 0.7 },
            goldPrice: 120,
            spiritStonePrice: null,
          },
        ],
      },
    };
    const strategyEngine = createStrategyEngine(battleEngine);
    const dungeonEngine = createDungeonEngine(duelEngine);
    const baseStrategy = strategyEngine.createCampaign(content, 11).state;
    const enteredStrategy = strategyEngine.applyCommand(
      { ...baseStrategy, knownDungeonIds: ['abandoned-mine'], inventory: [] },
      { kind: 'enter-dungeon', dungeonId: 'abandoned-mine', officerIds: ['oda-nobunaga'] },
      content,
    ).state;
    const run = dungeonEngine.startRun(strategyEngine.createDungeonSetup(enteredStrategy, content), content);
    const inDuel = dungeonEngine.applyCommand(run, { kind: 'enter-room', roomIndex: 0 }, content).state;
    const duel = inDuel.duel!;
    const summary = summarizeDuelCommands(
      duel,
      duelEngine.listCommands(duel, content),
      content,
      duelEngine,
    );
    assert.equal(summary.itemStatusText, '沒有剩餘靈藥');

    assert.equal(
      buildDungeonResultSummary(
        { ...run, phase: 'finished', result: 'defeated', usedItems: [{ itemId: 'holy-spring', count: 1 }] },
        enteredStrategy,
        content,
      ).subtitle,
      '全隊體力歸零，失去本次取得的戰利品（已使用的聖泉水仍會扣除）。',
    );
    assert.equal(
      buildDungeonResultSummary(
        {
          ...run,
          phase: 'finished',
          result: 'defeated',
          usedItems: [
            { itemId: 'healing-salve', count: 1 },
            { itemId: 'holy-spring', count: 1 },
          ],
        },
        enteredStrategy,
        content,
      ).subtitle,
      '全隊體力歸零，失去本次取得的戰利品（已使用的靈藥仍會扣除）。',
    );

    renderDungeonScreen(dom.root as unknown as HTMLElement, {
      content,
      contentAddress: '/content/medieval',
      strategyState: enteredStrategy,
      snapshot: {
        state: { ...run, healingItems: [{ itemId: 'holy-spring', count: 2 }] },
        interaction: { phase: 'choosing-room' },
        turnSequence: 1,
        duelTurnOrder: [],
        duelCommands: summary,
        duelTargetOptions: new Map(),
        logEntries: [],
        feedbackItems: [],
        effectItems: [],
        enemyDelayMilliseconds: 600,
      },
      problems: [],
      problemsExpanded: false,
      onToggleProblems() {},
      onToggleEnemySpeed() {},
      onEnterRoom() {},
      onGoDeeper() {},
      onLeaveDungeon() {},
      onReturnToMap() {},
    });
    assert.ok(collectDomTexts(dom.root).includes('攜帶聖泉水'));

    renderDungeonScreen(dom.root as unknown as HTMLElement, {
      content,
      contentAddress: '/content/medieval',
      strategyState: enteredStrategy,
      snapshot: {
        state: { ...run, healingItems: [] },
        interaction: { phase: 'choosing-room' },
        turnSequence: 1,
        duelTurnOrder: [],
        duelCommands: summary,
        duelTargetOptions: new Map(),
        logEntries: [],
        feedbackItems: [],
        effectItems: [],
        enemyDelayMilliseconds: 600,
      },
      problems: [],
      problemsExpanded: false,
      onToggleProblems() {},
      onToggleEnemySpeed() {},
      onEnterRoom() {},
      onGoDeeper() {},
      onLeaveDungeon() {},
      onReturnToMap() {},
    });
    const noItemsTexts = collectDomTexts(dom.root);
    assert.ok(noItemsTexts.includes('攜帶靈藥'));
    assert.ok(noItemsTexts.includes('無剩餘靈藥。'));
  } finally {
    dom.restore();
  }
});
