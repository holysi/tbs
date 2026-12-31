import type { GameContent } from '../contracts/content.ts';
import type { StrategyState } from '../contracts/strategy.ts';
import { formatInteger, getSurnameInitial, resolvePortraitAddress } from './battle-formatters.ts';
import { createButton, createElement, createPortraitBox } from './element-helpers.ts';

export type OfficerTileOptions = {
  content: GameContent;
  contentAddress: string;
  state: StrategyState;
  officerId: string;
  note: string;
  focusKey?: string;
  isSelected?: boolean;
  isDisabled?: boolean;
  onClick?: () => void;
};

export function resolveOfficerAppearance(
  content: GameContent,
  contentAddress: string,
  officerId: string,
  factionId: string,
): { portraitAddress: string | null; factionColor: string } {
  const character = content.characters.find((entry) => entry.id === officerId);
  const faction = content.factions.find((entry) => entry.id === factionId);
  return {
    portraitAddress:
      character === undefined ? null : resolvePortraitAddress(contentAddress, character.portrait),
    factionColor: faction?.color ?? '#6b6b6b',
  };
}

export function createOfficerTile(options: OfficerTileOptions): HTMLElement {
  const { content, contentAddress, state, officerId, note, focusKey, onClick } = options;
  const { isSelected = false, isDisabled = false } = options;
  const officer = state.officers.find((entry) => entry.officerId === officerId);
  const troopName = content.troopTypes.find((entry) => entry.id === officer?.troopTypeId)?.name ?? '';
  const name = officer?.name ?? officerId;
  const { portraitAddress, factionColor } = resolveOfficerAppearance(
    content,
    contentAddress,
    officerId,
    officer?.factionId ?? '',
  );
  const tile =
    onClick === undefined
      ? createElement('div', 'officer-tile')
      : createButton({
          className: `officer-tile ${isSelected ? 'is-selected' : ''}`,
          ariaPressed: isSelected,
          disabled: isDisabled,
          onClick,
          ...(focusKey === undefined ? {} : { focusKey }),
        });
  const text = createElement('span', 'officer-tile-text');
  text.append(
    createElement('strong', 'officer-tile-name', name),
    createElement(
      'small',
      'officer-tile-meta',
      `${troopName}｜${formatInteger(officer?.troops ?? 0)}／${formatInteger(officer?.troopLimit ?? 0)}`,
    ),
  );
  tile.append(
    createPortraitBox(portraitAddress, getSurnameInitial(name, content), factionColor),
    text,
    createElement('span', 'officer-tile-note', note),
  );
  return tile;
}
