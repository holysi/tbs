import { resolvePortraitAddress } from './battle-formatters.ts';
import { createButton, createElement } from './element-helpers.ts';
import type { TacticShow } from './tactic-show.ts';

export function createTacticShowElement(
  show: TacticShow,
  contentAddress: string,
  isPlayer: boolean,
  onSkip: () => void,
): HTMLElement {
  const element = createButton({
    className: `tactic-show ${isPlayer ? 'is-player' : 'is-enemy'}`,
    ariaLabel: `${show.unitName}發動戰法「${show.tacticName}」，按下可略過`,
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
