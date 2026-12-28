import type { SoundCue, SoundLayer, SoundName, SoundRecording } from '../contracts/sound.ts';
import type { VolumeSettings } from '../contracts/music.ts';
import { soundRecipes } from './sound-recipes.ts';

const attackSeconds = 0.005;
const silentGain = 0.0001;
const maximumGain = 0.5;
const noiseSeconds = 1;

export type SoundPlayer = {
  unlock(): void;
  applySettings(settings: VolumeSettings): void;
  play(cues: SoundCue[]): void;
  useRecording(sound: SoundName, recording: SoundRecording | null): Promise<void>;
};

export type SoundPlayerOptions = {
  settings: VolumeSettings;
  createContext: () => AudioContext;
  loadRecording: (file: string) => Promise<AudioBuffer>;
  onProblem: (message: string) => void;
};

export function createNoise(context: BaseAudioContext): AudioBuffer {
  const buffer = context.createBuffer(1, context.sampleRate * noiseSeconds, context.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let index = 0; index < samples.length; index += 1) samples[index] = Math.random() * 2 - 1;
  return buffer;
}

export function playSoundLayer(
  context: BaseAudioContext,
  output: AudioNode,
  noise: AudioBuffer,
  layer: SoundLayer,
  cueTime: number,
): void {
  const beginsAt = cueTime + layer.startSeconds;
  const endsAt = beginsAt + layer.durationSeconds;
  const envelope = context.createGain();
  envelope.gain.setValueAtTime(silentGain, beginsAt);
  envelope.gain.exponentialRampToValueAtTime(layer.volume, beginsAt + attackSeconds);
  envelope.gain.exponentialRampToValueAtTime(silentGain, endsAt);
  envelope.connect(output);

  let source: AudioScheduledSourceNode;
  let frequency: AudioParam;
  if (layer.kind === 'tone') {
    const oscillator = context.createOscillator();
    oscillator.type = layer.wave;
    oscillator.connect(envelope);
    source = oscillator;
    frequency = oscillator.frequency;
  } else {
    const player = context.createBufferSource();
    const filter = context.createBiquadFilter();
    player.buffer = noise;
    player.loop = true;
    filter.type = layer.filter;
    player.connect(filter);
    filter.connect(envelope);
    source = player;
    frequency = filter.frequency;
  }
  frequency.setValueAtTime(layer.fromFrequency, beginsAt);
  frequency.exponentialRampToValueAtTime(layer.toFrequency, endsAt);
  source.addEventListener('ended', () => envelope.disconnect());
  source.start(beginsAt);
  source.stop(endsAt);
}

function playBuffer(
  context: BaseAudioContext,
  output: AudioNode,
  buffer: AudioBuffer,
  volume: number,
  cueTime: number,
): void {
  const source = context.createBufferSource();
  const gain = context.createGain();
  source.buffer = buffer;
  gain.gain.value = volume;
  source.connect(gain);
  gain.connect(output);
  source.addEventListener('ended', () => gain.disconnect());
  source.start(cueTime);
}

export function createSoundPlayer(options: SoundPlayerOptions): SoundPlayer {
  const { createContext, loadRecording, onProblem } = options;
  let settings = options.settings;
  let audio: { context: AudioContext; output: GainNode; noise: AudioBuffer } | null = null;
  let hasFailed = false;
  const loadedFiles = new Map<string, AudioBuffer>();
  const activeRecordings = new Map<SoundName, SoundRecording>();

  function calculateGain(): number {
    return settings.isMuted ? 0 : maximumGain * (settings.volume / 100) ** 2;
  }

  function reportFailure(): void {
    hasFailed = true;
    onProblem('瀏覽器無法播放音效');
  }

  return {
    unlock() {
      if (hasFailed) return;
      try {
        if (audio === null) {
          const context = createContext();
          const output = context.createGain();
          output.gain.value = calculateGain();
          const limiter = context.createDynamicsCompressor();
          output.connect(limiter);
          limiter.connect(context.destination);
          audio = { context, output, noise: createNoise(context) };
        }
        audio.context.resume().catch(() => undefined);
      } catch {
        reportFailure();
      }
    },

    applySettings(nextSettings) {
      settings = nextSettings;
      if (audio !== null) audio.output.gain.value = calculateGain();
    },

    play(cues) {
      if (audio === null || hasFailed || settings.isMuted) return;
      try {
        for (const cue of cues) {
          const cueTime = audio.context.currentTime + cue.delaySeconds;
          const recording = activeRecordings.get(cue.sound);
          const buffer = recording === undefined ? undefined : loadedFiles.get(recording.file);
          if (recording !== undefined && buffer !== undefined) {
            playBuffer(audio.context, audio.output, buffer, recording.volume, cueTime);
            continue;
          }
          for (const layer of soundRecipes[cue.sound]) {
            playSoundLayer(audio.context, audio.output, audio.noise, layer, cueTime);
          }
        }
      } catch {
        reportFailure();
      }
    },

    async useRecording(sound, recording) {
      if (recording === null) {
        activeRecordings.delete(sound);
        return;
      }
      activeRecordings.set(sound, recording);
      if (loadedFiles.has(recording.file)) return;
      try {
        loadedFiles.set(recording.file, await loadRecording(recording.file));
      } catch {
        onProblem(`無法讀取音效 ${recording.file}，改用合成音效`);
      }
    },
  };
}
