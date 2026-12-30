import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findEraTerms } from '../../tools/find-era-terms.ts';

test('找出寫死在遊戲程式裡的時代用語', () => {
  const source = "const title = '選擇武將'; const note = `還有 ${count} 個領國`; const cancel = '取消';";
  assert.deepEqual(findEraTerms('source/game/sample.ts', source), ['選擇武將', '還有 {} 個領國']);
  assert.deepEqual(findEraTerms('source/rules/sample.ts', "fail('沒有靈石')"), ['沒有靈石']);
});

test('只略過列出的例外，不檢查測試與工具', () => {
  const source = "throw new Error('找不到武將：' + id); const other = '武將不存在';";
  assert.deepEqual(findEraTerms('source/rules/strategy/forces.ts', source), ['武將不存在']);
  assert.deepEqual(findEraTerms('source/game/sample.ts', "'找不到武將：'"), ['找不到武將：']);
  assert.deepEqual(findEraTerms('tests/game/sample.ts', source), []);
});
