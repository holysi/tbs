import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BattleEvent } from '../../source/contracts/battle.ts';
import {
  extractBattleFeedback,
  feedbackDurationMilliseconds,
} from '../../source/game/battle-feedback.ts';
import { loadSampleContent } from './support/sample-content.ts';

const sampleContent = loadSampleContent();

test('從一般攻擊與反擊事件計算受擊數字回饋', () => {
  const events: BattleEvent[] = [
    {
      kind: 'damage',
      sourceUnitId: 'attacker-1',
      targetUnitId: 'defender-1',
      amount: 153,
      isCounter: false,
      isTrait: false,
      hasAdvantage: false,
      isCritical: false,
    },
    {
      kind: 'damage',
      sourceUnitId: 'defender-1',
      targetUnitId: 'attacker-1',
      amount: 42,
      isCounter: true,
      isTrait: false,
      hasAdvantage: false,
      isCritical: false,
    },
  ];

  const items = extractBattleFeedback(events, sampleContent);
  assert.equal(feedbackDurationMilliseconds, 900);
  assert.equal(items.length, 2);
  assert.deepEqual(items[0], {
    id: 1,
    unitId: 'defender-1',
    kind: 'damage',
    text: '−153',
  });
  assert.deepEqual(items[1], {
    id: 2,
    unitId: 'attacker-1',
    kind: 'counter',
    text: '−42',
  });
});

test('護衛承受與式神抵擋時於承受部隊顯示護衛與抵擋文字', () => {
  const guardWithDamage: BattleEvent[] = [
    {
      kind: 'guard-triggered',
      sourceUnitId: 'attacker-2',
      targetUnitId: 'attacker-1',
    },
    {
      kind: 'damage',
      sourceUnitId: 'defender-1',
      targetUnitId: 'attacker-2',
      amount: 1050,
      isCounter: false,
      isTrait: true,
      hasAdvantage: true,
      isCritical: false,
    },
  ];

  const guardItems = extractBattleFeedback(guardWithDamage, sampleContent, 10);
  assert.deepEqual(guardItems, [
    {
      id: 10,
      unitId: 'attacker-2',
      kind: 'guard',
      text: '護衛',
    },
    {
      id: 11,
      unitId: 'attacker-2',
      kind: 'damage',
      text: '−1,050',
    },
  ]);

  const guardWithShield: BattleEvent[] = [
    {
      kind: 'guard-triggered',
      sourceUnitId: 'attacker-2',
      targetUnitId: 'attacker-1',
    },
    {
      kind: 'shield-triggered',
      targetUnitId: 'attacker-2',
    },
  ];

  const shieldItems = extractBattleFeedback(guardWithShield, sampleContent, 20);
  assert.deepEqual(shieldItems, [
    {
      id: 20,
      unitId: 'attacker-2',
      kind: 'guard',
      text: '護衛',
    },
    {
      id: 21,
      unitId: 'attacker-2',
      kind: 'shield',
      text: '抵擋',
    },
  ]);
});

test('非受擊類事件不會產生受擊回饋', () => {
  const events: BattleEvent[] = [
    { kind: 'guard-prepared', sourceUnitId: 'attacker-2', targetUnitId: 'attacker-1' },
    { kind: 'shield-prepared', sourceUnitId: 'attacker-4', targetUnitId: 'attacker-1' },
    { kind: 'waited', sourceUnitId: 'attacker-1' },
    { kind: 'routed', targetUnitId: 'defender-1' },
    { kind: 'battle-ended', outcome: { winner: 'attacker', reason: 'all-routed' } },
  ];

  assert.deepEqual(extractBattleFeedback(events, sampleContent), []);
});
