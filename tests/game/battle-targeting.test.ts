import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BattleState } from '../../source/contracts/battle.ts';
import {
  buildTargetOptions,
  summarizeAvailableCommands,
} from '../../source/game/battle-targeting.ts';
import { buildBattleSetup } from '../../source/game/formation-state.ts';
import { resolvePracticeRoster } from '../../source/game/practice-roster.ts';
import { loadSampleContent, readSamplePracticeRosterText } from './support/sample-content.ts';
import type { BattleEngine } from '../../source/contracts/battle.ts';
import { battleEngine } from '../../source/rules/battle/battle-engine.ts';

function createStateWithActiveCharacter(characterId: string): {
  state: BattleState;
  content: ReturnType<typeof loadSampleContent>;
  engine: BattleEngine;
} {
  const content = loadSampleContent();
  const engine = battleEngine;
  const roster = resolvePracticeRoster(readSamplePracticeRosterText(), content);
  const setup = buildBattleSetup(roster.formation, content, 42);
  const baseState = engine.createBattle(setup, content);
  const activeUnit = baseState.units.find((unit) => unit.characterId === characterId);
  assert.ok(activeUnit);
  return {
    state: { ...baseState, activeUnitId: activeUnit.unitId },
    content,
    engine,
  };
}

test('特性冷卻中時停用按鈕並顯示還需幾次行動', () => {
  const { state, content, engine } = createStateWithActiveCharacter('oda-nobunaga');
  const cooledState: BattleState = {
    ...state,
    units: state.units.map((unit) =>
      unit.unitId === state.activeUnitId ? { ...unit, cooldownLeft: 3 } : unit,
    ),
  };
  const commands = engine.listCommands(cooledState, content);
  const summary = summarizeAvailableCommands(cooledState, commands, content);

  assert.equal(summary.canAttack, true);
  assert.equal(summary.canTrait, false);
  assert.match(summary.traitLabel, /齊射/);
  assert.match(summary.traitStatusText, /3/);
  assert.equal(summary.canWait, true);
  assert.equal(summary.canRetreat, true);
});

test('可選目標只包含合法對象並顯示預估傷害與相剋加成', () => {
  const { state, content, engine } = createStateWithActiveCharacter('oda-nobunaga');
  const commands = engine.listCommands(state, content);
  const options = buildTargetOptions(state, commands, 'attack', content, engine);

  const nagamasa = state.units.find((unit) => unit.characterId === 'azai-nagamasa');
  const motoyasu = state.units.find((unit) => unit.characterId === 'matsudaira-motoyasu');
  const hideyoshi = state.units.find((unit) => unit.characterId === 'kinoshita-hideyoshi');
  assert.ok(nagamasa && motoyasu && hideyoshi);

  assert.equal(options.has(hideyoshi.unitId), false);
  const cavalryOption = options.get(nagamasa.unitId);
  const ashigaruOption = options.get(motoyasu.unitId);
  assert.ok(cavalryOption && ashigaruOption);

  assert.ok(cavalryOption.damageEstimate !== null);
  assert.match(cavalryOption.damageText ?? '', /\d+～\d+/);
  assert.equal(cavalryOption.advantageText, '相剋 +20%');

  assert.ok(ashigaruOption.damageEstimate !== null);
  assert.equal(ashigaruOption.advantageText, null);

  const customContent = {
    ...content,
    battleSettings: { ...content.battleSettings, advantageMultiplier: 1.35 },
  };
  const customOptions = buildTargetOptions(state, commands, 'attack', customContent, engine);
  assert.equal(customOptions.get(nagamasa.unitId)?.advantageText, '相剋 +35%');
});

test('近戰兵種普通攻擊只會列出前排敵軍，特性突擊可選後排', () => {
  const { state, content, engine } = createStateWithActiveCharacter('maeda-toshiie');
  const commands = engine.listCommands(state, content);
  const attackOptions = buildTargetOptions(state, commands, 'attack', content, engine);
  const traitOptions = buildTargetOptions(state, commands, 'trait', content, engine);

  const frontEnemy = state.units.find((unit) => unit.characterId === 'matsudaira-motoyasu');
  const backEnemy = state.units.find((unit) => unit.characterId === 'saika-magoichi');
  assert.ok(frontEnemy && backEnemy);

  assert.equal(attackOptions.has(frontEnemy.unitId), true);
  assert.equal(attackOptions.has(backEnemy.unitId), false);
  assert.equal(traitOptions.has(frontEnemy.unitId), true);
  assert.equal(traitOptions.has(backEnemy.unitId), true);
});

test('護衛與式神特性目標顯示輔助動作文字而非傷害', () => {
  const { state, content, engine } = createStateWithActiveCharacter('kinoshita-hideyoshi');
  const commands = engine.listCommands(state, content);
  const guardOptions = buildTargetOptions(state, commands, 'trait', content, engine);

  const nobunaga = state.units.find((unit) => unit.characterId === 'oda-nobunaga');
  const motoyasu = state.units.find((unit) => unit.characterId === 'matsudaira-motoyasu');
  assert.ok(nobunaga && motoyasu);

  assert.equal(guardOptions.has(motoyasu.unitId), false);
  const allyOption = guardOptions.get(nobunaga.unitId);
  assert.ok(allyOption);
  assert.equal(allyOption.damageEstimate, null);
  assert.equal(allyOption.damageText, null);
  assert.match(allyOption.actionText, /護衛/);
});
