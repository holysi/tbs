import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findForbiddenImports } from '../../tools/find-forbidden-imports.ts';

function check(location: string, imported: string): string[] {
  return findForbiddenImports(location, `import { value } from '${imported}';`);
}

test('遊戲不可引用編輯器', () => {
  const imports: [string, string][] = [
    ['source/preview/effect-list.ts', '../editor/field-catalog.ts'],
    ['source/rules/battle/battle-simulation.ts', '../../contracts/editor.ts'],
    ['tests/game/gallery.test.ts', '../editor/support/fake-dom.ts'],
    ['tools/serve.ts', './editor/server.ts'],
  ];
  for (const [location, imported] of imports) assert.deepEqual(check(location, imported), [imported], location);
});

test('編輯器可以引用遊戲與自己的檔案', () => {
  assert.deepEqual(check('source/editor/start-editor.ts', '../contracts/editor.ts'), []);
  assert.deepEqual(check('tools/editor/check.ts', '../../source/content/load-content.ts'), []);
  assert.deepEqual(check('tools/edit-content.ts', './editor/server.ts'), []);
  assert.deepEqual(check('tests/tools/editor.test.ts', '../../tools/editor/service.ts'), []);
});

test('規則不可引用畫面，遊戲不可引用外部套件', () => {
  assert.deepEqual(check('source/rules/battle/turns.ts', '../../game/main.ts'), ['../../game/main.ts']);
  assert.deepEqual(check('source/game/main.ts', 'some-package'), ['some-package']);
  assert.deepEqual(check('tools/serve.ts', 'node:http'), []);
});
