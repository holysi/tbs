import type { GameContent } from '../contracts/content.ts';
import { resolvePortraitAddress } from './battle-formatters.ts';

export function attachBattlefieldBackground(
  battlefield: HTMLElement,
  contentAddress: string,
  content: GameContent,
): void {
  const path = content.campaign?.scenario.battleBackground;
  if (path === undefined) return;
  const address = resolvePortraitAddress(contentAddress, path);
  if (address === null) return;
  const image = document.createElement('img');
  image.className = 'battlefield-background';
  image.alt = '';
  image.addEventListener('error', () => image.remove());
  image.src = address;
  battlefield.append(image);
}
