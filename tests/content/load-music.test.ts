import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import test from 'node:test';
import { loadMusic } from '../../source/content/load-music.ts';

const folder = new URL('../../content/sengoku/', import.meta.url);

test('內容包的音樂設定正確，四個場景都有音檔', async () => {
  const { tracks, problems } = await loadMusic((path) => readFile(new URL(path, folder), 'utf8'));
  assert.deepEqual(problems, []);
  assert.deepEqual(tracks.map((track) => track.scene), ['strategy-map', 'battle', 'dungeon', 'story']);
  for (const track of tracks) assert.ok((await stat(new URL(track.file, folder))).size > 0);
});

test('音樂設定讀不到、格式錯誤或重複時只略過有問題的部分', async () => {
  const track = {
    scene: 'battle', name: '合戰', file: 'music/battle.mp3',
    startSeconds: 0, loopSeconds: 60, tailSeconds: 2, volume: 1,
  };
  const missing = await loadMusic(async () => { throw new Error('missing'); });
  assert.deepEqual([missing.tracks.length, missing.problems.length], [0, 1]);
  const invalid = [
    { ...track, scene: 'title' }, { ...track, file: '../secret.mp3' }, { ...track, loopSeconds: 0 },
    { ...track, volume: 2 }, { ...track, tailSeconds: null }, null,
  ];
  const mixed = await loadMusic(async () => JSON.stringify([track, track, ...invalid]));
  assert.deepEqual(mixed.tracks, [track]);
  assert.equal(mixed.problems.length, invalid.length + 1);
});
