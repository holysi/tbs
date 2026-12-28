import type { MusicScene, MusicTrack } from '../contracts/music.ts';
import { isRecord } from './validation.ts';

const scenes: readonly MusicScene[] = ['strategy-map', 'battle', 'dungeon', 'story'];
const filePattern = /^[a-z0-9-]+(\/[a-z0-9-]+)*\.(mp3|wav)$/;

function isNumberBetween(value: unknown, minimum: number, maximum: number): value is number {
  return typeof value === 'number' && value >= minimum && value <= maximum;
}

function parseTrack(value: unknown): MusicTrack | null {
  if (!isRecord(value)) return null;
  const scene = scenes.find((entry) => entry === value['scene']);
  const { name, file, startSeconds, loopSeconds, tailSeconds, volume } = value;
  if (scene === undefined || typeof name !== 'string') return null;
  if (typeof file !== 'string' || !filePattern.test(file)) return null;
  if (!isNumberBetween(startSeconds, 0, 600) || !isNumberBetween(loopSeconds, 5, 600)) return null;
  if (!isNumberBetween(tailSeconds, 0, 10) || !isNumberBetween(volume, 0, 1)) return null;
  if (tailSeconds >= loopSeconds) return null;
  return { scene, name, file, startSeconds, loopSeconds, tailSeconds, volume };
}

export async function loadMusic(
  readText: (path: string) => Promise<string>,
): Promise<{ tracks: MusicTrack[]; problems: string[] }> {
  let data: unknown;
  try {
    data = JSON.parse(await readText('music.json'));
  } catch {
    return { tracks: [], problems: ['無法讀取 music.json，遊戲將沒有音樂'] };
  }
  if (!Array.isArray(data)) return { tracks: [], problems: ['music.json 必須是陣列'] };
  const tracks: MusicTrack[] = [];
  const problems: string[] = [];
  data.forEach((value: unknown, index) => {
    const track = parseTrack(value);
    if (track === null) problems.push(`music.json 第 ${index + 1} 筆格式不正確，已略過`);
    else if (tracks.some((entry) => entry.scene === track.scene)) {
      problems.push(`music.json 第 ${index + 1} 筆的場景重複，保留第一筆`);
    } else tracks.push(track);
  });
  return { tracks, problems };
}
