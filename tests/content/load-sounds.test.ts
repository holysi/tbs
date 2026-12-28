import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import test from 'node:test';
import { loadSounds } from '../../source/content/load-sounds.ts';

const contentFolder = new URL('../../content/sengoku/', import.meta.url);

test('使用中和候選的音效格式正確，每個檔案都存在', async () => {
  const readText = (path: string) => readFile(new URL(path, contentFolder), 'utf8');
  for (const fileName of ['sounds.json', 'sound-candidates.json']) {
    const { recordings, problems } = await loadSounds(fileName, readText);
    assert.deepEqual(problems, []);
    for (const recording of recordings) await access(new URL(recording.file, contentFolder));
  }
  const { recordings } = await loadSounds('sounds.json', readText);
  assert.equal(new Set(recordings.map((entry) => entry.sound)).size, recordings.length);
});

test('格式錯誤的音效略過，讀不到清單時回報問題', async () => {
  const valid = { sound: 'slash', name: 'A', file: 'sounds/slash-a.wav', hitSeconds: [0.1], volume: 1 };
  const broken = [{ ...valid, file: '../x.wav' }, { ...valid, sound: '不存在' }, { ...valid, hitSeconds: [-1] }];
  const result = await loadSounds('s.json', async () => JSON.stringify([valid, ...broken]));
  assert.deepEqual(result.recordings, [valid]);
  assert.equal(result.problems.length, 3);
  const missing = await loadSounds('s.json', async () => { throw new Error('沒有檔案'); });
  assert.equal(missing.problems.length, 1);
});
