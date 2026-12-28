import type { MusicScene, MusicSettings, MusicTrack } from '../contracts/music.ts';

const sceneFadeSeconds = 1.2;
const startDelaySeconds = 0.05;
const maximumGain = 0.7;

export type MusicPlayerOptions = {
  tracks: MusicTrack[];
  settings: MusicSettings;
  createContext: () => AudioContext;
  readAudio: (file: string) => Promise<ArrayBuffer>;
  onProblem: (message: string) => void;
};

export type MusicPlayer = {
  setScene(scene: MusicScene): void;
  unlock(): void;
  applySettings(settings: MusicSettings): void;
  setPaused(isPaused: boolean): void;
};

type Playback = {
  track: MusicTrack;
  output: GainNode;
  sources: Set<AudioBufferSourceNode>;
  beganAt: number;
  isStopped: boolean;
};

function calculateGain(settings: MusicSettings): number {
  return settings.isMuted ? 0 : maximumGain * (settings.volume / 100) ** 2;
}

export function createMusicPlayer(options: MusicPlayerOptions): MusicPlayer {
  const { tracks, createContext, readAudio, onProblem } = options;
  const positions = new Map<MusicScene, number>();
  const failedScenes = new Set<MusicScene>();
  let settings = options.settings;
  let context: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let wantedScene: MusicScene | null = null;
  let loadingScene: MusicScene | null = null;
  let current: Playback | null = null;
  let isPaused = false;

  function scheduleRound(playback: Playback, buffer: AudioBuffer, round: number, offset: number): void {
    if (context === null || playback.isStopped) return;
    const { startSeconds, loopSeconds, tailSeconds } = playback.track;
    const beginsAt = playback.beganAt + round * loopSeconds + offset;
    const loopsAt = playback.beganAt + (round + 1) * loopSeconds;
    const source = context.createBufferSource();
    const envelope = context.createGain();
    source.buffer = buffer;
    source.connect(envelope);
    envelope.connect(playback.output);
    envelope.gain.setValueAtTime(1, loopsAt);
    envelope.gain.linearRampToValueAtTime(0, loopsAt + tailSeconds);
    source.start(beginsAt, startSeconds + offset);
    source.stop(loopsAt + tailSeconds);
    playback.sources.add(source);
    source.addEventListener('ended', () => {
      playback.sources.delete(source);
      envelope.disconnect();
      scheduleRound(playback, buffer, round + 2, 0);
    });
  }

  function stopCurrent(): void {
    if (context === null || current === null) return;
    const now = context.currentTime;
    const { track, output, sources, beganAt } = current;
    positions.set(track.scene, Math.max(0, now - beganAt) % track.loopSeconds);
    current.isStopped = true;
    output.gain.cancelScheduledValues(now);
    output.gain.setValueAtTime(output.gain.value, now);
    output.gain.linearRampToValueAtTime(0, now + sceneFadeSeconds);
    for (const source of sources) source.stop(now + sceneFadeSeconds);
    current = null;
  }

  function startTrack(track: MusicTrack, buffer: AudioBuffer): void {
    if (context === null || masterGain === null) return;
    const now = context.currentTime + startDelaySeconds;
    const offset = positions.get(track.scene) ?? 0;
    const output = context.createGain();
    output.gain.setValueAtTime(0, now);
    output.gain.linearRampToValueAtTime(track.volume, now + sceneFadeSeconds);
    output.connect(masterGain);
    const playback: Playback = {
      track,
      output,
      sources: new Set(),
      beganAt: now - offset,
      isStopped: false,
    };
    current = playback;
    scheduleRound(playback, buffer, 0, offset);
    scheduleRound(playback, buffer, 1, 0);
  }

  async function synchronize(): Promise<void> {
    if (context === null || wantedScene === null || loadingScene !== null) return;
    if (current?.track.scene === wantedScene) return;
    const scene = wantedScene;
    const track = tracks.find((entry) => entry.scene === scene);
    if (track === undefined || failedScenes.has(scene)) {
      stopCurrent();
      return;
    }
    loadingScene = scene;
    try {
      const buffer = await context.decodeAudioData(await readAudio(track.file));
      if (wantedScene === scene) {
        stopCurrent();
        startTrack(track, buffer);
      }
    } catch {
      failedScenes.add(scene);
      onProblem(`無法播放音樂「${track.name}」`);
    }
    loadingScene = null;
    await synchronize();
  }

  function updateRunningState(): void {
    if (context === null) return;
    const change = isPaused ? context.suspend() : context.resume();
    change.catch(() => undefined);
  }

  return {
    setScene(scene) {
      if (wantedScene === scene) return;
      wantedScene = scene;
      void synchronize();
    },

    unlock() {
      if (context === null) {
        try {
          context = createContext();
          masterGain = context.createGain();
          masterGain.gain.value = calculateGain(settings);
          masterGain.connect(context.destination);
        } catch {
          context = null;
          onProblem('瀏覽器無法播放音樂');
          return;
        }
      }
      updateRunningState();
      void synchronize();
    },

    applySettings(nextSettings) {
      settings = nextSettings;
      if (context === null || masterGain === null) return;
      masterGain.gain.setTargetAtTime(calculateGain(settings), context.currentTime, 0.05);
    },

    setPaused(nextPaused) {
      isPaused = nextPaused;
      updateRunningState();
    },
  };
}
