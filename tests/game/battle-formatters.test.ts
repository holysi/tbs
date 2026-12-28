import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BattleEvent, BattleState } from '../../source/contracts/battle.ts';
import {
  buildBattleSummary,
  buildTurnOrderDisplay,
  buildUnitDisplay,
  calculateAdvantagePercentage,
  formatBattleEvent,
  formatEnemySpeedButtonText,
  getSurnameInitial,
  resolvePortraitAddress,
} from '../../source/game/battle-formatters.ts';
import { buildBattleSetup } from '../../source/game/formation-state.ts';
import { resolvePracticeRoster } from '../../source/game/practice-roster.ts';
import { createPracticeBattleEngine } from './support/practice-battle-engine.ts';
import { loadSampleContent, readSamplePracticeRosterText } from './support/sample-content.ts';

function createInitialState(): { state: BattleState; content: ReturnType<typeof loadSampleContent> } {
  const content = loadSampleContent();
  const engine = createPracticeBattleEngine();
  const roster = resolvePracticeRoster(readSamplePracticeRosterText(), content);
  const setup = buildBattleSetup(roster.formation, content, 123);
  return {
    state: engine.createBattle(setup, content),
    content,
  };
}

test('相剋加成百分比依內容設定計算', () => {
  const content = loadSampleContent();
  assert.equal(calculateAdvantagePercentage(content.battleSettings), 20);
  assert.equal(
    calculateAdvantagePercentage({ ...content.battleSettings, advantageMultiplier: 1.35 }),
    35,
  );
});

test('格式化每一種合戰事件文字', () => {
  const { state, content } = createInitialState();
  const nobunaga = state.units.find((unit) => unit.characterId === 'oda-nobunaga');
  const hideyoshi = state.units.find((unit) => unit.characterId === 'kinoshita-hideyoshi');
  const toshiie = state.units.find((unit) => unit.characterId === 'maeda-toshiie');
  const mitsuhide = state.units.find((unit) => unit.characterId === 'akechi-mitsuhide');
  const motoyasu = state.units.find((unit) => unit.characterId === 'matsudaira-motoyasu');
  const nagamasa = state.units.find((unit) => unit.characterId === 'azai-nagamasa');
  assert.ok(nobunaga && hideyoshi && toshiie && mitsuhide && motoyasu && nagamasa);

  const normalDamage: BattleEvent = {
    kind: 'damage',
    sourceUnitId: nobunaga.unitId,
    targetUnitId: motoyasu.unitId,
    amount: 142,
    isCounter: false,
    isTrait: false,
    hasAdvantage: false,
    isCritical: false,
  };
  assert.match(formatBattleEvent(normalDamage, state.units, content), /織田信長.*松平元康.*142/);
  assert.doesNotMatch(formatBattleEvent(normalDamage, state.units, content), /相剋/);

  const advantageDamage: BattleEvent = {
    kind: 'damage',
    sourceUnitId: nobunaga.unitId,
    targetUnitId: nagamasa.unitId,
    amount: 171,
    isCounter: false,
    isTrait: false,
    hasAdvantage: true,
    isCritical: false,
  };
  assert.match(formatBattleEvent(advantageDamage, state.units, content), /相剋 \+20%/);

  const customAdvantageContent = {
    ...content,
    battleSettings: { ...content.battleSettings, advantageMultiplier: 1.35 },
  };
  assert.match(
    formatBattleEvent(advantageDamage, state.units, customAdvantageContent),
    /相剋 \+35%/,
  );

  const traitDamage: BattleEvent = {
    kind: 'damage',
    sourceUnitId: toshiie.unitId,
    targetUnitId: motoyasu.unitId,
    amount: 150,
    isCounter: false,
    isTrait: true,
    hasAdvantage: true,
    isCritical: false,
  };
  assert.match(formatBattleEvent(traitDamage, state.units, content), /前田利家.*突擊.*松平元康.*150.*相剋 \+20%/);

  const counterDamage: BattleEvent = {
    kind: 'damage',
    sourceUnitId: motoyasu.unitId,
    targetUnitId: hideyoshi.unitId,
    amount: 38,
    isCounter: true,
    isTrait: false,
    hasAdvantage: false,
    isCritical: false,
  };
  assert.match(formatBattleEvent(counterDamage, state.units, content), /松平元康.*反擊.*木下秀吉.*38/);

  const guardPrepared: BattleEvent = {
    kind: 'guard-prepared',
    sourceUnitId: hideyoshi.unitId,
    targetUnitId: nobunaga.unitId,
  };
  assert.match(formatBattleEvent(guardPrepared, state.units, content), /木下秀吉.*護衛.*織田信長/);

  const guardTriggered: BattleEvent = {
    kind: 'guard-triggered',
    sourceUnitId: hideyoshi.unitId,
    targetUnitId: nobunaga.unitId,
  };
  assert.match(formatBattleEvent(guardTriggered, state.units, content), /木下秀吉.*織田信長/);

  const shieldPrepared: BattleEvent = {
    kind: 'shield-prepared',
    sourceUnitId: mitsuhide.unitId,
    targetUnitId: nobunaga.unitId,
  };
  assert.match(formatBattleEvent(shieldPrepared, state.units, content), /明智光秀.*織田信長.*式神/);

  const shieldTriggered: BattleEvent = {
    kind: 'shield-triggered',
    targetUnitId: nobunaga.unitId,
  };
  assert.match(formatBattleEvent(shieldTriggered, state.units, content), /織田信長.*式神/);

  const waited: BattleEvent = {
    kind: 'waited',
    sourceUnitId: hideyoshi.unitId,
  };
  assert.match(formatBattleEvent(waited, state.units, content), /木下秀吉.*待機/);

  const routed: BattleEvent = {
    kind: 'routed',
    targetUnitId: motoyasu.unitId,
  };
  assert.match(formatBattleEvent(routed, state.units, content), /松平元康.*擊潰/);

  const attackerWonAllRouted: BattleEvent = {
    kind: 'battle-ended',
    outcome: { winner: 'attacker', reason: 'all-routed' },
  };
  assert.match(formatBattleEvent(attackerWonAllRouted, state.units, content), /我方.*獲勝/);

  const defenderWonRemaining: BattleEvent = {
    kind: 'battle-ended',
    outcome: { winner: 'defender', reason: 'remaining-troops' },
  };
  assert.match(formatBattleEvent(defenderWonRemaining, state.units, content), /敵方.*獲勝.*兵力/);

  const retreatOutcome: BattleEvent = {
    kind: 'battle-ended',
    outcome: { winner: 'defender', reason: 'retreat' },
  };
  assert.match(formatBattleEvent(retreatOutcome, state.units, content), /撤退/);
});

test('建立部隊顯示內容包含兵力、冷卻、護衛、式神與姓氏替代字', () => {
  const { state, content } = createInitialState();
  const nobunaga = state.units.find((unit) => unit.characterId === 'oda-nobunaga');
  const hideyoshi = state.units.find((unit) => unit.characterId === 'kinoshita-hideyoshi');
  assert.ok(nobunaga && hideyoshi);

  const modifiedUnit = {
    ...nobunaga,
    troops: 650,
    actionsLeft: 4,
    cooldownLeft: 2,
    guardedByUnitId: hideyoshi.unitId,
    isShielded: true,
  };
  const updatedUnits = state.units.map((unit) =>
    unit.unitId === nobunaga.unitId ? modifiedUnit : unit,
  );
  const display = buildUnitDisplay(
    modifiedUnit,
    updatedUnits,
    nobunaga.unitId,
    content,
    '/content/sengoku/',
  );

  assert.equal(display.name, '織田信長');
  assert.equal(display.surnameInitial, '織');
  assert.equal(display.troopTypeName, '鐵砲');
  assert.equal(display.troopsText, '650 / 開戰 1,000');
  assert.equal(display.troopPercentage, 65);
  assert.equal(display.actionsText, '剩餘行動 4');
  assert.match(display.cooldownText, /齊射/);
  assert.match(display.cooldownText, /2/);
  assert.match(display.guardText ?? '', /木下秀吉/);
  assert.ok(display.shieldText !== null);
  assert.equal(display.isActive, true);
  assert.equal(display.isRouted, false);
  assert.equal(display.portraitAddress, '/content/sengoku/characters/oda-nobunaga/portrait-normal.png');

  assert.equal(getSurnameInitial('前田利家'), '前');
  assert.equal(resolvePortraitAddress('/content/sengoku/', 'characters/oda/p.png'), '/content/sengoku/characters/oda/p.png');
  assert.equal(resolvePortraitAddress('/content/sengoku', ''), null);
});

test('建立行動順序顯示並標記目前行動部隊', () => {
  const { state, content } = createInitialState();
  const engine = createPracticeBattleEngine();
  const orderIds = engine.previewTurnOrder(state, content, 8);
  const items = buildTurnOrderDisplay(orderIds, state.units, state.activeUnitId, content);

  assert.equal(items.length, 8);
  assert.equal(items[0]?.isCurrent, true);
  assert.equal(items[1]?.isCurrent, false);
  assert.ok(items[0]?.name.length);
  assert.ok(items[0]?.troopTypeName.length);
});

test('建立合戰結果摘要包含勝利或敗北標題、雙方剩餘兵力與勝負原因', () => {
  const { state, content } = createInitialState();
  const victoryState: BattleState = {
    ...state,
    units: state.units.map((unit) =>
      unit.side === 'defender' ? { ...unit, troops: 0 } : { ...unit, troops: 750 },
    ),
    activeUnitId: null,
    outcome: { winner: 'attacker', reason: 'all-routed' },
  };
  const victorySummary = buildBattleSummary(victoryState, content);
  assert.ok(victorySummary !== null);
  assert.equal(victorySummary.headlineText, '勝利');
  assert.match(victorySummary.winnerText, /我方/);
  assert.match(victorySummary.reasonText, /全滅/);
  assert.equal(victorySummary.attackerTotalTroops, 3000);
  assert.equal(victorySummary.attackerStartingTroops, 4000);
  assert.equal(victorySummary.defenderTotalTroops, 0);
  assert.equal(victorySummary.defenderStartingTroops, 4000);

  const defeatState: BattleState = {
    ...state,
    activeUnitId: null,
    outcome: { winner: 'defender', reason: 'retreat' },
  };
  const defeatSummary = buildBattleSummary(defeatState, content);
  assert.ok(defeatSummary !== null);
  assert.equal(defeatSummary.headlineText, '敗北');
  assert.match(defeatSummary.winnerText, /敵方/);
  assert.match(defeatSummary.reasonText, /撤退/);
});

test('敵方速度按鈕文字只顯示標準或快速且不包含毫秒', () => {
  const normalText = formatEnemySpeedButtonText(false);
  const fastText = formatEnemySpeedButtonText(true);
  assert.match(normalText, /標準/);
  assert.doesNotMatch(normalText, /毫秒|\d/);
  assert.match(fastText, /快速/);
  assert.doesNotMatch(fastText, /毫秒|\d/);
});

test('玩家為防守方時以防守方角度顯示我方與勝負文字，無名武將用姓名首字代替立繪', () => {
  const { state, content } = createInitialState();
  const defenderWonState: BattleState = {
    ...state,
    units: state.units.map((unit) =>
      unit.side === 'attacker' ? { ...unit, troops: 0 } : { ...unit, troops: 800 },
    ),
    activeUnitId: null,
    outcome: { winner: 'defender', reason: 'all-routed' },
  };
  const defenderVictory = buildBattleSummary(defenderWonState, content, 'defender');
  assert.ok(defenderVictory !== null);
  assert.equal(defenderVictory.isPlayerVictory, true);
  assert.equal(defenderVictory.headlineText, '勝利');
  assert.match(defenderVictory.winnerText, /我方.*防守方.*獲勝/);
  assert.match(defenderVictory.reasonText, /敵方部隊全滅/);
  assert.equal(defenderVictory.playerTotalTroops, 3200);
  assert.equal(defenderVictory.enemyTotalTroops, 0);

  const attackerWonEvent: BattleEvent = {
    kind: 'battle-ended',
    outcome: { winner: 'attacker', reason: 'all-routed' },
  };
  const defeatEventText = formatBattleEvent(attackerWonEvent, state.units, content, 'defender');
  assert.match(defeatEventText, /敵方.*進攻方.*獲勝/);
  assert.match(defeatEventText, /我方部隊全滅/);

  const baseUnit = state.units[0];
  assert.ok(baseUnit);
  const anonymousUnit = {
    ...baseUnit,
    unitId: 'imagawa-spear-captain',
    characterId: 'imagawa-spear-captain',
    name: '今川足輕大將',
    side: 'attacker' as const,
  };
  const display = buildUnitDisplay(
    anonymousUnit,
    [anonymousUnit],
    null,
    content,
    '/content/sengoku',
    'defender',
  );
  assert.equal(display.sideLabel, '敵方');
  assert.equal(display.portraitAddress, null);
  assert.equal(display.surnameInitial, '今');
});
