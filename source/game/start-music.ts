import type { MusicScene, MusicSettings } from '../contracts/music.ts';
import { loadMusic } from '../content/load-music.ts';
import { createElement } from './element-helpers.ts';
import { createMusicPlayer, type MusicPlayer } from './music-player.ts';
import { decodeMusicSettings } from './music-settings.ts';

const settingsName = 'tbs-settings:music';

export type StartMusicOptions = {
  gameArea: HTMLElement;
  contentAddress: string;
  readText: (path: string) => Promise<string>;
};

function readSettings(): MusicSettings {
  try {
    return decodeMusicSettings(localStorage.getItem(settingsName));
  } catch {
    return decodeMusicSettings(null);
  }
}

function saveSettings(settings: MusicSettings): void {
  try {
    localStorage.setItem(settingsName, JSON.stringify(settings));
  } catch {
    console.warn('無法保存音樂設定');
  }
}

function isTyping(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return true;
  return target instanceof HTMLInputElement && target.type !== 'range';
}

export function startMusic(options: StartMusicOptions): (scene: MusicScene) => void {
  const { gameArea, contentAddress, readText } = options;
  let settings = readSettings();
  let player: MusicPlayer | null = null;
  let scene: MusicScene = 'strategy-map';
  let hasInteracted = false;

  const controls = createElement('div', 'music-controls');
  const muteButton = createElement('button', 'secondary-button music-mute-button');
  muteButton.type = 'button';
  const volumeSlider = createElement('input', 'music-volume-slider');
  volumeSlider.type = 'range';
  volumeSlider.min = '0';
  volumeSlider.max = '100';
  volumeSlider.step = '5';
  volumeSlider.setAttribute('aria-label', '音樂音量');
  controls.append(muteButton, volumeSlider);

  function showSettings(): void {
    muteButton.textContent = settings.isMuted ? '音樂：關' : '音樂：開';
    muteButton.title = '按 M 鍵開關音樂';
    muteButton.setAttribute('aria-pressed', String(!settings.isMuted));
    volumeSlider.value = String(settings.volume);
  }

  function changeSettings(next: MusicSettings): void {
    settings = next;
    showSettings();
    saveSettings(settings);
    player?.applySettings(settings);
  }

  function toggleMute(): void {
    changeSettings({ ...settings, isMuted: !settings.isMuted });
  }

  function attachControls(): void {
    if (controls.isConnected) return;
    const topBar = gameArea.querySelector('.top-bar');
    const topControls = topBar?.querySelector('.top-controls');
    if (topControls) topControls.prepend(controls);
    else topBar?.append(controls);
  }

  function unlock(): void {
    hasInteracted = true;
    player?.unlock();
  }

  muteButton.addEventListener('click', toggleMute);
  volumeSlider.addEventListener('input', () => {
    changeSettings({ volume: Number(volumeSlider.value), isMuted: false });
  });
  window.addEventListener('keydown', (event) => {
    if (event.key.toLowerCase() !== 'm' || event.repeat) return;
    if (event.ctrlKey || event.altKey || event.metaKey || isTyping(event.target)) return;
    toggleMute();
  });
  window.addEventListener('pointerdown', unlock, { once: true });
  window.addEventListener('keydown', unlock, { once: true });
  document.addEventListener('visibilitychange', () => player?.setPaused(document.hidden));
  new MutationObserver(attachControls).observe(gameArea, { childList: true });
  showSettings();
  attachControls();

  void loadMusic(readText).then(({ tracks, problems }) => {
    for (const problem of problems) console.warn(problem);
    if (tracks.length === 0) {
      controls.hidden = true;
      return;
    }
    player = createMusicPlayer({
      tracks,
      settings,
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
