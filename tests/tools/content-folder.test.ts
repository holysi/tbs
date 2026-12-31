import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { findContentFolder, readContentText } from '../../tools/content-folder.ts';

test('沒有指定時使用戰國版，指定時使用其他位置的內容包', async context => {
  const root = mkdtempSync(join(tmpdir(), 'content-'));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  const folder = join(root, 'medieval');
  mkdirSync(folder);
  assert.throws(() => findContentFolder(folder), /content\.json/);
  writeFileSync(join(folder, 'content.json'), '{}');
  writeFileSync(join(root, 'secret.json'), '{}');
  assert.deepEqual(findContentFolder(folder), { name: 'medieval', folder });
  assert.equal(findContentFolder(undefined).name, 'sengoku');
  assert.throws(() => findContentFolder(join(root, 'missing')), /找不到/);
  assert.equal(await readContentText(folder, 'content.json'), '{}');
  await assert.rejects(readContentText(folder, '../secret.json'), /內容包以外/);
});
