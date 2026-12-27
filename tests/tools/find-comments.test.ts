import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findMarkedComments, findScriptComments } from '../../tools/find-comments.ts';

const slash = '/';

test('找出單行和多行註解的行號', () => {
  const text = `const first = 1;\n${slash}/ note\nconst second = 2; ${slash}* note *${slash}\n`;
  assert.deepEqual(findScriptComments(text), [2, 3]);
});

test('字串、樣板和正規表示式裡的斜線不算註解', () => {
  const text = [
    "const address = 'http://localhost';",
    'const template = `http://${host}//${`inner//`}`;',
    'const pattern = /https?:\\/\\/[/*]+/;',
    'const ratio = total / count / 2;',
  ].join('\n');
  assert.deepEqual(findScriptComments(text), []);
});

test('樣板插值裡的註解會被找出', () => {
  assert.deepEqual(findScriptComments(`const text = \`\${value ${slash}* note *${slash}}\`;`), [1]);
});

test('找出樣式和網頁檔案的註解', () => {
  assert.deepEqual(findMarkedComments('a {}\n/* note */', '/*'), [2]);
});
