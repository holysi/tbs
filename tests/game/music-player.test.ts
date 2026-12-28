import assert from 'node:assert/strict';
import test from 'node:test';
import type { MusicTrack } from '../../source/contracts/music.ts';
import { createMusicPlayer } from '../../source/game/music-player.ts';
import { decodeMusicSettings } from '../../source/game/music-settings.ts';

type Started = { when: number; offset: number; stops: number[]; end: () => void };

function createFakeContext() {
  const started: Started[] = [];
  const parameter = () => ({
    value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {},
    setTargetAtTime(value: number) { this.value = value; },
  });
  const gains: { gain: ReturnType<typeof parameter> }[] = [];
  const context = {
    currentTime: 0,
    destination: {},
    resume: async () => undefined,
    suspend: async () => undefined,
    decodeAudioData: async () => ({}),
    createGain() {
      const node = { gain: parameter(), connect() {}, disconnect() {} };
      gains.push(node);
      return node;
    },
    createBufferSource() {
      const record: Started = { when: 0, offset: 0, stops: [], end: () => undefined };
      return {
        connect() {},
        start(when: number, offset: number) { Object.assign(record, { when, offset }); started.push(record); },
        stop(time: number) { record.stops.push(time); },
        addEventListener(_kind: string, listener: () => void) { record.end = listener; },
      };
    },
  };
  return { context, started, gains };
}

function createTrack(scene: MusicTrack['scene']): MusicTrack {
  return { scene, name: scene, file: `music/${scene}.mp3`, startSeconds: 1, loopSeconds: 100, tailSeconds: 2, volume: 1 };
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

function createPlayer(readAudio = async (_file: string) => new ArrayBuffer(1)) {
  const fake = createFakeContext();
  const problems: string[] = [];
  const player = createMusicPlayer({
    tracks: [createTrack('strategy-map'), createTrack('battle')],
    settings: { volume: 50, isMuted: false },
    createContext: () => fake.context as unknown as AudioContext,
    readAudio,
    onProblem: (message) => problems.push(message),
  });
  return { ...fake, player, problems };
}

test('玩家操作前不播放，解鎖後依循環長度預先排好下一輪', async () => {
  const { player, started } = createPlayer();
  player.setScene('strategy-map');
  await settle();
  assert.equal(started.length, 0);
  player.unlock();
  await settle();
  assert.equal(started.length, 2);
  assert.equal(started[0]!.offset, 1);
  assert.ok(Math.abs(started[1]!.when - started[0]!.when - 100) < 1e-9);
  started[0]!.end();
  assert.ok(Math.abs(started[2]!.when - started[1]!.when - 100) < 1e-9);
});

test('切換場景會停止舊音樂，回來時從離開的位置繼續', async () => {
  const { player, started, context } = createPlayer();
  player.setScene('strategy-map');
  player.unlock();
  await settle();
  context.currentTime = 30.05;
  player.setScene('battle');
  await settle();
  assert.equal(started.length, 4);
  assert.ok(started[0]!.stops.at(-1)! < 32);
  started[0]!.end();
  assert.equal(started.length, 4);
  player.setScene('strategy-map');
  await settle();
  assert.ok(Math.abs(started[4]!.offset - 31) < 1e-9);
});

test('載入途中換場景時只播放最後的場景，音檔失敗只回報一次', async () => {
  const requested: string[] = [];
  const { player, started, problems } = createPlayer(async (file) => {
    requested.push(file);
    if (file.includes('battle')) throw new Error('missing');
    return new ArrayBuffer(1);
  });
  player.unlock();
  player.setScene('battle');
  player.setScene('strategy-map');
  await settle();
  assert.deepEqual(requested, ['music/battle.mp3', 'music/strategy-map.mp3']);
  assert.equal(started.length, 2);
  player.setScene('battle');
  await settle();
  assert.equal(problems.length, 1);
  assert.equal(requested.length, 2);
});

test('音量和靜音套用到總音量，設定損壞時使用預設值', async () => {
  const { player, gains } = createPlayer();
  player.unlock();
  assert.ok(Math.abs(gains[0]!.gain.value - 0.175) < 1e-9);
  player.applySettings({ volume: 100, isMuted: true });
  assert.equal(gains[0]!.gain.value, 0);
  assert.deepEqual(decodeMusicSettings('{"volume":500}'), decodeMusicSettings(null));
  assert.deepEqual(decodeMusicSettings('壞掉'), decodeMusicSettings(null));
  assert.deepEqual(decodeMusicSettings('{"volume":30,"isMuted":true}'), { volume: 30, isMuted: true });
});
