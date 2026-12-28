import type { SoundName, SoundRecording } from '../contracts/sound.ts';
import { effectKinds } from './effect-kinds.ts';
import { isRecord } from './validation.ts';

const soundNames: readonly SoundName[] = [...effectKinds, 'critical', 'missed', 'fallen', 'tactic', 'click'];
const filePattern = /^[a-z0-9-]+(\/[a-z0-9-]+)*\.(mp3|wav)$/;
const maximumSeconds = 5;

function isSeconds(value: unknown): value is number {
  return typeof value === 'number' && value >= 0 && value <= maximumSeconds;
}

function parseRecording(value: unknown): SoundRecording | null {
  if (!isRecord(value)) return null;
  const sound = soundNames.find((entry) => entry === value['sound']);
  const { name, file, hitSeconds, volume } = value;
  if (sound === undefined || typeof name !== 'string') return null;
  if (typeof file !== 'string' || !filePattern.test(file)) return null;
  if (!Array.isArray(hitSeconds) || !hitSeconds.every(isSeconds)) return null;
  if (typeof volume !== 'number' || volume < 0 || volume > 2) return null;
  return { sound, name, file, hitSeconds, volume };
}

export async function loadSounds(
  fileName: string,
  readText: (path: string) => Promise<string>,
): Promise<{ recordings: SoundRecording[]; problems: string[] }> {
  let data: unknown;
  try {
    data = JSON.parse(await readText(fileName));
  } catch {
    return { recordings: [], problems: [`無法讀取 ${fileName}，改用合成音效`] };
  }
  if (!Array.isArray(data)) return { recordings: [], problems: [`${fileName} 必須是陣列`] };
  const recordings: SoundRecording[] = [];
  const problems: string[] = [];
  data.forEach((value: unknown, index) => {
    const recording = parseRecording(value);
    if (recording === null) problems.push(`${fileName} 第 ${index + 1} 筆格式不正確，已略過`);
    else recordings.push(recording);
  });
  return { recordings, problems };
}
