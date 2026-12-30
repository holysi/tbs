import type { ContentLoadResult } from '../contracts/content.ts';
import type { SoundHits } from '../contracts/sound.ts';
import { loadContent } from './load-content.ts';
import { loadSounds } from './load-sounds.ts';
import { synthesizedHits } from './synthesized-hits.ts';

export async function loadGameContent(
  readText: (path: string) => Promise<string>,
): Promise<ContentLoadResult> {
  const [result, sounds] = await Promise.all([
    loadContent(readText),
    loadSounds('sounds.json', readText),
  ]);
  if (result.content === null) return result;
  const soundHits: SoundHits = { ...synthesizedHits };
  for (const recording of sounds.recordings) soundHits[recording.sound] = recording.hitSeconds;
  return { ...result, content: { ...result.content, soundHits } };
}
