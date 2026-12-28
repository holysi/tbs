import type { EffectItem } from './battle-effects.ts';
import { createEffectBrush } from './effect-brush.ts';
import { paintEffect } from './effect-painters.ts';

const effectTailSeconds = 0.9;

const maximumPixelRatio = 2;
const criticalScale = 1.2;

type PlayingEffect = { item: EffectItem; element: HTMLElement; startedAt: number };

type EffectStage = { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D };

const startTimes = new WeakMap<EffectItem, number>();
const playing = new Map<EffectItem, PlayingEffect>();
let stage: EffectStage | null = null;
let hasFailed = false;
let isRunning = false;

function openStage(): EffectStage | null {
  if (stage !== null) return stage;
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (context === null) return null;
  canvas.className = 'effect-stage';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.append(canvas);
  stage = { canvas, context };
  return stage;
}

function fitCanvas(canvas: HTMLCanvasElement, ratio: number): void {
  const width = Math.round(window.innerWidth * ratio);
  const height = Math.round(window.innerHeight * ratio);
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
}

function findUnit(area: DOMRect): number {
  return Math.max(44, Math.min(110, Math.min(area.width / 2.6, area.height / 2.2)));
}

function drawFrame(now: number): void {
  if (stage === null) return;
  const { canvas, context } = stage;
  const ratio = Math.min(maximumPixelRatio, window.devicePixelRatio || 1);
  fitCanvas(canvas, ratio);
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  for (const [item, { element, startedAt }] of playing) {
    const time = (now - startedAt) / 1000 - item.impactSeconds;
    if (time > effectTailSeconds || !element.isConnected) {
      playing.delete(item);
      continue;
    }
    const area = element.getBoundingClientRect();
    const centerX = area.left + area.width / 2;
    const direction = centerX * 2 >= window.innerWidth ? 1 : -1;
    const unit = findUnit(area) * (item.isCritical ? criticalScale : 1);
    const brush = createEffectBrush(context, centerX, area.top + area.height / 2, unit, direction);
    paintEffect(brush, item.effect, { time, strikes: item.strikes, isCritical: item.isCritical });
    context.globalAlpha = 1;
  }
}

function runFrames(now: number): void {
  try {
    drawFrame(now);
  } catch (error) {
    hasFailed = true;
    playing.clear();
    stage?.canvas.remove();
    console.warn('無法播放特效，遊戲可以繼續', error);
  }
  isRunning = playing.size > 0;
  if (isRunning) window.requestAnimationFrame(runFrames);
}

export function playEffect(item: EffectItem, element: HTMLElement): void {
  if (hasFailed || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (openStage() === null) return;
  const startedAt = startTimes.get(item) ?? performance.now();
  startTimes.set(item, startedAt);
  playing.set(item, { item, element, startedAt });
  if (isRunning) return;
  isRunning = true;
  window.requestAnimationFrame(runFrames);
}
