import type { SoundCue } from '../contracts/sound.ts';
import { effectKinds } from '../content/effect-kinds.ts';
import { loadContent } from '../content/load-content.ts';
import { createEffectItems, createSoundCues, type EffectHit } from '../game/battle-effects.ts';
import { createButton, createElement } from '../game/element-helpers.ts';
import { createEffectElement } from '../game/render-effect.ts';
import { startSound } from '../game/start-sound.ts';
import { listEffects, type EffectEntry } from './effect-list.ts';
import { createMotionSamples, createTacticSamples } from './tactic-samples.ts';

const contentAddress = '/content/sengoku';
const effectMilliseconds = 1100;

async function readText(path: string): Promise<string> {
  const response = await fetch(`${contentAddress}/${path}`);
  if (!response.ok) throw new Error(`無法讀取 ${path}`);
  return response.text();
}

function createEffectCard(
  entry: EffectEntry,
  number: number,
  play: (cues: SoundCue[]) => void,
): HTMLElement {
  const card = createElement('section', 'effect-preview-card');
  const stage = createElement('div', 'effect-preview-stage');
  const effect = effectKinds.find((kind) => kind === entry.sound);
  let clearHandle = 0;

  function show(isCritical: boolean): void {
    window.clearTimeout(clearHandle);
    stage.replaceChildren();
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
    };
    for (const item of createEffectItems([hit], 1)) stage.append(createEffectElement(item));
    play(isCriticalSample ? [{ sound: 'critical', delaySeconds: 0 }] : createSoundCues([hit], false));
    clearHandle = window.setTimeout(() => stage.replaceChildren(), effectMilliseconds);
  }

  const buttons = createElement('div', 'effect-preview-buttons');
  const playButton = createButton({ className: 'primary-button', text: '播放' });
  playButton.addEventListener('click', () => show(false));
  buttons.append(playButton);
  if (effect !== undefined) {
    const criticalButton = createButton({ className: 'secondary-button', text: '爆擊版' });
    criticalButton.addEventListener('click', () => show(true));
    buttons.append(criticalButton);
  }
  card.append(
    createElement('h2', 'section-title', `${number}. ${entry.name}`),
    stage,
    buttons,
    createElement('p', 'effect-preview-uses', entry.uses.join('、') || '目前沒有使用'),
  );
  return card;
}

async function startPreview(area: HTMLElement): Promise<void> {
  const topBar = createElement('header', 'top-bar');
  topBar.append(createElement('h1', 'effect-preview-title', '特效與音效試聽'));
  area.append(topBar);
  const sound = startSound(area);
  sound.setScene('battle');

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    area.append(createElement('p', '', '系統設定了減少動態效果，所以只有聲音，看不到特效。'));
  }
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
  listEffects(content).forEach((entry, index) => {
    grid.append(createEffectCard(entry, index + 1, (cues) => sound.play(cues)));
  });
  area.append(grid);
}

const area = document.querySelector<HTMLElement>('#effects');
if (area !== null) {
  startPreview(area).catch(() => {
    area.append(createElement('p', '', '試聽頁載入失敗，請重新整理。'));
  });
}
