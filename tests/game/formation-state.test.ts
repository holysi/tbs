import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildBattleSetup,
  clickFormationSlot,
} from '../../source/game/formation-state.ts';
import { resolvePracticeRoster } from '../../source/game/practice-roster.ts';
import { loadSampleContent, readSamplePracticeRosterText } from './support/sample-content.ts';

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
