import type { Character, GameContent } from '../contracts/content.ts';
import { resolvePortraitAddress } from '../game/battle-formatters.ts';
import { createButton, createElement } from '../game/element-helpers.ts';
import { playUnitMotion } from '../game/play-unit-motion.ts';
import { createTacticShowElement } from '../game/render-tactic-show.ts';
import { normalTacticShowMilliseconds } from '../game/tactic-show.ts';
import type { UnitMotionKind } from '../game/unit-motions.ts';

const motionSamples: { kind: UnitMotionKind; name: string }[] = [
  { kind: 'lunge', name: '發動攻擊' },
  { kind: 'shake', name: '受到攻擊' },
  { kind: 'heavy-shake', name: '受到爆擊' },
  { kind: 'dodge', name: '閃避' },
  { kind: 'empower', name: '施放護衛或式神' },
];

function showTactic(
  area: HTMLElement,
  content: GameContent,
  character: Character,
  tacticName: string,
  contentAddress: string,
  isPlayer: boolean,
): void {
  let clearHandle = 0;
  const element = createTacticShowElement(
    {
      id: 1,
      unitName: character.name,
      tacticName,
      portrait: character.portrait,
      side: isPlayer ? 'attacker' : 'defender',
      durationMilliseconds: normalTacticShowMilliseconds,
    },
    contentAddress,
    isPlayer,
    () => {
      window.clearTimeout(clearHandle);
      element.remove();
    },
    content,
  );
  area.append(element);
  clearHandle = window.setTimeout(() => element.remove(), normalTacticShowMilliseconds);
}

export function createTacticSamples(
  area: HTMLElement,
  content: GameContent,
  contentAddress: string,
): HTMLElement {
  const grid = createElement('div', 'effect-preview-grid');
  for (const troopType of content.troopTypes) {
    const character = content.characters.find((entry) => entry.troopTypeId === troopType.id);
    if (character === undefined) continue;
    const card = createElement('section', 'effect-preview-card');
    const buttons = createElement('div', 'effect-preview-buttons');
    for (const isPlayer of [true, false]) {
      buttons.append(
        createButton({
          className: isPlayer ? 'primary-button' : 'secondary-button',
          text: isPlayer ? '我方發動' : '敵方發動',
          onClick: () =>
            showTactic(area, content, character, troopType.trait.name, contentAddress, isPlayer),
        }),
      );
    }
    card.append(
      createElement('h2', 'section-title', `戰法「${troopType.trait.name}」`),
      createElement('p', 'effect-preview-uses', `${troopType.name}，由${character.name}示範`),
      buttons,
    );
    grid.append(card);
  }
  return grid;
}

export function createMotionSamples(content: GameContent, contentAddress: string): HTMLElement {
  const card = createElement('section', 'effect-preview-card motion-preview-card');
  const stage = createElement('div', 'motion-preview-stage');
  const unit = createElement('div', 'motion-preview-unit');
  const character = content.characters[0];
  const address =
    character === undefined ? null : resolvePortraitAddress(contentAddress, character.portrait);
  if (character !== undefined && address !== null) {
    const image = createElement('img');
    image.alt = character.name;
    image.src = address;
    unit.append(image, createElement('span', 'unit-name', character.name));
  }
  stage.append(unit);
  const buttons = createElement('div', 'effect-preview-buttons');
  for (const { kind, name } of motionSamples) {
    buttons.append(
      createButton({
        className: 'primary-button',
        text: name,
        onClick: () => playUnitMotion(unit, { id: 1, unitId: '', kind, delayMilliseconds: 0 }, true),
      }),
    );
  }
  card.append(createElement('h2', 'section-title', '部隊動作'), stage, buttons);
  return card;
}
