import assert from 'node:assert/strict';
import { test } from 'node:test';
import { selectWork } from '../../source/game/select-work.ts';

test('沒有指定時使用頁面預設的作品與原本的存檔位置', () => {
  assert.deepEqual(selectWork('', 'sengoku'), {
    contentAddress: './content/sengoku', savePrefix: 'tbs-save:', collectionPrefix: 'tbs-collection:',
  });
});

test('可以指定作品，試玩使用獨立的存檔位置', () => {
  assert.deepEqual(selectWork('?content=medieval&trial=1', 'sengoku'), {
    contentAddress: './content/medieval', savePrefix: 'tbs-trial-save:', collectionPrefix: 'tbs-trial-collection:',
  });
});

test('拒絕內容包資料夾以外的路徑', () => {
  for (const name of ['../secret', '/etc', 'https://example.com', 'a/b', '..', 'A', '']) {
    const result = selectWork('?content=' + encodeURIComponent(name), 'sengoku');
    assert.ok('reason' in result, name);
  }
});
