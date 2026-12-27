import type { BattlePosition, BattleSide } from '../contracts/battle.ts';
import type { Character, ContentProblem, Faction, GameContent, TroopType } from '../contracts/content.ts';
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
  problems: ContentProblem[];
  problemsExpanded: boolean;
  errorMessage: string | null;
  onToggleProblems: () => void;
  onClickAttackerSlot: (position: BattlePosition) => void;
  onResetFormation: () => void;
  onStartBattle: () => void;
};

type FormationLookup = {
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
  return { charactersById, troopTypesById, factionsById };
}

function rowLabel(row: 'front' | 'back'): string {
  return row === 'front' ? '前排' : '後排';
}

function buildFormationUnitBody(
  unit: FormationUnit,
  side: BattleSide,
  isSelected: boolean,
  lookup: FormationLookup,
  contentAddress: string,
): HTMLElement {
  const character = lookup.charactersById.get(unit.characterId);
  const troopType =
    character === undefined ? undefined : lookup.troopTypesById.get(character.troopTypeId);
  const faction = character === undefined ? undefined : lookup.factionsById.get(character.factionId);
  const strongAgainst =
    troopType !== undefined && troopType.strongAgainst !== ''
      ? lookup.troopTypesById.get(troopType.strongAgainst)?.name ?? ''
      : '';

  const name = character?.name ?? unit.characterId;
  const portraitAddress =
    character === undefined ? null : resolvePortraitAddress(contentAddress, character.portrait);

  const cardInner = createElement('div', 'formation-unit-inner');
  cardInner.append(
    createPortraitBox(portraitAddress, getSurnameInitial(name), faction?.color ?? '#6b6b6b'),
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

  if (character !== undefined) {
    const troopsRow = createElement(
      'div',
      'formation-meta-line',
      `兵力 ${formatInteger(character.startingTroopLimit)}｜攻${character.abilities.attack} 防${character.abilities.defense} 知${character.abilities.intellect} 速${character.abilities.speed}`,
    );
    details.append(troopsRow);
  }

  const traitParts: string[] = [];
  if (troopType !== undefined) {
    traitParts.push(`特性：${troopType.trait.name}`);
  }
  if (strongAgainst !== '') {
    traitParts.push(`剋制：${strongAgainst}`);
  }
  if (side === 'attacker' && isSelected) {
    traitParts.push('再點可取消');
  }
  details.append(createElement('div', 'formation-meta-line', traitParts.join('｜')));

  cardInner.append(details);
  return cardInner;
}

function buildFormationColumn(
  side: BattleSide,
  row: 'front' | 'back',
  columnsPerRow: number,
  units: FormationUnit[],
  selectedUnitId: string | null,
  lookup: FormationLookup,
  contentAddress: string,
  onClickAttackerSlot: (position: BattlePosition) => void,
): HTMLElement {
  const columnElement = createElement('div', `battlefield-column side-${side}`);
  const titleText = `${side === 'attacker' ? '我方' : '敵方'}${rowLabel(row)}`;
  columnElement.append(createElement('h3', 'column-heading', titleText));

  const slotList = createElement('div', 'slot-list');
  slotList.style.gridTemplateRows = `repeat(${columnsPerRow}, minmax(0, 1fr))`;
  for (let columnIndex = 0; columnIndex < columnsPerRow; columnIndex += 1) {
    const position: BattlePosition = { row, column: columnIndex };
    const unit = findUnitAtPosition(units, position);
    const slotNumber = columnIndex + 1;

    if (side === 'attacker') {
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
          : `${titleText} 第 ${slotNumber} 格，${lookup.charactersById.get(unit.characterId)?.name ?? unit.characterId}`;

      const button = createButton({
        className: buttonClass,
        disabled: unit === undefined && selectedUnitId === null,
        focusKey: `formation-attacker-${row}-${columnIndex}`,
        ariaLabel: slotLabel,
        ariaPressed: unit !== undefined ? isSelected : false,
        onClick: () => onClickAttackerSlot(position),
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
        button.append(buildFormationUnitBody(unit, side, isSelected, lookup, contentAddress));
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
        slotCard.append(buildFormationUnitBody(unit, side, false, lookup, contentAddress));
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
    onClickAttackerSlot,
    onResetFormation,
    onStartBattle,
  } = options;
  const lookup = createLookup(content);

  const shell = createElement('div', 'game-shell formation-shell');

  const topBar = createElement('header', 'top-bar');
  const headingGroup = createElement('div', 'heading-group');
  headingGroup.append(
    createElement('span', 'kamon-mark'),
    createElement('h1', 'screen-title', `${content.name}｜布陣`),
  );
  topBar.append(headingGroup);

  const topControls = createElement('div', 'top-controls');
  const problemsControl = createProblemsControl(problems, problemsExpanded, onToggleProblems);
  if (problemsControl !== null) {
    topControls.append(problemsControl);
  }
  topControls.append(
    createButton({
      className: 'secondary-button',
      text: '重設布陣',
      focusKey: 'reset-formation',
      onClick: onResetFormation,
    }),
    createButton({
      className: 'primary-button',
      text: '開始合戰',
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
      : formation.attacker.find((unit) => unit.unitId === formation.selectedUnitId);
  const selectedName =
    selectedUnit === undefined
      ? null
      : (lookup.charactersById.get(selectedUnit.characterId)?.name ?? selectedUnit.characterId);

  const guidanceBar = createElement('div', 'guidance-bar');
  guidanceBar.setAttribute('aria-live', 'polite');
  const guidanceText =
    selectedName === null
      ? '玩家為進攻方。先點選一名我方武將，再點選我方空格移動或點選其他武將交換位置。'
      : `已選取「${selectedName}」。請點選我方空格移動、點選另一名我方武將交換位置，或按 Esc 取消。`;
  guidanceBar.append(createElement('p', 'guidance-text', guidanceText));
  if (errorMessage !== null) {
    guidanceBar.append(createElement('p', 'inline-error', errorMessage));
  }
  shell.append(guidanceBar);

  const battlefield = createElement('section', 'battlefield-board');
  battlefield.setAttribute('aria-label', '布陣配置區');

  const columnsPerRow = content.battleSettings.columnsPerRow;

  const attackerGroup = createElement('div', 'side-group side-group-attacker');
  attackerGroup.append(createElement('h2', 'side-heading', '我方陣營（進攻方・可調整）'));
  const attackerColumns = createElement('div', 'side-columns');
  attackerColumns.append(
    buildFormationColumn(
      'attacker',
      'back',
      columnsPerRow,
      formation.attacker,
      formation.selectedUnitId,
      lookup,
      contentAddress,
      onClickAttackerSlot,
    ),
    buildFormationColumn(
      'attacker',
      'front',
      columnsPerRow,
      formation.attacker,
      formation.selectedUnitId,
      lookup,
      contentAddress,
      onClickAttackerSlot,
    ),
  );
  attackerGroup.append(attackerColumns);

  const centerDivider = createElement('div', 'battlefield-divider');
  centerDivider.setAttribute('aria-hidden', 'true');
  centerDivider.append(createElement('span', 'divider-crest', '陣'));

  const defenderGroup = createElement('div', 'side-group side-group-defender');
  defenderGroup.append(createElement('h2', 'side-heading', '敵方陣營（防守方・預覽）'));
  const defenderColumns = createElement('div', 'side-columns');
  defenderColumns.append(
    buildFormationColumn(
      'defender',
      'front',
      columnsPerRow,
      formation.defender,
      null,
      lookup,
      contentAddress,
      onClickAttackerSlot,
    ),
    buildFormationColumn(
      'defender',
      'back',
      columnsPerRow,
      formation.defender,
      null,
      lookup,
      contentAddress,
      onClickAttackerSlot,
    ),
  );
  defenderGroup.append(defenderColumns);

  battlefield.append(attackerGroup, centerDivider, defenderGroup);
  shell.append(battlefield);

  container.replaceChildren(shell);
}
