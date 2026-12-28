import type { MusicScene } from '../contracts/music.ts';
import type { SoundCue } from '../contracts/sound.ts';
import { createSoundPlayer, type SoundPlayer } from './sound-player.ts';
import { createVolumeControls } from './volume-controls.ts';

export type GameSound = {
  setScene(scene: MusicScene): void;
  play(cues: SoundCue[]): void;
};

export function startSound(gameArea: HTMLElement): GameSound {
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
    onProblem: (message) => console.warn(message),
  });

  return {
    setScene(scene) {
      controls.setHidden(scene !== 'battle' && scene !== 'dungeon');
    },
    play(cues) {
      if (!document.hidden) player?.play(cues);
    },
  };
}
