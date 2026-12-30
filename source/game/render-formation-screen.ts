import type { BattlePosition, BattleSide } from '../contracts/battle.ts';
import type { Character, ContentProblem, Faction, GameContent, TroopType } from '../contracts/content.ts';
import { formatWording } from '../content/wording.ts';
import { attachBattlefieldBackground } from './battlefield-background.ts';
import {
  formatInteger,
  getSurnameInitial,
  resolvePortraitAddress,
} from './battle-formatters.ts';
import { createButton, createElement, createPortraitBox } from './element-helpers.ts';
import { findUnitAtPosition, type FormationState, type FormationUnit } from './formation-state.ts';
import { createProblemsControl } from './render-problems-panel.ts';

export type FormationScreenOptions = {
  content: GameContent;
  contentAddress: string;
  formation: FormationState;
  playerSide?: BattleSide;
  screenTitle?: string;
  problems: ContentProblem[];
  problemsExpanded: boolean;
  errorMessage: string | null;
  onToggleProblems: () => void;
  onClickPlayerSlot: (position: BattlePosition) => void;
  onResetFormation: () => void;
  onStartBattle: () => void;
  onReturnToTitle?: () => void;
};

type FormationLookup = {
  content: GameContent;
  charactersById: Map<string, Character>;
  troopTypesById: Map<string, TroopType>;
  factionsById: Map<string, Faction>;
};

function createLookup(content: GameContent): FormationLookup {
  const charactersById = new Map<string, Character>();
  for (const character of content.characters) {
    charactersById.set(character.id, character);
  }
  const troopTypesById = new Map<string, TroopType>();
  for (const troopType of content.troopTypes) {
    troopTypesById.set(troopType.id, troopType);
  }
  const factionsById = new Map<string, Faction>();
  for (const faction of content.factions) {
    factionsById.set(faction.id, faction);
  }
  return { content, charactersById, troopTypesById, factionsById };
}

function rowLabel(row: 'front' | 'back'): string {
  return row === 'front' ? '前排' : '後排';
}

function resolveUnitName(unit: FormationUnit, lookup: FormationLookup): string {
  return unit.name ?? lookup.charactersById.get(unit.characterId)?.name ?? unit.characterId;
}

function buildFormationUnitBody(
  unit: FormationUnit,
  isPlayerSide: boolean,
  isSelected: boolean,
  lookup: FormationLookup,
  contentAddress: string,
): HTMLElement {
  const character = lookup.charactersById.get(unit.characterId);
  const troopTypeId = unit.troopTypeId ?? character?.troopTypeId ?? '';
  const troopType = lookup.troopTypesById.get(troopTypeId);
  const factionId = unit.factionId ?? character?.factionId ?? '';
  const faction = lookup.factionsById.get(factionId);
  const abilities = unit.abilities ?? character?.abilities;
  const strongAgainst =
    troopType !== undefined && troopType.strongAgainst !== ''
      ? lookup.troopTypesById.get(troopType.strongAgainst)?.name ?? ''
      : '';

  const name = resolveUnitName(unit, lookup);
  const portraitAddress =
    character === undefined ? null : resolvePortraitAddress(contentAddress, character.portrait);

  const cardInner = createElement('div', 'formation-unit-inner');
  cardInner.append(
    createPortraitBox(
      portraitAddress,
      getSurnameInitial(name, lookup.content),
      faction?.color ?? '#6b6b6b',
    ),
  );

  const details = createElement('div', 'formation-unit-details');
  const header = createElement('div', 'unit-card-header');
  header.append(
    createElement('span', 'unit-name', name),
    createElement('span', 'troop-badge', troopType?.name ?? ''),
  );
  if (isSelected) {
    header.append(createElement('span', 'status-pill status-pill-selected', '已選取'));
  }
  details.append(header);

  if (abilities !== undefined) {
    const troopsLine =
      character === undefined
        ? `兵力 ${formatInteger(unit.troops)}`
        : formatWording(lookup.content, 'formation-troops-leadership', {
            troops: formatInteger(unit.troops),
            leadership: String(character.leadership),
          });
    details.append(
      createElement('div', 'formation-meta-line', troopsLine),
      createElement(
        'div',
        'formation-meta-line',
        `攻${abilities.attack} 防${abilities.defense} 知${abilities.intellect} 速${abilities.speed}`,
      ),
    );
  }

  const traitParts: string[] = [];
  if (troopType !== undefined) {
    traitParts.push(`特性：${troopType.trait.name}`);
  }
  if (strongAgainst !== '') {
    traitParts.push(`剋制：${strongAgainst}`);
  }
  if (isPlayerSide && isSelected) {
    traitParts.push('再點可取消');
  }
  details.append(createElement('div', 'formation-meta-line', traitParts.join('｜')));

  cardInner.append(details);
  return cardInner;
}

function buildFormationColumn(
  isPlayerSide: boolean,
  row: 'front' | 'back',
  columnsPerRow: number,
  units: FormationUnit[],
  selectedUnitId: string | null,
  lookup: FormationLookup,
  contentAddress: string,
  onClickPlayerSlot: (position: BattlePosition) => void,
): HTMLElement {
  const visualSide = isPlayerSide ? 'attacker' : 'defender';
  const columnElement = createElement('div', `battlefield-column side-${visualSide}`);
  const titleText = `${isPlayerSide ? '我方' : '敵方'}${rowLabel(row)}`;
  columnElement.append(createElement('h3', 'column-heading', titleText));

  const slotList = createElement('div', 'slot-list');
  slotList.style.gridTemplateRows = `repeat(${columnsPerRow}, minmax(0, 1fr))`;
  for (let columnIndex = 0; columnIndex < columnsPerRow; columnIndex += 1) {
    const position: BattlePosition = { row, column: columnIndex };
    const unit = findUnitAtPosition(units, position);
    const slotNumber = columnIndex + 1;

    if (isPlayerSide) {
      const isSelected = unit !== undefined && unit.unitId === selectedUnitId;
      const canClickEmpty = unit === undefined && selectedUnitId !== null;
      const buttonClass = [
        'formation-slot',
        unit === undefined ? 'formation-slot-empty' : 'formation-slot-occupied',
        isSelected ? 'is-selected' : '',
        canClickEmpty ? 'is-move-target' : '',
        selectedUnitId !== null && unit !== undefined && !isSelected ? 'is-swap-target' : '',
      ]
        .filter((part) => part !== '')
        .join(' ');

      const slotLabel =
        unit === undefined
          ? `${titleText} 第 ${slotNumber} 格，空位`
          : `${titleText} 第 ${slotNumber} 格，${resolveUnitName(unit, lookup)}`;

      const button = createButton({
        className: buttonClass,
        disabled: unit === undefined && selectedUnitId === null,
        focusKey: `formation-player-${row}-${columnIndex}`,
        ariaLabel: slotLabel,
        ariaPressed: unit !== undefined ? isSelected : false,
        onClick: () => onClickPlayerSlot(position),
      });

      if (unit === undefined) {
        button.append(
          createElement(
            'span',
            'empty-slot-label',
            canClickEmpty ? `移至${rowLabel(row)}第 ${slotNumber} 格` : `${rowLabel(row)}空位 ${slotNumber}`,
          ),
        );
      } else {
        button.append(buildFormationUnitBody(unit, true, isSelected, lookup, contentAddress));
      }
      slotList.append(button);
    } else {
      const slotCard = createElement(
        'div',
        unit === undefined
          ? 'formation-slot formation-slot-empty formation-slot-readonly'
          : 'formation-slot formation-slot-occupied formation-slot-readonly',
      );
      if (unit === undefined) {
        slotCard.append(createElement('span', 'empty-slot-label', `${rowLabel(row)}空位 ${slotNumber}`));
      } else {
        slotCard.append(buildFormationUnitBody(unit, false, false, lookup, contentAddress));
      }
      slotList.append(slotCard);
    }
  }

  columnElement.append(slotList);
  return columnElement;
}

export function renderFormationScreen(
  container: HTMLElement,
  options: FormationScreenOptions,
): void {
  const {
    content,
    contentAddress,
    formation,
    problems,
    problemsExpanded,
    errorMessage,
    onToggleProblems,
    onClickPlayerSlot,
    onResetFormation,
    onStartBattle,
    onReturnToTitle,
  } = options;
  const playerSide: BattleSide = options.playerSide ?? 'attacker';
  const lookup = createLookup(content);

  const playerUnits = playerSide === 'attacker' ? formation.attacker : formation.defender;
  const enemyUnits = playerSide === 'attacker' ? formation.defender : formation.attacker;
  const playerRoleLabel = playerSide === 'attacker' ? '進攻方' : '防守方';
  const enemyRoleLabel = playerSide === 'attacker' ? '防守方' : '進攻方';

  const shell = createElement('div', 'game-shell formation-shell');

  const topBar = createElement('header', 'top-bar');
  const headingGroup = createElement('div', 'heading-group');
  headingGroup.append(
    createElement('span', 'emblem-mark'),
    createElement(
      'h1',
      'screen-title',
      options.screenTitle ?? formatWording(content, 'formation-screen-title', { title: content.name }),
    ),
  );
  topBar.append(headingGroup);

  const topControls = createElement('div', 'top-controls');
  const problemsControl = createProblemsControl(problems, problemsExpanded, onToggleProblems);
  if (problemsControl !== null) {
    topControls.append(problemsControl);
  }
  if (onReturnToTitle !== undefined) {
    topControls.append(
      createButton({
        className: 'secondary-button',
        text: '回到標題',
        focusKey: 'formation-return-title',
        onClick: onReturnToTitle,
      }),
    );
  }
  topControls.append(
    createButton({
      className: 'secondary-button',
      text: formatWording(content, 'formation-reset-button', {}),
      focusKey: 'reset-formation',
      onClick: onResetFormation,
    }),
    createButton({
      className: 'primary-button',
      text: formatWording(content, 'formation-start-battle', {}),
      focusKey: 'start-battle',
      disabled: formation.attacker.length === 0 || formation.defender.length === 0,
      onClick: onStartBattle,
    }),
  );
  topBar.append(topControls);
  shell.append(topBar);

  const selectedUnit =
    formation.selectedUnitId === null
      ? undefined
      : playerUnits.find((unit) => unit.unitId === formation.selectedUnitId);
  const selectedName =
    selectedUnit === undefined ? null : resolveUnitName(selectedUnit, lookup);

  const guidanceBar = createElement('div', 'guidance-bar');
  guidanceBar.setAttribute('aria-live', 'polite');
  const guidanceText =
    selectedName === null
      ? formatWording(content, 'formation-guidance-idle', { role: playerRoleLabel })
      : formatWording(content, 'formation-guidance-selected', { name: selectedName });
  guidanceBar.append(createElement('p', 'guidance-text', guidanceText));
  if (errorMessage !== null) {
    guidanceBar.append(createElement('p', 'inline-error', errorMessage));
  }
  shell.append(guidanceBar);

  const battlefield = createElement('section', 'battlefield-board');
  battlefield.setAttribute('aria-label', formatWording(content, 'formation-board-label', {}));
  attachBattlefieldBackground(battlefield, contentAddress, content);

  const columnsPerRow = content.battleSettings.columnsPerRow;

  const playerGroup = createElement('div', 'side-group side-group-attacker');
  playerGroup.append(createElement('h2', 'side-heading', `我方陣營（${playerRoleLabel}・可調整）`));
  const playerColumns = createElement('div', 'side-columns');
  playerColumns.append(
    buildFormationColumn(
      true,
      'back',
      columnsPerRow,
      playerUnits,
      formation.selectedUnitId,
      lookup,
      contentAddress,
      onClickPlayerSlot,
    ),
    buildFormationColumn(
      true,
      'front',
      columnsPerRow,
      playerUnits,
      formation.selectedUnitId,
      lookup,
      contentAddress,
      onClickPlayerSlot,
    ),
  );
  playerGroup.append(playerColumns);

  const centerDivider = createElement('div', 'battlefield-divider');
  centerDivider.setAttribute('aria-hidden', 'true');
  centerDivider.append(
    createElement('span', 'divider-crest', formatWording(content, 'formation-divider-crest', {})),
  );

  const enemyGroup = createElement('div', 'side-group side-group-defender');
  enemyGroup.append(createElement('h2', 'side-heading', `敵方陣營（${enemyRoleLabel}・預覽）`));
  const enemyColumns = createElement('div', 'side-columns');
  enemyColumns.append(
    buildFormationColumn(
      false,
      'front',
      columnsPerRow,
      enemyUnits,
      null,
      lookup,
      contentAddress,
      onClickPlayerSlot,
    ),
    buildFormationColumn(
      false,
      'back',
      columnsPerRow,
      enemyUnits,
      null,
      lookup,
      contentAddress,
      onClickPlayerSlot,
    ),
  );
  enemyGroup.append(enemyColumns);

  battlefield.append(playerGroup, centerDivider, enemyGroup);
  shell.append(battlefield);

  container.replaceChildren(shell);
}
