import type { MusicScene } from '../contracts/music.ts';
import type { SoundCue, SoundName, SoundRecording } from '../contracts/sound.ts';
import { loadSounds } from '../content/load-sounds.ts';
import { createSoundPlayer, type SoundPlayer } from './sound-player.ts';
import { createVolumeControls } from './volume-controls.ts';

export type GameSound = {
  setScene(scene: MusicScene): void;
  play(cues: SoundCue[]): void;
  useRecording(sound: SoundName, recording: SoundRecording | null): Promise<void>;
};

async function loadRecording(address: string, file: string): Promise<AudioBuffer> {
  const response = await fetch(`${address}/${file}`);
  if (!response.ok) throw new Error(`無法讀取 ${file}`);
  return new OfflineAudioContext(1, 1, 44100).decodeAudioData(await response.arrayBuffer());
}

type SoundOptions = {
  gameArea: HTMLElement;
  contentAddress: string;
  readText: (path: string) => Promise<string>;
};

export function startSound(options: SoundOptions): GameSound {
  const { gameArea, contentAddress, readText } = options;
  let player: SoundPlayer | null = null;
  const controls = createVolumeControls({
    gameArea,
    label: '音效',
    shortcut: 'n',
    settingsName: 'tbs-settings:sound',
    onChange: (settings) => player?.applySettings(settings),
    onUnlock: () => player?.unlock(),
  });
  controls.setHidden(true);
  player = createSoundPlayer({
    settings: controls.getSettings(),
    createContext: () => new AudioContext(),
    loadRecording: (file) => loadRecording(contentAddress, file),
    onProblem: (message) => console.warn(message),
  });

  void loadSounds('sounds.json', readText).then(({ recordings, problems }) => {
    for (const problem of problems) console.warn(problem);
    for (const recording of recordings) void player?.useRecording(recording.sound, recording);
  });

  return {
    setScene(scene) {
      controls.setHidden(scene !== 'battle' && scene !== 'dungeon');
    },
    play(cues) {
      if (!document.hidden) player?.play(cues);
    },
    async useRecording(sound, recording) {
      await player?.useRecording(sound, recording);
    },
  };
}
