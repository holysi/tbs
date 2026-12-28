import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildBattleSetup,
  clickFormationSlot,
  createStrategyFormationState,
  extractPlayerPlacements,
} from '../../source/game/formation-state.ts';
import { resolvePracticeRoster } from '../../source/game/practice-roster.ts';
import { loadInvasionContent, loadSampleContent, readSamplePracticeRosterText } from './support/sample-content.ts';
import { createStrategyEngine } from '../../source/rules/strategy/strategy-engine.ts';
import { battleEngine } from '../../source/rules/battle/battle-engine.ts';

test('布陣可選取武將、移動到空格、交換兩名武將位置並取消選取', () => {
  const content = loadSampleContent();
  const initial = resolvePracticeRoster(readSamplePracticeRosterText(), content).formation;

  const firstUnit = initial.attacker[0];
  const secondUnit = initial.attacker[1];
  assert.ok(firstUnit && secondUnit);

  const afterSelect = clickFormationSlot(initial, firstUnit.position);
  assert.equal(afterSelect.selectedUnitId, firstUnit.unitId);

  const afterCancel = clickFormationSlot(afterSelect, firstUnit.position);
  assert.equal(afterCancel.selectedUnitId, null);

  const selectedAgain = clickFormationSlot(afterCancel, firstUnit.position);
  const afterSwap = clickFormationSlot(selectedAgain, secondUnit.position);
  assert.equal(afterSwap.selectedUnitId, null);

  const swappedFirst = afterSwap.attacker.find((unit) => unit.unitId === firstUnit.unitId);
  const swappedSecond = afterSwap.attacker.find((unit) => unit.unitId === secondUnit.unitId);
  assert.deepEqual(swappedFirst?.position, secondUnit.position);
  assert.deepEqual(swappedSecond?.position, firstUnit.position);

  const emptySlot = { row: 'front' as const, column: 2 };
  const selectedForMove = clickFormationSlot(afterSwap, swappedFirst!.position);
  const afterMove = clickFormationSlot(selectedForMove, emptySlot);
  const movedUnit = afterMove.attacker.find((unit) => unit.unitId === firstUnit.unitId);
  assert.deepEqual(movedUnit?.position, emptySlot);
  assert.equal(afterMove.selectedUnitId, null);
});

test('由布陣資料建立合戰初始設定', () => {
  const content = loadSampleContent();
  const formation = resolvePracticeRoster(readSamplePracticeRosterText(), content).formation;
  const setup = buildBattleSetup(formation, content, 999);

  assert.equal(setup.seed, 999);
  assert.equal(setup.attacker.length, 4);
  assert.equal(setup.defender.length, 4);
  assert.equal(setup.attacker[0]?.name, '織田信長');
  assert.equal(setup.attacker[0]?.troops, 1000);
});

test('戰略防守布陣可調整防守方位置並正確轉回 OfficerPlacement，支援無名武將', () => {
  const content = loadInvasionContent();
  const engine = createStrategyEngine(battleEngine);
  const initial = engine.createCampaign(content, 21).state;
  const choosing = engine.applyCommand(initial, { kind: 'end-turn' }, content).state;
  const siege = engine.applyCommand(
    choosing,
    { kind: 'choose-defenders', teams: [['oda-nobunaga', 'kinoshita-hideyoshi', 'maeda-toshiie']] },
    content,
  ).state;
  const battleReady = engine.applyCommand(
    siege,
    { kind: 'send-team', teamIndex: 0, isDelegated: false },
    content,
  ).state;

  const attackerPlacements = engine.suggestPlacements(battleReady, 'attacker', content);
  const defenderPlacements = engine.suggestPlacements(battleReady, 'defender', content);
  const formation = createStrategyFormationState(
    attackerPlacements,
    defenderPlacements,
    battleReady.officers,
  );

  assert.ok(formation.attacker.some((unit) => unit.name === '今川足輕大將'));
  const firstDefender = formation.defender[0];
  assert.ok(firstDefender);
  const targetEmpty = { row: 'back' as const, column: 2 };
  const selected = clickFormationSlot(formation, firstDefender.position, 'defender');
  const moved = clickFormationSlot(selected, targetEmpty, 'defender');

  const extracted = extractPlayerPlacements(moved, 'defender');
  const movedPlacement = extracted.find((entry) => entry.officerId === firstDefender.unitId);
  assert.deepEqual(movedPlacement?.position, targetEmpty);

  const setup = buildBattleSetup(moved, content, 55);
  assert.ok(setup.attacker.some((unit) => unit.name === '今川足輕大將'));
});
