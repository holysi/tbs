import type { SoundHits, SoundRecording } from '../contracts/sound.ts';
import { effectKinds } from '../content/effect-kinds.ts';
import { loadContent } from '../content/load-content.ts';
import { loadSounds } from '../content/load-sounds.ts';
import { loadTheme } from '../content/load-theme.ts';
import { synthesizedHits } from '../content/synthesized-hits.ts';
import { scheduleHits } from '../game/action-timing.ts';
import { applyTheme } from '../game/apply-theme.ts';
import { createEffectItems, createSoundCues, type EffectHit } from '../game/battle-effects.ts';
import { createButton, createElement } from '../game/element-helpers.ts';
import { playEffect } from '../game/effect-stage.ts';
import { startSound, type GameSound } from '../game/start-sound.ts';
import { listEffects, type EffectEntry } from './effect-list.ts';
import { createMotionSamples, createTacticSamples } from './tactic-samples.ts';

const contentAddress = '/content/sengoku';

async function readText(path: string): Promise<string> {
  const response = await fetch(`${contentAddress}/${path}`);
  if (!response.ok) throw new Error(`無法讀取 ${path}`);
  return response.text();
}

function createEffectCard(
  entry: EffectEntry,
  number: number,
  sound: GameSound,
  recordings: SoundRecording[],
  soundHits: SoundHits,
): HTMLElement {
  const card = createElement('section', 'effect-preview-card');
  const stage = createElement('div', 'effect-preview-stage');
  const effect = effectKinds.find((kind) => kind === entry.sound);
  const play: GameSound['play'] = (cues) => sound.play(cues);

  function show(isCritical: boolean): void {
    const isCriticalSample = entry.sound === 'critical';
    if (effect === undefined && !isCriticalSample) {
      play([{ sound: entry.sound, delaySeconds: 0 }]);
      return;
    }
    const hit: EffectHit = {
      targetId: '',
      effect: effect ?? 'slash',
      isCritical: isCritical || isCriticalSample,
      isMissed: false,
      isCounter: false,
    };
    const hits = scheduleHits([hit], soundHits);
    for (const item of createEffectItems(hits, 1)) playEffect(item, stage);
    const cues = createSoundCues(hits, false, soundHits);
    play(isCriticalSample ? cues.filter((cue) => cue.sound === 'critical') : cues);
  }

  const versions = createElement('div', 'effect-preview-versions');
  for (const recording of recordings) {
    const hits = recording.hitSeconds.map((seconds) => seconds.toFixed(2)).join('、');
    const versionButton = createButton({ className: 'primary-button', text: recording.name });
    versionButton.addEventListener('click', () => {
      soundHits[entry.sound] = recording.hitSeconds;
      void sound.useRecording(entry.sound, recording).then(() => show(false));
    });
    versions.append(versionButton, createElement('span', '', `打擊點 ${hits} 秒`));
  }
  const buttons = createElement('div', 'effect-preview-buttons');
  const playButton = createButton({
    className: recordings.length === 0 ? 'primary-button' : 'secondary-button',
    text: recordings.length === 0 ? '播放' : '原本的合成音',
  });
  playButton.addEventListener('click', () => {
    soundHits[entry.sound] = synthesizedHits[entry.sound] ?? [];
    void sound.useRecording(entry.sound, null).then(() => show(false));
  });
  buttons.append(playButton);
  if (effect !== undefined) {
    const criticalButton = createButton({ className: 'secondary-button', text: '爆擊版' });
    criticalButton.addEventListener('click', () => show(true));
    buttons.append(criticalButton);
  }
  card.append(
    createElement('h2', 'section-title', `${number}. ${entry.name}`),
    stage,
    versions,
    buttons,
    createElement('p', 'effect-preview-uses', entry.uses.join('、') || '目前沒有使用'),
  );
  return card;
}

async function startPreview(area: HTMLElement): Promise<void> {
  const topBar = createElement('header', 'top-bar');
  topBar.append(createElement('h1', 'effect-preview-title', '特效與音效試聽'));
  area.append(topBar);
  const sound = startSound({ gameArea: area, contentAddress, readText });
  sound.setScene('battle');

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    area.append(createElement('p', '', '系統設定了減少動態效果，所以只有聲音，看不到特效。'));
  }
  applyTheme(document.documentElement, (await loadTheme(readText)).theme, contentAddress);
  const { content, problems } = await loadContent(readText);
  if (content === null) {
    area.append(createElement('p', '', `無法讀取內容：${problems.map((problem) => problem.message).join('、')}`));
    return;
  }
  area.append(
    createTacticSamples(area, content, contentAddress),
    createMotionSamples(content, contentAddress),
  );
  const grid = createElement('div', 'effect-preview-grid');
  const active = await loadSounds('sounds.json', readText);
  const candidates = await loadSounds('sound-candidates.json', readText);
  for (const problem of [...active.problems, ...candidates.problems]) {
    area.append(createElement('p', '', problem));
  }
  const soundHits: SoundHits = { ...synthesizedHits };
  for (const recording of active.recordings) soundHits[recording.sound] = recording.hitSeconds;
  const versions = [
    ...active.recordings.map((entry) => ({ ...entry, name: `目前使用：${entry.name}` })),
    ...candidates.recordings,
  ];
  listEffects(content).forEach((entry, index) => {
    const recordings = versions.filter((recording) => recording.sound === entry.sound);
    grid.append(createEffectCard(entry, index + 1, sound, recordings, soundHits));
  });
  area.append(grid);
}

const area = document.querySelector<HTMLElement>('#effects');
if (area !== null) {
  startPreview(area).catch(() => {
    area.append(createElement('p', '', '試聽頁載入失敗，請重新整理。'));
  });
}
