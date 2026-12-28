import type { MusicSettings } from '../contracts/music.ts';

const defaultSettings: MusicSettings = { volume: 70, isMuted: false };

export function decodeMusicSettings(text: string | null): MusicSettings {
  if (text === null) return defaultSettings;
  try {
    const value = JSON.parse(text) as Partial<MusicSettings> | null;
    const volume = value?.volume;
    if (typeof volume !== 'number' || !(volume >= 0 && volume <= 100)) return defaultSettings;
    return { volume, isMuted: value?.isMuted === true };
  } catch {
    return defaultSettings;
  }
}
