import assert from 'node:assert/strict';
import test from 'node:test';
import { formatPercent, percentToShare, shareToPercent } from '../../source/editor/percentage.ts';

test('比例轉百分比與百分比轉小數不產生浮點尾數誤差', () => {
  assert.equal(percentToShare(30), 0.3);
  assert.equal(String(percentToShare(30)), '0.3');
  assert.equal(shareToPercent(0.3), 30);
  assert.equal(shareToPercent(0.30000000000000004), 30);

  const cases: Array<[number, number]> = [
    [0, 0],
    [1, 0.01],
    [5, 0.05],
    [6, 0.06],
    [7, 0.07],
    [8, 0.08],
    [10, 0.1],
    [12.5, 0.125],
    [14, 0.14],
    [29, 0.29],
    [33.3, 0.333],
    [55, 0.55],
    [57, 0.57],
    [100, 1],
  ];

  for (const [percent, share] of cases) {
    assert.equal(percentToShare(percent), share);
    assert.equal(shareToPercent(share), percent);
  }
});

test('百分比文字格式化保持整潔且符合小數位數', () => {
  assert.equal(formatPercent(0.3), '30%');
  assert.equal(formatPercent(0.125), '12.5%');
  assert.equal(formatPercent(0.684, 1), '68.4%');
});
