import type { EffectKind } from '../contracts/content.ts';

export const effectLabels: Record<EffectKind, string> = {
  slash: '斬擊',
  thrust: '突刺',
  heavy: '重擊',
  gunshot: '射擊',
  volley: '齊射',
  arrow: '弓箭',
  'arrow-volley': '弓箭齊射',
  throw: '投擲',
  charge: '突擊',
  flame: '火焰',
  spirit: '靈氣',
  heal: '治療',
  barrier: '結界',
  guard: '護衛',
};
