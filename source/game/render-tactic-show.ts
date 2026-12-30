import type { GameContent } from '../contracts/content.ts';
import { formatWording } from '../content/wording.ts';
import { resolvePortraitAddress } from './battle-formatters.ts';
import { createButton, createElement } from './element-helpers.ts';
import type { TacticShow } from './tactic-show.ts';

export function createTacticShowElement(
  show: TacticShow,
  contentAddress: string,
  isPlayer: boolean,
  onSkip: () => void,
  content: Pick<GameContent, 'wording'>,
): HTMLElement {
  const element = createButton({
    className: `tactic-show ${isPlayer ? 'is-player' : 'is-enemy'}`,
    ariaLabel: formatWording(content, 'battle-tactic-show-label', {
      unit: show.unitName,
      tactic: show.tacticName,
    }),
    onClick: onSkip,
  });
  element.style.setProperty('--tactic-duration', `${show.durationMilliseconds}ms`);
  const portraitAddress =
    show.portrait === null ? null : resolvePortraitAddress(contentAddress, show.portrait);
  if (portraitAddress !== null) {
    const frame = createElement('span', 'tactic-show-portrait');
    const image = createElement('img');
    image.alt = '';
    image.addEventListener('error', () => frame.remove());
    image.src = portraitAddress;
    frame.append(image);
    element.append(frame);
  }
  const title = createElement('span', 'tactic-show-title');
  for (const [index, character] of Array.from(show.tacticName).entries()) {
    const letter = createElement('span', 'tactic-show-letter', character);
    letter.style.setProperty('--letter-index', String(index));
    title.append(letter);
  }
  element.append(title);
  return element;
}
