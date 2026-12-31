import { effectKinds } from '../content/effect-kinds.ts';
import type { ItemCategory, ItemEffect, PersonalSkill } from '../contracts/adventure.ts';
import type { AbilityName, AttackReach, TraitKind } from '../contracts/content.ts';
import { effectLabels } from '../content/effect-labels.ts';
import type { EditableFile, SimulationResult } from '../contracts/editor.ts';
import { describeImagePath } from './character-metrics.ts';
import {
  type EditorState,
  findEntryById,
  getCollectionEntries,
  getFileData,
  getPathValue,
  isEntryAdded,
  isFieldModified,
  isFileReadable,
  isPlainObject,
} from './editor-state.ts';
import { createButton, createElement, createImagePreview } from './element-helpers.ts';
import {
  abilityLabels,
  abilityOrder,
  armyBonusLabels,
  attackAbilityLabels,
  attackReachLabels,
  itemCategoryMetadata,
  itemEffectCategoryMap,
  itemEffectKindLabels,
  personalSkillKindLabels,
  traitKindLabels,
} from './field-catalog.ts';
import { formatPercent } from './percentage.ts';
import type { ProblemTarget } from './problem-navigation.ts';
import { findReferences } from './reference-finder.ts';
import {
  createFieldShell,
  renderCheckboxField,
  renderColorField,
  renderNullableNumberField,
  renderNumberField,
  renderReadOnlyField,
  renderSelectField,
  renderSliderField,
  renderTextField,
  type SelectOptionItem,
} from './render-field.ts';
import { renderSimulationPanel } from './render-simulation-panel.ts';
import { filterSettingsByQuery } from './search.ts';

const battleEffectChoices: SelectOptionItem[] = effectKinds.map((value) => ({
  value,
  label: effectLabels[value],
}));

export type ValuesPanelOptions = {
  state: EditorState;
  section: EditableFile;
  selectedEntryId: string | null;
  searchQuery: string;
  contentAddress: string;
  simulationRunning: boolean;
  simulationResult: SimulationResult | null;
  simulationError: string | null;
  onSelectEntry: (entryId: string) => void;
  onUpdateField: (
    file: EditableFile,
    entryId: string | null,
    fieldPath: string,
    value: unknown,
  ) => void;
  onUpdateMultipleFields: (
    file: EditableFile,
    entryId: string | null,
    updates: Array<{ fieldPath: string; value: unknown }>,
  ) => void;
  onRevertField: (file: EditableFile, entryId: string | null, fieldPath: string) => void;
  onRevertMultipleFields: (
    file: EditableFile,
    entryId: string | null,
    fieldPaths: string[],
  ) => void;
  onOpenImagePicker: (options: {
    title: string;
    currentPath: string;
    fallbackText: string;
    onSelect: (imagePath: string) => void;
  }) => void;
  onRunSimulation: () => void;
  onJumpToProblem: (target: ProblemTarget) => void;
};

function readString(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  return typeof value === 'string' ? value : '';
}

function readNumber(record: Record<string, unknown>, key: string, fallback: number): number {
  const value = record[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function readBoolean(record: Record<string, unknown>, key: string): boolean {
  return record[key] === true;
}

function buildOptionsFromCollection(state: EditorState, file: EditableFile): SelectOptionItem[] {
  return getCollectionEntries(state, file)
    .filter((entry) => typeof entry['id'] === 'string')
    .map((entry) => {
      const entryId = entry['id'] as string;
      const name = typeof entry['name'] === 'string' && entry['name'].trim().length > 0
        ? entry['name']
        : entryId;
      return { value: entryId, label: name };
    });
}

function renderReferenceSection(state: EditorState, file: EditableFile, entryId: string): HTMLElement {
  const card = createElement('section', 'editor-card reference-card');
  card.append(createElement('h3', 'section-title', '引用關係（唯讀）'));
  const references = findReferences(state, file, entryId);
  if (references.length === 0) {
    card.append(createElement('p', 'empty-hint', '目前沒有其他內容引用此項目，可以刪除。'));
  } else {
    card.append(
      createElement(
        'p',
        'reference-warning',
        '此項目仍被以下內容引用，為避免遊戲資料失效而無法刪除：',
      ),
    );
    const list = createElement('ul', 'reference-list');
    for (const reference of references) {
      list.append(createElement('li', 'reference-item', `${reference.source}：${reference.detail}`));
    }
    card.append(list);
  }
  return card;
}

function buildAdvantageChainText(troopTypes: Record<string, unknown>[]): string {
  const nameById = new Map<string, string>();
  const targetById = new Map<string, string>();
  const incomingCount = new Map<string, number>();
  for (const troop of troopTypes) {
    const troopId = readString(troop, 'id');
    if (troopId.length === 0) continue;
    nameById.set(troopId, readString(troop, 'name') || troopId);
    targetById.set(troopId, readString(troop, 'strongAgainst'));
    incomingCount.set(troopId, 0);
  }

  for (const targetId of targetById.values()) {
    if (incomingCount.has(targetId)) {
      incomingCount.set(targetId, (incomingCount.get(targetId) ?? 0) + 1);
    }
  }

  const orderedStarts = [
    ...[...nameById.keys()].filter((troopId) => (incomingCount.get(troopId) ?? 0) === 0),
    ...[...nameById.keys()].filter((troopId) => (incomingCount.get(troopId) ?? 0) > 0),
  ];

  const visited = new Set<string>();
  const segments: string[] = [];

  for (const startId of orderedStarts) {
    if (visited.has(startId)) continue;
    const firstTarget = targetById.get(startId) ?? '';
    if (firstTarget === '' || !nameById.has(firstTarget)) {
      visited.add(startId);
      continue;
    }
    const chain: string[] = [];
    let cursor = startId;
    const localSeen = new Set<string>();
    while (cursor !== '' && nameById.has(cursor) && !localSeen.has(cursor)) {
      localSeen.add(cursor);
      visited.add(cursor);
      chain.push(nameById.get(cursor)!);
      cursor = targetById.get(cursor) ?? '';
    }
    if (cursor !== '' && nameById.has(cursor)) {
      chain.push(nameById.get(cursor)!);
    }
    if (chain.length > 1) {
      segments.push(chain.join(' → '));
    }
  }

  return segments.length > 0 ? segments.join('　｜　') : '目前未設定兵種相剋關係';
}

function renderTroopTypesSection(options: ValuesPanelOptions): HTMLElement {
  const { state, selectedEntryId } = options;
  const troopTypes = getCollectionEntries(state, 'troop-types.json');
  const wrapper = createElement('div', 'editor-form-stack');

  const overviewCard = createElement('section', 'editor-card');
  overviewCard.append(createElement('h3', 'section-title', '兵種比較表與相剋關係'));

  const chainBanner = createElement('div', 'advantage-chain-banner');
  chainBanner.append(
    createElement('span', 'advantage-chain-label', '目前相剋循環：'),
    createElement('strong', 'advantage-chain-text', buildAdvantageChainText(troopTypes)),
  );
  overviewCard.append(chainBanner);

  const table = createElement('table', 'editor-table troop-comparison-table');
  const head = createElement('thead');
  const headRow = createElement('tr');
  for (const heading of ['兵種', '攻擊', '防禦', '基本待機', '攻擊範圍', '無視防禦', '特性', '相剋對象']) {
    headRow.append(createElement('th', '', heading));
  }
  head.append(headRow);

  const body = createElement('tbody');
  const troopChoices: SelectOptionItem[] = [
    { value: '', label: '無相剋對象' },
    ...buildOptionsFromCollection(state, 'troop-types.json'),
  ];

  for (const troop of troopTypes) {
    const troopId = readString(troop, 'id');
    const troopName = readString(troop, 'name') || troopId;
    const isSelected = troopId === selectedEntryId;
    const tableRow = createElement('tr', isSelected ? 'is-selected-row' : '');

    const nameCell = createElement('td');
    nameCell.append(
      createButton({
        className: 'table-select-button',
        text: troopName,
        ariaPressed: isSelected,
        onClick: () => options.onSelectEntry(troopId),
      }),
    );

    const reach = readString(troop, 'attackReach') as AttackReach;
    const trait = isPlainObject(troop['trait']) ? troop['trait'] : {};
    const strongAgainst = readString(troop, 'strongAgainst');

    const advantageCell = createElement('td');
    const advantageSelect = document.createElement('select');
    advantageSelect.className = 'editor-select compact-select';
    advantageSelect.setAttribute('aria-label', `${troopName}相剋對象`);
    for (const choice of troopChoices) {
      if (choice.value === troopId) continue;
      const optionElement = document.createElement('option');
      optionElement.value = choice.value;
      optionElement.textContent = choice.label;
      advantageSelect.append(optionElement);
    }
    advantageSelect.value = strongAgainst;
    advantageSelect.addEventListener('change', () => {
      options.onUpdateField('troop-types.json', troopId, 'strongAgainst', advantageSelect.value);
    });
    advantageCell.append(advantageSelect);

    tableRow.append(
      nameCell,
      createElement('td', '', String(readNumber(troop, 'attack', 0))),
      createElement('td', '', String(readNumber(troop, 'defense', 0))),
      createElement('td', '', String(readNumber(troop, 'baseWait', 0))),
      createElement('td', '', attackReachLabels[reach] ?? '—'),
      createElement('td', '', formatPercent(readNumber(troop, 'ignoredDefenseShare', 0))),
      createElement(
        'td',
        '',
        `${readString(trait, 'name') || '—'}（冷卻 ${readNumber(trait, 'cooldown', 0)}）`,
      ),
      advantageCell,
    );
    body.append(tableRow);
  }
  table.append(head, body);
  overviewCard.append(table);
  wrapper.append(overviewCard);

  const selected =
    selectedEntryId === null ? undefined : findEntryById(troopTypes, selectedEntryId);
  if (selected === undefined || selectedEntryId === null) {
    wrapper.append(createElement('p', 'empty-hint', '請從清單或比較表選擇一個兵種進行編輯。'));
    return wrapper;
  }

  const isAdded = isEntryAdded(state, 'troop-types.json', selectedEntryId);
  const revertHandler = (fieldPath: string) =>
    !isAdded && isFieldModified(state, 'troop-types.json', selectedEntryId, fieldPath)
      ? { onRevert: () => options.onRevertField('troop-types.json', selectedEntryId, fieldPath) }
      : {};

  const detailCard = createElement('section', 'editor-card');
  detailCard.append(createElement('h3', 'section-title', `兵種設定：${readString(selected, 'name')}`));
  const detailGrid = createElement('div', 'field-grid');
  detailGrid.append(
    renderReadOnlyField({
      fieldPath: 'id',
      label: '固定代號',
      value: selectedEntryId,
      description: '建立後不可修改代號，因為存檔與其他內容會以此代號引用。',
    }),
    renderTextField({
      fieldPath: 'name',
      label: '兵種名稱',
      value: readString(selected, 'name'),
      description: '顯示於武將與合戰畫面中的兵種名稱。',
      isModified: isFieldModified(state, 'troop-types.json', selectedEntryId, 'name'),
      onChange: (next) => options.onUpdateField('troop-types.json', selectedEntryId, 'name', next),
      ...revertHandler('name'),
    }),
    renderNumberField({
      fieldPath: 'attack',
      label: '基礎攻擊',
      value: readNumber(selected, 'attack', 50),
      unit: '點',
      rangeText: '1 以上整數',
      description: '合戰中套用能力加成前的兵種基礎攻擊力。',
      minimum: 1,
      step: 1,
      isInteger: true,
      isModified: isFieldModified(state, 'troop-types.json', selectedEntryId, 'attack'),
      onChange: (next) => options.onUpdateField('troop-types.json', selectedEntryId, 'attack', next),
      ...revertHandler('attack'),
    }),
    renderNumberField({
      fieldPath: 'defense',
      label: '基礎防禦',
      value: readNumber(selected, 'defense', 20),
      unit: '點',
      rangeText: '0 以上整數',
      description: '合戰中套用能力加成前的兵種基礎防禦力。',
      minimum: 0,
      step: 1,
      isInteger: true,
      isModified: isFieldModified(state, 'troop-types.json', selectedEntryId, 'defense'),
      onChange: (next) => options.onUpdateField('troop-types.json', selectedEntryId, 'defense', next),
      ...revertHandler('defense'),
    }),
    renderNumberField({
      fieldPath: 'baseWait',
      label: '基本待機',
      value: readNumber(selected, 'baseWait', 100),
      unit: '刻度',
      rangeText: '1 以上整數',
      description: '扣除速度減免前的行動間隔，越小越快出手。',
      minimum: 1,
      step: 5,
      isInteger: true,
      isModified: isFieldModified(state, 'troop-types.json', selectedEntryId, 'baseWait'),
      onChange: (next) => options.onUpdateField('troop-types.json', selectedEntryId, 'baseWait', next),
      ...revertHandler('baseWait'),
    }),
    renderSelectField({
      fieldPath: 'attackReach',
      label: '普通攻擊範圍',
      value: readString(selected, 'attackReach'),
      choices: [
        { value: 'front', label: attackReachLabels.front },
        { value: 'all', label: attackReachLabels.all },
      ],
      description: '選「前排」時，後排武將的正前方沒有存活友軍才會被打到；選「全部」可直接攻擊後排。',
      isModified: isFieldModified(state, 'troop-types.json', selectedEntryId, 'attackReach'),
      onChange: (next) =>
        options.onUpdateField('troop-types.json', selectedEntryId, 'attackReach', next),
      ...revertHandler('attackReach'),
    }),
    renderSelectField({
      fieldPath: 'attackAbility',
      label: '攻擊依據能力',
      value: readString(selected, 'attackAbility'),
      choices: [
        { value: 'attack', label: attackAbilityLabels.attack },
        { value: 'intellect', label: attackAbilityLabels.intellect },
      ],
      description: '決定此兵種在合戰與個人戰中依「攻擊」或「知力」計算傷害。',
      isModified: isFieldModified(state, 'troop-types.json', selectedEntryId, 'attackAbility'),
      onChange: (next) =>
        options.onUpdateField('troop-types.json', selectedEntryId, 'attackAbility', next),
      ...revertHandler('attackAbility'),
    }),
    renderSelectField({
      fieldPath: 'attackEffect',
      label: '普通攻擊特效',
      value: readString(selected, 'attackEffect'),
      choices: battleEffectChoices,
      description: '合戰中普通攻擊的畫面特效和音效。',
      isModified: isFieldModified(state, 'troop-types.json', selectedEntryId, 'attackEffect'),
      onChange: (next) => options.onUpdateField('troop-types.json', selectedEntryId, 'attackEffect', next),
      ...revertHandler('attackEffect'),
    }),
    renderNumberField({
      fieldPath: 'ignoredDefenseShare',
      label: '無視防禦比例',
      value: readNumber(selected, 'ignoredDefenseShare', 0),
      unit: '%',
      rangeText: '0% 至 100%',
      description: '攻擊時忽略目標防禦力的比例（例如陰陽師為 50%）。',
      minimum: 0,
      maximum: 100,
      step: 5,
      isPercent: true,
      isModified: isFieldModified(state, 'troop-types.json', selectedEntryId, 'ignoredDefenseShare'),
      onChange: (next) =>
        options.onUpdateField('troop-types.json', selectedEntryId, 'ignoredDefenseShare', next),
      ...revertHandler('ignoredDefenseShare'),
    }),
    renderSelectField({
      fieldPath: 'strongAgainst',
      label: '剋制兵種',
      value: readString(selected, 'strongAgainst'),
      choices: troopChoices.filter((choice) => choice.value !== selectedEntryId),
      description: '攻擊此目標兵種時會觸發相剋傷害加成。',
      isModified: isFieldModified(state, 'troop-types.json', selectedEntryId, 'strongAgainst'),
      onChange: (next) =>
        options.onUpdateField('troop-types.json', selectedEntryId, 'strongAgainst', next),
      ...revertHandler('strongAgainst'),
    }),
    renderCheckboxField({
      fieldPath: 'canCounter',
      label: '可反擊',
      checkboxText: '受到近戰攻擊且存活時進行反擊',
      checked: readBoolean(selected, 'canCounter'),
      description: '停用後此兵種受到攻擊時不會反擊。',
      isModified: isFieldModified(state, 'troop-types.json', selectedEntryId, 'canCounter'),
      onChange: (next) => options.onUpdateField('troop-types.json', selectedEntryId, 'canCounter', next),
      ...revertHandler('canCounter'),
    }),
    renderCheckboxField({
      fieldPath: 'provokesCounter',
      label: '會引發反擊',
      checkboxText: '普通攻擊命中後會讓可反擊的目標反擊',
      checked: readBoolean(selected, 'provokesCounter'),
      description: '近戰兵種會引發反擊，遠程兵種通常不會引發反擊。',
      isModified: isFieldModified(state, 'troop-types.json', selectedEntryId, 'provokesCounter'),
      onChange: (next) =>
        options.onUpdateField('troop-types.json', selectedEntryId, 'provokesCounter', next),
      ...revertHandler('provokesCounter'),
    }),
  );
  detailCard.append(detailGrid);
  wrapper.append(detailCard);

  const trait = isPlainObject(selected['trait']) ? selected['trait'] : {};
  const traitCard = createElement('section', 'editor-card');
  traitCard.append(createElement('h3', 'section-title', '兵種特性'));
  const traitGrid = createElement('div', 'field-grid');
  traitGrid.append(
    renderSelectField({
      fieldPath: 'trait.kind',
      label: '特性種類',
      value: readString(trait, 'kind'),
      choices: (Object.keys(traitKindLabels) as TraitKind[]).map((kind) => ({
        value: kind,
        label: traitKindLabels[kind],
      })),
      description: '決定特性執行時的戰術行為。',
      isModified: isFieldModified(state, 'troop-types.json', selectedEntryId, 'trait.kind'),
      onChange: (next) => options.onUpdateField('troop-types.json', selectedEntryId, 'trait.kind', next),
      ...revertHandler('trait.kind'),
    }),
    renderSelectField({
      fieldPath: 'trait.effect',
      label: '特性特效',
      value: readString(trait, 'effect'),
      choices: battleEffectChoices,
      description: '使用特性時的畫面特效和音效。',
      isModified: isFieldModified(state, 'troop-types.json', selectedEntryId, 'trait.effect'),
      onChange: (next) => options.onUpdateField('troop-types.json', selectedEntryId, 'trait.effect', next),
      ...revertHandler('trait.effect'),
    }),
    renderTextField({
      fieldPath: 'trait.name',
      label: '特性名稱',
      value: readString(trait, 'name'),
      description: '合戰指令按鈕與戰報中顯示的特性名稱。',
      isModified: isFieldModified(state, 'troop-types.json', selectedEntryId, 'trait.name'),
      onChange: (next) => options.onUpdateField('troop-types.json', selectedEntryId, 'trait.name', next),
      ...revertHandler('trait.name'),
    }),
    renderNumberField({
      fieldPath: 'trait.cooldown',
      label: '特性冷卻',
      value: readNumber(trait, 'cooldown', 1),
      unit: '次行動',
      rangeText: '0 以上整數',
      description: '使用特性後需經過幾次自身行動才能再次使用。',
      minimum: 0,
      step: 1,
      isInteger: true,
      isModified: isFieldModified(state, 'troop-types.json', selectedEntryId, 'trait.cooldown'),
      onChange: (next) =>
        options.onUpdateField('troop-types.json', selectedEntryId, 'trait.cooldown', next),
      ...revertHandler('trait.cooldown'),
    }),
    renderNumberField({
      fieldPath: 'trait.damageMultiplier',
      label: '特性傷害倍率',
      value: readNumber(trait, 'damageMultiplier', 1),
      unit: '倍',
      rangeText: '大於 0 至 10',
      description: '攻擊型特性施放時套用的傷害倍率。',
      minimum: 0.1,
      maximum: 10,
      step: 0.1,
      isModified: isFieldModified(state, 'troop-types.json', selectedEntryId, 'trait.damageMultiplier'),
      onChange: (next) =>
        options.onUpdateField('troop-types.json', selectedEntryId, 'trait.damageMultiplier', next),
      ...revertHandler('trait.damageMultiplier'),
    }),
  );
  traitCard.append(
    traitGrid,
    renderTextField({
      fieldPath: 'trait.description',
      label: '特性說明',
      value: readString(trait, 'description'),
      description: '說明特性效果，提供給玩家在布陣與合戰時閱讀。',
      multiline: true,
      isModified: isFieldModified(state, 'troop-types.json', selectedEntryId, 'trait.description'),
      onChange: (next) =>
        options.onUpdateField('troop-types.json', selectedEntryId, 'trait.description', next),
      ...revertHandler('trait.description'),
    }),
  );
  wrapper.append(traitCard, renderReferenceSection(state, 'troop-types.json', selectedEntryId));

  return wrapper;
}

function renderSettingsSection(options: ValuesPanelOptions): HTMLElement {
  const { state, section, searchQuery } = options;
  const wrapper = createElement('div', 'editor-form-stack');
  const data = getFileData(state, section);
  if (!isPlainObject(data)) {
    wrapper.append(createElement('p', 'empty-hint', '此設定檔無法讀取。'));
    return wrapper;
  }

  const fields = filterSettingsByQuery(section, searchQuery);
  const card = createElement('section', 'editor-card');
  card.append(
    createElement('h3', 'section-title', `參數設定（共 ${fields.length} 項）`),
  );

  if (fields.length === 0) {
    card.append(createElement('p', 'empty-hint', '找不到符合搜尋條件的數值欄位。'));
    wrapper.append(card);
    return wrapper;
  }

  const grid = createElement('div', 'field-grid');
  for (const definition of fields) {
    const rawValue = getPathValue(data, definition.path);
    const numericValue = typeof rawValue === 'number' && Number.isFinite(rawValue) ? rawValue : 0;
    const isModified = isFieldModified(state, section, null, definition.path);

    grid.append(
      renderNumberField({
        fieldPath: definition.path,
        label: definition.label,
        value: numericValue,
        unit: definition.unit,
        rangeText: definition.rangeText,
        description: definition.description,
        minimum: definition.minimum,
        step: definition.step,
        isInteger: definition.kind === 'integer',
        isPercent: definition.kind === 'percent',
        isModified,
        onChange: (next) => options.onUpdateField(section, null, definition.path, next),
        ...(definition.maximum !== undefined ? { maximum: definition.maximum } : {}),
        ...(isModified
          ? { onRevert: () => options.onRevertField(section, null, definition.path) }
          : {}),
      }),
    );
  }

  if (section === 'strategy-settings.json' && searchQuery.trim() === '') {
    grid.append(renderGarrisonTroopTypeField(options, readString(data, 'garrisonTroopTypeId')));
  }

  card.append(grid);
  wrapper.append(card);
  return wrapper;
}

function renderGarrisonTroopTypeField(options: ValuesPanelOptions, value: string): HTMLElement {
  const file = 'strategy-settings.json';
  const fieldPath = 'garrisonTroopTypeId';
  const isModified = isFieldModified(options.state, file, null, fieldPath);
  return renderSelectField({
    fieldPath,
    label: '守備隊兵種',
    value,
    choices: getCollectionEntries(options.state, 'troop-types.json').map((entry) => ({
      value: readString(entry, 'id'),
      label: readString(entry, 'name'),
    })),
    description: '沒有武將時，由預備兵守城的部隊使用的兵種。',
    isModified,
    onChange: (next) => options.onUpdateField(file, null, fieldPath, next),
    ...(isModified ? { onRevert: () => options.onRevertField(file, null, fieldPath) } : {}),
  });
}

function createDefaultItemEffect(state: EditorState, kind: ItemEffect['kind']): ItemEffect {
  switch (kind) {
    case 'currency':
      return { kind: 'currency' };
    case 'fill-troops':
      return { kind: 'fill-troops' };
    case 'heal-in-duel':
      return { kind: 'heal-in-duel', share: 0.5 };
    case 'raise-ability':
      return { kind: 'raise-ability', amount: 1, usesPerOfficer: 2 };
    case 'raise-all-familiarity':
      return { kind: 'raise-all-familiarity', amount: 5 };
    case 'equip-abilities':
      return { kind: 'equip-abilities', abilities: { attack: 1 }, isPermanent: false };
    case 'army-bonus':
      return { kind: 'army-bonus', bonus: 'experience', share: 0.1 };
    case 'battle-permit': {
      const firstTroop = getCollectionEntries(state, 'troop-types.json')[0];
      const troopTypeId = firstTroop !== undefined ? readString(firstTroop, 'id') : '';
      return { kind: 'battle-permit', troopTypeId };
    }
  }
}

function renderEquipAbilitiesEditor(options: {
  state: EditorState;
  entryId: string;
  abilitiesValue: Record<string, unknown>;
  isAdded: boolean;
  onUpdateField: ValuesPanelOptions['onUpdateField'];
  onRevertField: ValuesPanelOptions['onRevertField'];
}): HTMLElement {
  const container = createElement('div', 'equip-abilities-grid');
  const current: Partial<Record<AbilityName, number>> = {};
  for (const ability of abilityOrder) {
    const raw = options.abilitiesValue[ability];
    if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
      current[ability] = raw;
    }
  }

  for (const ability of abilityOrder) {
    const activeValue = current[ability];
    const row = createElement('div', 'equip-ability-row');

    const checkboxLabel = createElement('label', 'checkbox-control-row');
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = 'editor-checkbox';
    checkbox.checked = activeValue !== undefined;
    checkbox.addEventListener('change', () => {
      const next: Partial<Record<AbilityName, number>> = { ...current };
      if (checkbox.checked) {
        next[ability] = 1;
      } else {
        if (Object.keys(next).length <= 1) {
          checkbox.checked = true;
          return;
        }
        delete next[ability];
      }
      options.onUpdateField('items.json', options.entryId, 'effect.abilities', next);
    });
    checkboxLabel.append(checkbox, createElement('span', 'checkbox-text', abilityLabels[ability]));

    const input = document.createElement('input');
    input.type = 'number';
    input.className = 'editor-input compact-number-input';
    input.min = '1';
    input.max = '9';
    input.step = '1';
    input.disabled = activeValue === undefined;
    input.value = activeValue === undefined ? '' : String(activeValue);
    input.setAttribute('data-field-input', `effect.abilities.${ability}`);
    input.addEventListener('change', () => {
      const parsed = Math.round(Number(input.value));
      if (!Number.isFinite(parsed) || parsed <= 0) return;
      const next: Partial<Record<AbilityName, number>> = { ...current, [ability]: parsed };
      options.onUpdateField('items.json', options.entryId, 'effect.abilities', next);
    });

    row.append(checkboxLabel, input, createElement('span', 'control-unit-suffix', '點'));
    container.append(row);
  }

  const isModified = isFieldModified(options.state, 'items.json', options.entryId, 'effect.abilities');
  return createFieldShell(
    {
      fieldPath: 'effect.abilities',
      label: '裝備能力加成',
      unit: '點',
      rangeText: '至少勾選一項，每項為 1 以上整數',
      description: '武將裝備此道具時提升的能力點數（不增加負擔）。',
      isModified,
      ...(!options.isAdded && isModified
        ? { onRevert: () => options.onRevertField('items.json', options.entryId, 'effect.abilities') }
        : {}),
    },
    container,
  );
}

function renderItemsSection(options: ValuesPanelOptions): HTMLElement {
  const { state, selectedEntryId } = options;
  const wrapper = createElement('div', 'editor-form-stack');
  const item =
    selectedEntryId === null
      ? undefined
      : findEntryById(getCollectionEntries(state, 'items.json'), selectedEntryId);

  if (item === undefined || selectedEntryId === null) {
    wrapper.append(createElement('p', 'empty-hint', '請從左側清單選擇一件道具，或新增道具開始編輯。'));
    return wrapper;
  }

  const isAdded = isEntryAdded(state, 'items.json', selectedEntryId);
  const revertHandler = (fieldPath: string) =>
    !isAdded && isFieldModified(state, 'items.json', selectedEntryId, fieldPath)
      ? { onRevert: () => options.onRevertField('items.json', selectedEntryId, fieldPath) }
      : {};

  const category = (readString(item, 'category') || 'consumable') as ItemCategory;
  const categoryInfo = itemCategoryMetadata[category] ?? itemCategoryMetadata.consumable;
  const name = readString(item, 'name');
  const icon = readString(item, 'icon');
  const effect = isPlainObject(item['effect']) ? item['effect'] : { kind: 'currency' };
  const effectKind = (readString(effect, 'kind') || 'currency') as ItemEffect['kind'];

  const headerCard = createElement('section', `editor-card item-banner-card ${categoryInfo.colorClass}`);
  const headerRow = createElement('div', 'item-header-row');
  headerRow.append(
    createImagePreview({
      contentAddress: options.contentAddress,
      relativePath: icon,
      fallbackText: name || '道',
      sizeClass: 'is-medium',
    }),
  );
  const headerMeta = createElement('div', 'item-header-meta');
  headerMeta.append(
    createElement('span', `item-category-badge ${categoryInfo.colorClass}`, categoryInfo.label),
    createElement('h3', 'section-title', name || '未命名道具'),
    createElement('p', 'section-subtitle', readString(item, 'description') || '尚未填寫道具說明。'),
  );
  headerRow.append(headerMeta);
  headerCard.append(headerRow);
  wrapper.append(headerCard);

  const basicCard = createElement('section', 'editor-card');
  basicCard.append(createElement('h3', 'section-title', '基本資料與圖示'));

  const iconControl = createElement('div', 'image-selector-row');
  const iconInfo = describeImagePath(state, icon);
  iconControl.append(
    createElement('span', 'image-selected-name', icon.trim().length > 0 ? iconInfo.label : '尚未指定圖示'),
    createButton({
      className: 'secondary-button',
      text: '選擇圖示',
      onClick: () =>
        options.onOpenImagePicker({
          title: `選擇「${name || '道具'}」的圖示`,
          currentPath: icon,
          fallbackText: name || '道',
          onSelect: (selectedPath) =>
            options.onUpdateField('items.json', selectedEntryId, 'icon', selectedPath),
        }),
    }),
  );
  const iconButton = iconControl.querySelector('button');
  if (iconButton !== null) {
    iconButton.setAttribute('data-field-input', 'icon');
  }

  const basicGrid = createElement('div', 'field-grid');
  basicGrid.append(
    renderReadOnlyField({
      fieldPath: 'id',
      label: '固定代號',
      value: selectedEntryId,
      description: '建立後不可修改代號，因為存檔與其他內容會以此代號引用。',
    }),
    renderTextField({
      fieldPath: 'name',
      label: '道具名稱',
      value: name,
      description: '顯示在商店、背包與戰報中的道具名稱。',
      isModified: isFieldModified(state, 'items.json', selectedEntryId, 'name'),
      onChange: (next) => options.onUpdateField('items.json', selectedEntryId, 'name', next),
      ...revertHandler('name'),
    }),
    renderSelectField({
      fieldPath: 'effect.kind',
      label: '效果種類',
      value: effectKind,
      choices: (Object.keys(itemEffectKindLabels) as ItemEffect['kind'][]).map((kind) => ({
        value: kind,
        label: `${itemEffectKindLabels[kind]}（${itemCategoryMetadata[itemEffectCategoryMap[kind]].label}）`,
      })),
      description: '變更效果種類時會自動同步道具類別與對應設定欄位。',
      isModified: isFieldModified(state, 'items.json', selectedEntryId, 'effect.kind'),
      onChange: (next) => {
        const nextKind = next as ItemEffect['kind'];
        options.onUpdateMultipleFields('items.json', selectedEntryId, [
          { fieldPath: 'category', value: itemEffectCategoryMap[nextKind] },
          { fieldPath: 'effect', value: createDefaultItemEffect(state, nextKind) },
        ]);
      },
      ...(!isAdded && isFieldModified(state, 'items.json', selectedEntryId, 'effect.kind')
        ? {
            onRevert: () =>
              options.onRevertMultipleFields('items.json', selectedEntryId, ['category', 'effect']),
          }
        : {}),
    }),
    createFieldShell(
      {
        fieldPath: 'icon',
        label: '道具圖示',
        description: '從內容包素材庫選擇道具圖示。',
        isModified: isFieldModified(state, 'items.json', selectedEntryId, 'icon'),
        ...revertHandler('icon'),
      },
      iconControl,
    ),
  );
  basicCard.append(
    basicGrid,
    renderTextField({
      fieldPath: 'description',
      label: '道具說明',
      value: readString(item, 'description'),
      description: '提供給玩家閱讀的道具功能與限制說明。',
      multiline: true,
      isModified: isFieldModified(state, 'items.json', selectedEntryId, 'description'),
      onChange: (next) => options.onUpdateField('items.json', selectedEntryId, 'description', next),
      ...revertHandler('description'),
    }),
  );
  wrapper.append(basicCard);

  const effectCard = createElement('section', 'editor-card');
  effectCard.append(createElement('h3', 'section-title', `效果數值（${itemEffectKindLabels[effectKind]}）`));

  if (effectKind === 'currency') {
    effectCard.append(createElement('p', 'empty-hint', '此道具作為稀有交換貨幣使用，無須設定額外數值。'));
  } else if (effectKind === 'fill-troops') {
    effectCard.append(createElement('p', 'empty-hint', '使用後直接補滿一名武將的兵力至上限，無須設定額外數值。'));
  } else if (effectKind === 'heal-in-duel') {
    effectCard.append(
      renderNumberField({
        fieldPath: 'effect.share',
        label: '回復體力比例',
        value: readNumber(effect, 'share', 0.5),
        unit: '%',
        rangeText: '0% 至 100%',
        description: '在個人戰使用時依最大體力回復的比例。',
        minimum: 0,
        maximum: 100,
        step: 5,
        isPercent: true,
        isModified: isFieldModified(state, 'items.json', selectedEntryId, 'effect.share'),
        onChange: (next) => options.onUpdateField('items.json', selectedEntryId, 'effect.share', next),
        ...revertHandler('effect.share'),
      }),
    );
  } else if (effectKind === 'raise-ability') {
    const grid = createElement('div', 'field-grid');
    grid.append(
      renderNumberField({
        fieldPath: 'effect.amount',
        label: '提升能力點數',
        value: readNumber(effect, 'amount', 1),
        unit: '點',
        rangeText: '1 以上整數',
        description: '使用一次可永久提升指定能力的點數。',
        minimum: 1,
        step: 1,
        isInteger: true,
        isModified: isFieldModified(state, 'items.json', selectedEntryId, 'effect.amount'),
        onChange: (next) => options.onUpdateField('items.json', selectedEntryId, 'effect.amount', next),
        ...revertHandler('effect.amount'),
      }),
      renderNumberField({
        fieldPath: 'effect.usesPerOfficer',
        label: '每人最多使用次數',
        value: readNumber(effect, 'usesPerOfficer', 2),
        unit: '次',
        rangeText: '1 以上整數',
        description: '單一武將在一輪戰役中最多可使用此類道具的次數。',
        minimum: 1,
        step: 1,
        isInteger: true,
        isModified: isFieldModified(state, 'items.json', selectedEntryId, 'effect.usesPerOfficer'),
        onChange: (next) =>
          options.onUpdateField('items.json', selectedEntryId, 'effect.usesPerOfficer', next),
        ...revertHandler('effect.usesPerOfficer'),
      }),
    );
    effectCard.append(grid);
  } else if (effectKind === 'raise-all-familiarity') {
    effectCard.append(
      renderNumberField({
        fieldPath: 'effect.amount',
        label: '提升熟悉度點數',
        value: readNumber(effect, 'amount', 5),
        unit: '點',
        rangeText: '1 以上整數',
        description: '使用後為我方全體在役武將提升的熟悉度。',
        minimum: 1,
        step: 1,
        isInteger: true,
        isModified: isFieldModified(state, 'items.json', selectedEntryId, 'effect.amount'),
        onChange: (next) => options.onUpdateField('items.json', selectedEntryId, 'effect.amount', next),
        ...revertHandler('effect.amount'),
      }),
    );
  } else if (effectKind === 'equip-abilities') {
    const abilitiesValue = isPlainObject(effect['abilities']) ? effect['abilities'] : {};
    effectCard.append(
      renderEquipAbilitiesEditor({
        state,
        entryId: selectedEntryId,
        abilitiesValue,
        isAdded,
        onUpdateField: options.onUpdateField,
        onRevertField: options.onRevertField,
      }),
      renderCheckboxField({
        fieldPath: 'effect.isPermanent',
        label: '不可卸除',
        checkboxText: '裝上後無法卸除或替換（裝備前會再次向玩家確認）',
        checked: readBoolean(effect, 'isPermanent'),
        description: '勾選後此單體裝備會永久鎖定在武將身上。',
        isModified: isFieldModified(state, 'items.json', selectedEntryId, 'effect.isPermanent'),
        onChange: (next) =>
          options.onUpdateField('items.json', selectedEntryId, 'effect.isPermanent', next),
        ...revertHandler('effect.isPermanent'),
      }),
    );
  } else if (effectKind === 'army-bonus') {
    const grid = createElement('div', 'field-grid');
    grid.append(
      renderSelectField({
        fieldPath: 'effect.bonus',
        label: '全軍加成項目',
        value: readString(effect, 'bonus') || 'experience',
        choices: [
          { value: 'experience', label: armyBonusLabels.experience },
          { value: 'income', label: armyBonusLabels.income },
        ],
        description: '一人裝備即可對全軍生效的加成類型。',
        isModified: isFieldModified(state, 'items.json', selectedEntryId, 'effect.bonus'),
        onChange: (next) => options.onUpdateField('items.json', selectedEntryId, 'effect.bonus', next),
        ...revertHandler('effect.bonus'),
      }),
      renderNumberField({
        fieldPath: 'effect.share',
        label: '加成比例',
        value: readNumber(effect, 'share', 0.1),
        unit: '%',
        rangeText: '0% 至 100%',
        description: '裝備後為全軍提供的經驗或收入增加幅度。',
        minimum: 0,
        maximum: 100,
        step: 5,
        isPercent: true,
        isModified: isFieldModified(state, 'items.json', selectedEntryId, 'effect.share'),
        onChange: (next) => options.onUpdateField('items.json', selectedEntryId, 'effect.share', next),
        ...revertHandler('effect.share'),
      }),
    );
    effectCard.append(grid);
  } else if (effectKind === 'battle-permit') {
    effectCard.append(
      renderSelectField({
        fieldPath: 'effect.troopTypeId',
        label: '適用兵種',
        value: readString(effect, 'troopTypeId'),
        choices: buildOptionsFromCollection(state, 'troop-types.json'),
        description: '只有所屬兵種相符的武將才能裝備並觸發此作戰許可證。',
        isModified: isFieldModified(state, 'items.json', selectedEntryId, 'effect.troopTypeId'),
        onChange: (next) =>
          options.onUpdateField('items.json', selectedEntryId, 'effect.troopTypeId', next),
        ...revertHandler('effect.troopTypeId'),
      }),
    );
  }
  wrapper.append(effectCard);

  const priceCard = createElement('section', 'editor-card');
  priceCard.append(createElement('h3', 'section-title', '商店價格'));
  const priceGrid = createElement('div', 'field-grid');
  const goldPrice = typeof item['goldPrice'] === 'number' ? item['goldPrice'] : null;
  const spiritStonePrice =
    typeof item['spiritStonePrice'] === 'number' ? item['spiritStonePrice'] : null;
  priceGrid.append(
    renderNullableNumberField({
      fieldPath: 'goldPrice',
      label: '金錢價格',
      value: goldPrice,
      defaultValue: 100,
      unit: '金',
      rangeText: '不販售或 1 以上整數',
      description: '在商店以金錢購買時的花費，勾選不販售則不提供金錢購買。',
      isModified: isFieldModified(state, 'items.json', selectedEntryId, 'goldPrice'),
      onChange: (next) => options.onUpdateField('items.json', selectedEntryId, 'goldPrice', next),
      ...revertHandler('goldPrice'),
    }),
    renderNullableNumberField({
      fieldPath: 'spiritStonePrice',
      label: '靈石價格',
      value: spiritStonePrice,
      defaultValue: 2,
      unit: '顆',
      rangeText: '不販售或 1 以上整數',
      description: '在商店以靈石兌換時的花費，勾選不販售則不提供靈石兌換。',
      isModified: isFieldModified(state, 'items.json', selectedEntryId, 'spiritStonePrice'),
      onChange: (next) =>
        options.onUpdateField('items.json', selectedEntryId, 'spiritStonePrice', next),
      ...revertHandler('spiritStonePrice'),
    }),
  );
  priceCard.append(priceGrid);
  wrapper.append(priceCard, renderReferenceSection(state, 'items.json', selectedEntryId));

  return wrapper;
}

function renderPersonalSkillsSection(options: ValuesPanelOptions): HTMLElement {
  const { state, selectedEntryId } = options;
  const wrapper = createElement('div', 'editor-form-stack');
  const skill =
    selectedEntryId === null
      ? undefined
      : findEntryById(getCollectionEntries(state, 'personal-skills.json'), selectedEntryId);

  if (skill === undefined || selectedEntryId === null) {
    wrapper.append(createElement('p', 'empty-hint', '請從左側清單選擇一個個人技能。'));
    return wrapper;
  }

  const isAdded = isEntryAdded(state, 'personal-skills.json', selectedEntryId);
  const revertHandler = (fieldPath: string) =>
    !isAdded && isFieldModified(state, 'personal-skills.json', selectedEntryId, fieldPath)
      ? { onRevert: () => options.onRevertField('personal-skills.json', selectedEntryId, fieldPath) }
      : {};

  const kind = (readString(skill, 'kind') || 'strike-one') as PersonalSkill['kind'];
  const isShareKind = kind === 'heal-one' || kind === 'protect-all';
  const power = readNumber(skill, 'power', isShareKind ? 0.5 : 1.5);

  const card = createElement('section', 'editor-card');
  card.append(createElement('h3', 'section-title', `個人技能設定：${readString(skill, 'name')}`));
  const grid = createElement('div', 'field-grid');
  grid.append(
    renderReadOnlyField({
      fieldPath: 'id',
      label: '固定代號',
      value: selectedEntryId,
      description: '建立後不可修改代號，因為存檔與其他內容會以此代號引用。',
    }),
    renderTextField({
      fieldPath: 'name',
      label: '技能名稱',
      value: readString(skill, 'name'),
      description: '個人戰指令與戰報中顯示的技能名稱。',
      isModified: isFieldModified(state, 'personal-skills.json', selectedEntryId, 'name'),
      onChange: (next) => options.onUpdateField('personal-skills.json', selectedEntryId, 'name', next),
      ...revertHandler('name'),
    }),
    renderSelectField({
      fieldPath: 'effect',
      label: '技能特效',
      value: readString(skill, 'effect'),
      choices: battleEffectChoices,
      description: '使用技能時的畫面特效和音效。',
      isModified: isFieldModified(state, 'personal-skills.json', selectedEntryId, 'effect'),
      onChange: (next) => options.onUpdateField('personal-skills.json', selectedEntryId, 'effect', next),
      ...revertHandler('effect'),
    }),
    renderSelectField({
      fieldPath: 'kind',
      label: '技能類型',
      value: kind,
      choices: (Object.keys(personalSkillKindLabels) as PersonalSkill['kind'][]).map((entry) => ({
        value: entry,
        label: personalSkillKindLabels[entry],
      })),
      description: '攻擊類技能以倍率計算傷害，治療與護盾以百分比計算效果。',
      isModified: isFieldModified(state, 'personal-skills.json', selectedEntryId, 'kind'),
      onChange: (next) => {
        const nextKind = next as PersonalSkill['kind'];
        const nextIsShare = nextKind === 'heal-one' || nextKind === 'protect-all';
        const updates: Array<{ fieldPath: string; value: unknown }> = [
          { fieldPath: 'kind', value: nextKind },
        ];
        if (nextIsShare && (power > 1 || power < 0)) {
          updates.push({ fieldPath: 'power', value: 0.5 });
        } else if (!nextIsShare && power <= 0) {
          updates.push({ fieldPath: 'power', value: 1.5 });
        }
        options.onUpdateMultipleFields('personal-skills.json', selectedEntryId, updates);
      },
      ...revertHandler('kind'),
    }),
    renderNumberField({
      fieldPath: 'power',
      label: isShareKind ? (kind === 'heal-one' ? '回復體力比例' : '減傷保留比例') : '傷害倍率',
      value: power,
      unit: isShareKind ? '%' : '倍',
      rangeText: isShareKind ? '0% 至 100%' : '大於 0 至 10',
      description: isShareKind
        ? kind === 'heal-one'
          ? '施放時依目標最大體力回復的比例。'
          : '護盾生效時下一次受到傷害所保留的比例。'
        : '施放時乘在普通攻擊傷害上的倍率。',
      minimum: isShareKind ? 0 : 0.1,
      maximum: isShareKind ? 100 : 10,
      step: isShareKind ? 5 : 0.1,
      isPercent: isShareKind,
      isModified: isFieldModified(state, 'personal-skills.json', selectedEntryId, 'power'),
      onChange: (next) => options.onUpdateField('personal-skills.json', selectedEntryId, 'power', next),
      ...revertHandler('power'),
    }),
    renderNumberField({
      fieldPath: 'cooldown',
      label: '冷卻次數',
      value: readNumber(skill, 'cooldown', 3),
      unit: '次行動',
      rangeText: '0 以上整數',
      description: '使用後需經過幾次自身行動才能再次施放。',
      minimum: 0,
      step: 1,
      isInteger: true,
      isModified: isFieldModified(state, 'personal-skills.json', selectedEntryId, 'cooldown'),
      onChange: (next) =>
        options.onUpdateField('personal-skills.json', selectedEntryId, 'cooldown', next),
      ...revertHandler('cooldown'),
    }),
  );
  card.append(
    grid,
    renderTextField({
      fieldPath: 'description',
      label: '技能說明',
      value: readString(skill, 'description'),
      description: '顯示給玩家閱讀的個人技能說明文字。',
      multiline: true,
      isModified: isFieldModified(state, 'personal-skills.json', selectedEntryId, 'description'),
      onChange: (next) =>
        options.onUpdateField('personal-skills.json', selectedEntryId, 'description', next),
      ...revertHandler('description'),
    }),
  );
  wrapper.append(card, renderReferenceSection(state, 'personal-skills.json', selectedEntryId));

  return wrapper;
}

function renderDuelEnemiesSection(options: ValuesPanelOptions): HTMLElement {
  const { state, selectedEntryId } = options;
  const wrapper = createElement('div', 'editor-form-stack');
  const enemy =
    selectedEntryId === null
      ? undefined
      : findEntryById(getCollectionEntries(state, 'duel-enemies.json'), selectedEntryId);

  if (enemy === undefined || selectedEntryId === null) {
    wrapper.append(createElement('p', 'empty-hint', '請從左側清單選擇一名迷宮敵人。'));
    return wrapper;
  }

  const isAdded = isEntryAdded(state, 'duel-enemies.json', selectedEntryId);
  const revertHandler = (fieldPath: string) =>
    !isAdded && isFieldModified(state, 'duel-enemies.json', selectedEntryId, fieldPath)
      ? { onRevert: () => options.onRevertField('duel-enemies.json', selectedEntryId, fieldPath) }
      : {};

  const name = readString(enemy, 'name');
  const portrait = readString(enemy, 'portrait');
  const portraitInfo = describeImagePath(state, portrait);

  const card = createElement('section', 'editor-card');
  card.append(createElement('h3', 'section-title', `迷宮敵人設定：${name}`));

  const heroRow = createElement('div', 'character-hero-row');
  heroRow.append(
    createImagePreview({
      contentAddress: options.contentAddress,
      relativePath: portrait,
      fallbackText: name || '敵',
      sizeClass: 'is-large',
    }),
  );

  const portraitControl = createElement('div', 'image-selector-row');
  portraitControl.append(
    createElement(
      'span',
      'image-selected-name',
      portrait.trim().length > 0 ? portraitInfo.label : '尚未指定立繪',
    ),
    createButton({
      className: 'secondary-button',
      text: '選擇立繪',
      onClick: () =>
        options.onOpenImagePicker({
          title: `選擇「${name || '迷宮敵人'}」的立繪`,
          currentPath: portrait,
          fallbackText: name || '敵',
          onSelect: (selectedPath) =>
            options.onUpdateField('duel-enemies.json', selectedEntryId, 'portrait', selectedPath),
        }),
    }),
  );
  const portraitButton = portraitControl.querySelector('button');
  if (portraitButton !== null) {
    portraitButton.setAttribute('data-field-input', 'portrait');
  }

  heroRow.append(
    createFieldShell(
      {
        fieldPath: 'portrait',
        label: '敵人立繪',
        description: '從內容包素材庫選擇迷宮個人戰顯示的敵人立繪。',
        isModified: isFieldModified(state, 'duel-enemies.json', selectedEntryId, 'portrait'),
        ...revertHandler('portrait'),
      },
      portraitControl,
    ),
  );
  card.append(heroRow);

  const grid = createElement('div', 'field-grid');
  grid.append(
    renderReadOnlyField({
      fieldPath: 'id',
      label: '固定代號',
      value: selectedEntryId,
      description: '建立後不可修改代號，因為存檔與其他內容會以此代號引用。',
    }),
    renderTextField({
      fieldPath: 'name',
      label: '敵人名稱',
      value: name,
      description: '顯示於迷宮個人戰中的敵人名稱。',
      isModified: isFieldModified(state, 'duel-enemies.json', selectedEntryId, 'name'),
      onChange: (next) => options.onUpdateField('duel-enemies.json', selectedEntryId, 'name', next),
      ...revertHandler('name'),
    }),
    renderNumberField({
      fieldPath: 'health',
      label: '體力',
      value: readNumber(enemy, 'health', 100),
      unit: '點',
      rangeText: '1 以上整數',
      description: '敵人在個人戰中的最大體力。',
      minimum: 1,
      step: 10,
      isInteger: true,
      isModified: isFieldModified(state, 'duel-enemies.json', selectedEntryId, 'health'),
      onChange: (next) => options.onUpdateField('duel-enemies.json', selectedEntryId, 'health', next),
      ...revertHandler('health'),
    }),
    renderNumberField({
      fieldPath: 'attack',
      label: '攻擊',
      value: readNumber(enemy, 'attack', 20),
      unit: '點',
      rangeText: '1 以上整數',
      description: '敵人在個人戰中的攻擊力。',
      minimum: 1,
      step: 1,
      isInteger: true,
      isModified: isFieldModified(state, 'duel-enemies.json', selectedEntryId, 'attack'),
      onChange: (next) => options.onUpdateField('duel-enemies.json', selectedEntryId, 'attack', next),
      ...revertHandler('attack'),
    }),
    renderNumberField({
      fieldPath: 'defense',
      label: '防禦',
      value: readNumber(enemy, 'defense', 5),
      unit: '點',
      rangeText: '0 以上整數',
      description: '敵人在個人戰中的防禦力。',
      minimum: 0,
      step: 1,
      isInteger: true,
      isModified: isFieldModified(state, 'duel-enemies.json', selectedEntryId, 'defense'),
      onChange: (next) => options.onUpdateField('duel-enemies.json', selectedEntryId, 'defense', next),
      ...revertHandler('defense'),
    }),
    renderSliderField({
      fieldPath: 'speed',
      label: '速度',
      value: readNumber(enemy, 'speed', 5),
      minimum: 0,
      maximum: 9,
      unit: '點',
      rangeText: '0 至 9 整數',
      description: '影響敵人在個人戰中的行動順序與待機長度。',
      isModified: isFieldModified(state, 'duel-enemies.json', selectedEntryId, 'speed'),
      onChange: (next) => options.onUpdateField('duel-enemies.json', selectedEntryId, 'speed', next),
      ...revertHandler('speed'),
    }),
    renderSelectField({
      fieldPath: 'personalSkillId',
      label: '個人技能',
      value: readString(enemy, 'personalSkillId'),
      choices: buildOptionsFromCollection(state, 'personal-skills.json'),
      description: '敵人在個人戰中可施放的技能。',
      isModified: isFieldModified(state, 'duel-enemies.json', selectedEntryId, 'personalSkillId'),
      onChange: (next) =>
        options.onUpdateField('duel-enemies.json', selectedEntryId, 'personalSkillId', next),
      ...revertHandler('personalSkillId'),
    }),
  );
  card.append(grid);
  wrapper.append(card, renderReferenceSection(state, 'duel-enemies.json', selectedEntryId));

  return wrapper;
}

function renderFactionsSection(options: ValuesPanelOptions): HTMLElement {
  const { state, selectedEntryId } = options;
  const wrapper = createElement('div', 'editor-form-stack');
  const faction =
    selectedEntryId === null
      ? undefined
      : findEntryById(getCollectionEntries(state, 'factions.json'), selectedEntryId);

  if (faction === undefined || selectedEntryId === null) {
    wrapper.append(createElement('p', 'empty-hint', '請從左側清單選擇一個勢力。'));
    return wrapper;
  }

  const isAdded = isEntryAdded(state, 'factions.json', selectedEntryId);
  const revertHandler = (fieldPath: string) =>
    !isAdded && isFieldModified(state, 'factions.json', selectedEntryId, fieldPath)
      ? { onRevert: () => options.onRevertField('factions.json', selectedEntryId, fieldPath) }
      : {};

  const card = createElement('section', 'editor-card');
  card.append(createElement('h3', 'section-title', `勢力設定：${readString(faction, 'name')}`));
  const grid = createElement('div', 'field-grid');
  grid.append(
    renderReadOnlyField({
      fieldPath: 'id',
      label: '固定代號',
      value: selectedEntryId,
      description: '建立後不可修改代號，因為存檔與其他內容會以此代號引用。',
    }),
    renderTextField({
      fieldPath: 'name',
      label: '勢力名稱',
      value: readString(faction, 'name'),
      description: '顯示於戰略地圖、勢力情報與武將資料的名稱。',
      isModified: isFieldModified(state, 'factions.json', selectedEntryId, 'name'),
      onChange: (next) => options.onUpdateField('factions.json', selectedEntryId, 'name', next),
      ...revertHandler('name'),
    }),
    renderColorField({
      fieldPath: 'color',
      label: '代表色',
      value: readString(faction, 'color'),
      description: '用於立繪邊框、領國旗幟與勢力標記的顏色。',
      isModified: isFieldModified(state, 'factions.json', selectedEntryId, 'color'),
      onChange: (next) => options.onUpdateField('factions.json', selectedEntryId, 'color', next),
      ...revertHandler('color'),
    }),
  );
  card.append(grid);
  wrapper.append(card, renderReferenceSection(state, 'factions.json', selectedEntryId));

  return wrapper;
}

export function renderValuesPanel(options: ValuesPanelOptions): HTMLElement {
  const container = createElement('div', 'editor-form-stack');

  if (!isFileReadable(options.state, options.section)) {
    const errorCard = createElement('section', 'editor-card unreadable-card');
    errorCard.append(
      createElement('h3', 'section-title', '此資料檔目前無法讀取'),
      createElement(
        'p',
        'inline-error-text',
        '來源資料格式有誤，無法解析。為避免覆蓋原始內容，本區段暫時停用編輯，其他正常資料仍可照常修改與存檔。',
      ),
    );
    container.append(errorCard);
  } else {
    switch (options.section) {
      case 'troop-types.json':
        container.append(renderTroopTypesSection(options));
        break;
      case 'battle-settings.json':
      case 'strategy-settings.json':
      case 'adventure-settings.json':
        container.append(renderSettingsSection(options));
        break;
      case 'items.json':
        container.append(renderItemsSection(options));
        break;
      case 'personal-skills.json':
        container.append(renderPersonalSkillsSection(options));
        break;
      case 'duel-enemies.json':
        container.append(renderDuelEnemiesSection(options));
        break;
      case 'factions.json':
        container.append(renderFactionsSection(options));
        break;
      default:
        break;
    }
  }

  container.append(
    renderSimulationPanel({
      state: options.state,
      isRunning: options.simulationRunning,
      result: options.simulationResult,
      errorMessage: options.simulationError,
      onRunSimulation: options.onRunSimulation,
      onJumpToProblem: options.onJumpToProblem,
    }),
  );

  return container;
}
