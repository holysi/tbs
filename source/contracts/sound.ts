import type { EffectKind } from './content.ts';

export type SoundName = EffectKind | 'critical' | 'missed' | 'fallen' | 'tactic' | 'click';

export type SoundHits = Partial<Record<SoundName, number[]>>;

export type SoundCue = { sound: SoundName; delaySeconds: number };

type SoundLayerTiming = {
  startSeconds: number;
  durationSeconds: number;
  fromFrequency: number;
  toFrequency: number;
  volume: number;
};

export type SoundLayer =
  | (SoundLayerTiming & { kind: 'tone'; wave: 'sine' | 'triangle' | 'square' | 'sawtooth' })
  | (SoundLayerTiming & { kind: 'noise'; filter: 'lowpass' | 'bandpass' | 'highpass' });

export type SoundRecording = {
  sound: SoundName;
  name: string;
  file: string;
  hitSeconds: number[];
  volume: number;
};
