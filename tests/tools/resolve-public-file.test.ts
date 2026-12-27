import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { resolvePublicFile } from '../../tools/resolve-public-file.ts';

const projectFolder = join('/', 'project');

test('首頁、程式和內容各自對應到公開資料夾', () => {
  assert.equal(resolvePublicFile(projectFolder, '/'), join(projectFolder, 'public', 'index.html'));
  assert.equal(resolvePublicFile(projectFolder, '/build/game/main.js'), join(projectFolder, 'build', 'game', 'main.js'));
  assert.equal(resolvePublicFile(projectFolder, '/content/sengoku/content.json'), join(projectFolder, 'content', 'sengoku', 'content.json'));
});

test('拒絕離開公開資料夾的路徑', () => {
  for (const path of ['/../package.json', '/%2e%2e/package.json', '/build/..%2f..%2fpackage.json', '/content/..\\..\\package.json', '/.env', '/C:/file.json', '/%00', '/%']) {
    assert.equal(resolvePublicFile(projectFolder, path), null, path);
  }
});
