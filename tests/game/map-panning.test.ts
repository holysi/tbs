import assert from 'node:assert/strict';
import { test } from 'node:test';
import { centerOn, revealArea } from '../../source/game/map-panning.ts';

const view = { width: 600, height: 400 };

test('第一次顯示時把指定的城放在中央，左上邊界不超出地圖', () => {
  assert.deepEqual(centerOn({ left: 500, top: 450, width: 100, height: 100 }, view), { left: 250, top: 300 });
  assert.deepEqual(centerOn({ left: 20, top: 10, width: 100, height: 100 }, view), { left: 0, top: 0 });
});

test('城已經完整顯示時地圖不移動', () => {
  const position = { left: 200, top: 100 };
  assert.deepEqual(revealArea(position, { left: 400, top: 200, width: 100, height: 100 }, view), position);
});

test('城在畫面外時只移動到剛好完整顯示', () => {
  const position = { left: 200, top: 100 };
  assert.deepEqual(revealArea(position, { left: 850, top: 50, width: 100, height: 100 }, view), { left: 362, top: 38 });
  assert.deepEqual(revealArea(position, { left: 100, top: 600, width: 100, height: 100 }, view), { left: 88, top: 312 });
});
