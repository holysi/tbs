import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listUnitAbilityTexts } from '../../source/game/unit-abilities.ts';

const abilities = { attack: 7, defense: 4, intellect: 3, speed: 6 };

test('部隊卡片依序列出攻、防、知、速', () => {
  assert.deepEqual(listUnitAbilityTexts({ abilities }), ['攻 7', '防 4', '知 3', '速 6']);
});

test('有減傷的部隊另外標示減傷比例', () => {
  assert.deepEqual(listUnitAbilityTexts({ abilities, damageReduction: 0.5 }).at(-1), '減傷 50%');
});
