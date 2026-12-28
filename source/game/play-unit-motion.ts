import type { UnitMotionItem, UnitMotionKind } from './unit-motions.ts';

type MotionSettings = {
  durationMilliseconds: number;
  createFrames: (forward: number) => Keyframe[];
};

function createShakeFrames(distance: number, angle: number, squeeze: number): Keyframe[] {
  return [
    { translate: '0 0', rotate: '0deg', scale: '1', filter: 'brightness(1)' },
    { translate: `${distance}px 0`, rotate: `${angle}deg`, scale: `${squeeze}`, filter: 'brightness(1.7)' },
    { translate: `${-distance * 0.8}px 3px`, rotate: `${-angle}deg`, scale: `${squeeze}`, filter: 'brightness(1.25)' },
    { translate: `${distance * 0.55}px -2px`, rotate: `${angle * 0.6}deg`, scale: '1' },
    { translate: `${-distance * 0.3}px 1px`, rotate: `${-angle * 0.3}deg`, scale: '1' },
    { translate: '0 0', rotate: '0deg', scale: '1', filter: 'brightness(1)' },
  ];
}

const motionSettings: Record<UnitMotionKind, MotionSettings> = {
  lunge: {
    durationMilliseconds: 420,
    createFrames: (forward) => [
      { translate: '0 0', scale: '1', offset: 0, easing: 'ease-out' },
      { translate: `${-8 * forward}px 0`, scale: '0.97', offset: 0.18, easing: 'ease-in' },
      { translate: `${30 * forward}px 0`, scale: '1.08', offset: 0.42, easing: 'ease-out' },
      { translate: '0 0', scale: '1', offset: 1 },
    ],
  },
  empower: {
    durationMilliseconds: 520,
    createFrames: () => [
      { scale: '1', filter: 'brightness(1)' },
      { scale: '1.07', filter: 'brightness(1.25)' },
      { scale: '1', filter: 'brightness(1)' },
    ],
  },
  shake: {
    durationMilliseconds: 380,
    createFrames: (forward) => createShakeFrames(-10 * forward, 0.8, 0.98),
  },
  'heavy-shake': {
    durationMilliseconds: 520,
    createFrames: (forward) => createShakeFrames(-20 * forward, 2, 0.93),
  },
  dodge: {
    durationMilliseconds: 380,
    createFrames: (forward) => [
      { translate: '0 0', opacity: 1 },
      { translate: `${-16 * forward}px -8px`, opacity: 0.6 },
      { translate: '0 0', opacity: 1 },
    ],
  },
};

export function playUnitMotion(
  element: HTMLElement,
  item: UnitMotionItem,
  facesRight: boolean,
): void {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const settings = motionSettings[item.kind];
  element.animate(settings.createFrames(facesRight ? 1 : -1), {
    duration: settings.durationMilliseconds,
    delay: item.delayMilliseconds,
  });
}
