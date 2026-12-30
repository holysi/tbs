import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { isRegularPublicFile } from '../../tools/is-regular-public-file.ts';

test('只提供一般檔案，拒絕資料夾與經過連結的路徑', context => {
  const root = mkdtempSync(join(tmpdir(), 'serve-'));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  const publicFolder = join(root, 'public');
  const privateFolder = join(root, 'private');
  mkdirSync(publicFolder);
  mkdirSync(privateFolder);
  writeFileSync(join(publicFolder, 'page.html'), '公開');
  writeFileSync(join(privateFolder, 'secret.json'), '{}');
  symlinkSync(privateFolder, join(publicFolder, 'linked'), 'junction');

  assert.equal(isRegularPublicFile(root, join(publicFolder, 'page.html')), true);
  assert.equal(isRegularPublicFile(root, publicFolder), false);
  assert.equal(isRegularPublicFile(root, join(publicFolder, 'linked')), false);
  assert.equal(isRegularPublicFile(root, join(publicFolder, 'linked', 'secret.json')), false);
});
