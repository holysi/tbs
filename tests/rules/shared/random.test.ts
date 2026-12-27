import assert from 'node:assert/strict';
import test from 'node:test';
import { nextRandom } from '../../../source/rules/shared/random.ts';

test('mulberry32 固定序列與無號溢位', () => {
  const first = nextRandom(1);
  assert.deepEqual(first, { value: 0.6270739405881613, nextState: 0x6d2b79f6 });
  assert.equal(nextRandom(first.nextState).value, 0.002735721180215478);
  assert.equal(nextRandom(0xffffffff).nextState, 0x6d2b79f4);
});
