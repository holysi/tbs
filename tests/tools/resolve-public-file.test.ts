import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { resolveFile, resolvePublicFile } from '../../tools/resolve-public-file.ts';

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

test('指定的作品只提供自己資料夾內的檔案', () => {
  assert.equal(resolveFile(projectFolder, '/medieval/content.json'), join(projectFolder, 'medieval', 'content.json'));
  for (const path of ['/medieval/../secret.json', '/medieval/..%2fsecret.json', '/.env', '/']) {
    assert.equal(resolveFile(projectFolder, path), null, path);
  }
});
