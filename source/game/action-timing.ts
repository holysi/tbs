import type { SoundHits } from '../contracts/sound.ts';
import type { EffectHit } from './battle-effects.ts';

const minimumImpactSeconds = 0.13;
const followUpSeconds = 0.34;
const lastHitTailMilliseconds = 750;

export type TimedHit = EffectHit & {
  soundSeconds: number;
  impactSeconds: number;
  strikes: number[];
};

export function readHitSeconds(soundHits: SoundHits, sound: keyof SoundHits): number[] {
  const seconds = soundHits[sound] ?? [];
  return seconds.length === 0 ? [minimumImpactSeconds] : seconds;
}

export function scheduleHits(hits: EffectHit[], soundHits: SoundHits = {}): TimedHit[] {
  const steps = new Map<string, Pick<TimedHit, 'soundSeconds' | 'impactSeconds' | 'strikes'>>();
  let lastImpact: number | null = null;
  return hits.map((hit) => {
    const sound = hit.isMissed ? 'missed' : hit.effect;
    const name = `${sound}:${hit.isCounter}`;
    let step = steps.get(name);
    if (step === undefined) {
      const seconds = readHitSeconds(soundHits, sound);
      const mainHit = seconds[0] ?? minimumImpactSeconds;
      const earliest = lastImpact === null ? minimumImpactSeconds : lastImpact + followUpSeconds;
      const impactSeconds = Math.max(earliest, mainHit);
      step = {
        impactSeconds,
        soundSeconds: impactSeconds - mainHit,
        strikes: seconds.map((second) => second - mainHit),
      };
      steps.set(name, step);
      lastImpact = impactSeconds;
    }
    return { ...hit, ...step };
  });
}

export function findLastImpact(hits: TimedHit[]): number {
  return Math.max(0, ...hits.map((hit) => hit.impactSeconds));
}

export function findResultDelayMilliseconds(hits: TimedHit[]): number {
  return hits.length === 0 ? 0 : Math.round(findLastImpact(hits) * 1000) + lastHitTailMilliseconds;
}

export function findImpactMilliseconds(hits: TimedHit[], targetId: string): number {
  const hit = hits.find((entry) => entry.targetId === targetId) ?? hits[0];
  return Math.round((hit?.impactSeconds ?? 0) * 1000);
}
