import type { MusicScene } from '../contracts/music.ts';
import { loadMusic } from '../content/load-music.ts';
import { createMusicPlayer, type MusicPlayer } from './music-player.ts';
import { createVolumeControls } from './volume-controls.ts';

export type StartMusicOptions = {
  gameArea: HTMLElement;
  contentAddress: string;
  readText: (path: string) => Promise<string>;
};

export function startMusic(options: StartMusicOptions): (scene: MusicScene) => void {
  const { gameArea, contentAddress, readText } = options;
  let player: MusicPlayer | null = null;
  let scene: MusicScene = 'strategy-map';
  let hasInteracted = false;

  const controls = createVolumeControls({
    gameArea,
    label: '音樂',
    shortcut: 'm',
    settingsName: 'tbs-settings:music',
    onChange: (settings) => player?.applySettings(settings),
    onUnlock() {
      hasInteracted = true;
      player?.unlock();
    },
  });
  document.addEventListener('visibilitychange', () => player?.setPaused(document.hidden));

  void loadMusic(readText).then(({ tracks, problems }) => {
    for (const problem of problems) console.warn(problem);
    if (tracks.length === 0) {
      controls.setHidden(true);
      return;
    }
    player = createMusicPlayer({
      tracks,
      settings: controls.getSettings(),
      createContext: () => new AudioContext(),
      async readAudio(file) {
        const response = await fetch(`${contentAddress}/${file}`);
        if (!response.ok) throw new Error(`無法讀取 ${file}`);
        return response.arrayBuffer();
      },
      onProblem: (message) => console.warn(message),
    });
    player.setScene(scene);
    if (hasInteracted) player.unlock();
  });

  return (nextScene) => {
    scene = nextScene;
    player?.setScene(nextScene);
  };
}
