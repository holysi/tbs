import type { VolumeSettings } from '../contracts/music.ts';
import { createElement } from './element-helpers.ts';
import { decodeMusicSettings } from './music-settings.ts';

export type VolumeControlsOptions = {
  gameArea: HTMLElement;
  label: string;
  shortcut: string;
  settingsName: string;
  onChange: (settings: VolumeSettings) => void;
  onUnlock: () => void;
};

export type VolumeControls = {
  getSettings(): VolumeSettings;
  setHidden(isHidden: boolean): void;
};

function isTyping(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return true;
  return target instanceof HTMLInputElement && target.type !== 'range';
}

export function createVolumeControls(options: VolumeControlsOptions): VolumeControls {
  const { gameArea, label, shortcut, settingsName, onChange, onUnlock } = options;
  let settings = readSettings();

  function readSettings(): VolumeSettings {
    try {
      return decodeMusicSettings(localStorage.getItem(settingsName));
    } catch {
      return decodeMusicSettings(null);
    }
  }

  function saveSettings(): void {
    try {
      localStorage.setItem(settingsName, JSON.stringify(settings));
    } catch {
      console.warn(`無法保存${label}設定`);
    }
  }

  const controls = createElement('div', 'music-controls');
  const muteButton = createElement('button', 'secondary-button music-mute-button');
  muteButton.type = 'button';
  const volumeSlider = createElement('input', 'music-volume-slider');
  volumeSlider.type = 'range';
  volumeSlider.min = '0';
  volumeSlider.max = '100';
  volumeSlider.step = '5';
  volumeSlider.setAttribute('aria-label', `${label}音量`);
  controls.append(muteButton, volumeSlider);

  function showSettings(): void {
    muteButton.textContent = `${label}：${settings.isMuted ? '關' : '開'}`;
    muteButton.title = `按 ${shortcut.toUpperCase()} 鍵開關${label}`;
    muteButton.setAttribute('aria-pressed', String(!settings.isMuted));
    volumeSlider.value = String(settings.volume);
  }

  function changeSettings(next: VolumeSettings): void {
    settings = next;
    showSettings();
    saveSettings();
    onChange(settings);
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

  muteButton.addEventListener('click', toggleMute);
  volumeSlider.addEventListener('input', () => {
    changeSettings({ volume: Number(volumeSlider.value), isMuted: false });
  });
  window.addEventListener('keydown', (event) => {
    if (controls.hidden || event.key.toLowerCase() !== shortcut || event.repeat) return;
    if (event.ctrlKey || event.altKey || event.metaKey || isTyping(event.target)) return;
    toggleMute();
  });
  window.addEventListener('pointerdown', onUnlock, { once: true });
  window.addEventListener('keydown', onUnlock, { once: true });
  new MutationObserver(attachControls).observe(gameArea, { childList: true });
  showSettings();
  attachControls();

  return {
    getSettings: () => settings,
    setHidden(isHidden) {
      controls.hidden = isHidden;
    },
  };
}
