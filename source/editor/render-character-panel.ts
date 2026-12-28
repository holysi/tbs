import type { AbilityName, CharacterSkill } from '../contracts/content.ts';
import type { EditableFile } from '../contracts/editor.ts';
import {
  calculateLevelOneTroopLimit,
  calculateDuelPreview,
  calculateTroopTypeAverages,
  describeCharacterTalentPool,
  describeImagePath,
} from './character-metrics.ts';
import {
  type EditorState,
  findEntryById,
  getCollectionEntries,
  isEntryAdded,
  isFieldModified,
  isPlainObject,
} from './editor-state.ts';
import { createButton, createElement, createImagePreview } from './element-helpers.ts';
import {
  abilityLabels,
  abilityOrder,
  attackAbilityLabels,
  strategyLabels,
} from './field-catalog.ts';
import { findReferences } from './reference-finder.ts';
import {
  createFieldShell,
  renderNumberField,
  renderReadOnlyField,
  renderSelectField,
  renderSliderField,
  renderTextField,
  type SelectOptionItem,
} from './render-field.ts';

export type CharacterPanelOptions = {
  state: EditorState;
  characterId: string;
  contentAddress: string;
  onUpdateField: (file: EditableFile, entryId: string, fieldPath: string, value: unknown) => void;
  onRevertField: (file: EditableFile, entryId: string, fieldPath: string) => void;
  onOpenImagePicker: (options: {
    title: string;
    currentPath: string;
    fallbackText: string;
    accentColor: string;
    onSelect: (imagePath: string) => void;
  }) => void;
};

function readString(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  return typeof value === 'string' ? value : '';
}

function readNumber(record: Record<string, unknown>, key: string, fallback: number): number {
  const value = record[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function buildSelectChoices(state: EditorState, file: EditableFile): SelectOptionItem[] {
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

function renderAbilityComparisonBars(
  abilities: Record<AbilityName, number>,
  averages: Record<AbilityName, number>,
  troopTypeName: string,
): HTMLElement {
  const section = createElement('section', 'editor-card ability-comparison-card');
  section.append(
    createElement('h3', 'section-title', '能力長條與同兵種平均比較'),
    createElement('p', 'section-subtitle', `以「${troopTypeName}」全部武將的能力平均值作為基準線比較。`),
  );

  const list = createElement('div', 'comparison-bar-list');
  for (const ability of abilityOrder) {
    const score = abilities[ability];
    const average = averages[ability];
    const row = createElement('div', 'comparison-bar-row');

    const meta = createElement('div', 'comparison-bar-meta');
    meta.append(
      createElement('span', 'comparison-bar-name', abilityLabels[ability]),
      createElement(
        'span',
        'comparison-bar-numbers',
        `目前 ${score} ／ 同兵種平均 ${average.toFixed(1)}`,
      ),
    );

    const track = createElement('div', 'comparison-bar-track');
    const fill = createElement('div', 'comparison-bar-fill');
    const clampedScore = Math.max(0, Math.min(9, score));
    fill.style.width = `${(clampedScore / 9) * 100}%`;

    const marker = createElement('div', 'comparison-bar-average-marker');
    const clampedAverage = Math.max(0, Math.min(9, average));
    marker.style.left = `${(clampedAverage / 9) * 100}%`;
    marker.setAttribute('title', `同兵種平均 ${average.toFixed(1)}`);

    track.append(fill, marker);
    row.append(meta, track);
    list.append(row);
  }

  section.append(list);
  return section;
}

function renderDuelPreviewCard(state: EditorState, characterId: string): HTMLElement {
  const card = createElement('section', 'editor-card duel-preview-card');
  card.append(createElement('h3', 'section-title', '個人戰數值預覽（等級 1 與等級 10）'));

  const preview = calculateDuelPreview(state, characterId);
  if (preview === null) {
    card.append(createElement('p', 'empty-hint', '缺少個人戰與探索設定，無法計算個人戰數值。'));
    return card;
  }

  card.append(
    createElement(
      'p',
      'section-subtitle',
      `本兵種個人戰攻擊依據「${attackAbilityLabels[preview.attackAbility]}」計算（等級 10 依成長順序推算至 ${preview.levelTenAbilityScore} 點）。`,
    ),
  );

  const grid = createElement('div', 'duel-preview-grid');
  const items: Array<{ label: string; value: string }> = [
    { label: '等級 1 體力', value: `${preview.levelOneHealth} 點` },
    { label: '等級 1 攻擊', value: `${preview.levelOneAttack} 點` },
    { label: '等級 10 體力', value: `${preview.levelTenHealth} 點` },
    { label: '等級 10 攻擊', value: `${preview.levelTenAttack} 點` },
  ];

  for (const item of items) {
    const stat = createElement('div', 'duel-preview-stat');
    stat.append(
      createElement('span', 'duel-preview-label', item.label),
      createElement('strong', 'duel-preview-value', item.value),
    );
    grid.append(stat);
  }

  card.append(grid);
  return card;
}

function renderGrowthAbilitiesEditor(options: {
  values: AbilityName[];
  isModified: boolean;
  canRevert: boolean;
  onChange: (nextValues: AbilityName[]) => void;
  onRevert: () => void;
}): HTMLElement {
  const container = createElement('div', 'growth-list-editor');

  const items = options.values.length > 0 ? options.values : (['attack'] as AbilityName[]);
  items.forEach((ability, index) => {
    const row = createElement('div', 'growth-item-row');
    row.append(createElement('span', 'growth-order-badge', `第 ${index + 1} 順位`));

    const select = document.createElement('select');
    select.className = 'editor-select compact-select';
    if (index === 0) {
      select.setAttribute('data-field-input', 'growthAbilities');
    }
    select.setAttribute('aria-label', `成長能力第 ${index + 1} 順位`);
    for (const candidate of abilityOrder) {
      const optionElement = document.createElement('option');
      optionElement.value = candidate;
      optionElement.textContent = abilityLabels[candidate];
      select.append(optionElement);
    }
    select.value = ability;
    select.addEventListener('change', () => {
      const updated = [...items];
      updated[index] = select.value as AbilityName;
      options.onChange(updated);
    });

    const moveUp = createButton({
      className: 'secondary-button compact-button',
      text: '上移',
      disabled: index === 0,
      onClick: () => {
        const updated = [...items];
        const previous = updated[index - 1]!;
        updated[index - 1] = updated[index]!;
        updated[index] = previous;
        options.onChange(updated);
      },
    });
    const moveDown = createButton({
      className: 'secondary-button compact-button',
      text: '下移',
      disabled: index === items.length - 1,
      onClick: () => {
        const updated = [...items];
        const next = updated[index + 1]!;
        updated[index + 1] = updated[index]!;
        updated[index] = next;
        options.onChange(updated);
      },
    });
    const removeButton = createButton({
      className: 'secondary-button compact-button',
      text: '移除',
      disabled: items.length <= 1,
      onClick: () => {
        if (items.length <= 1) return;
        const updated = items.filter((_, position) => position !== index);
        options.onChange(updated);
      },
    });

    row.append(select, moveUp, moveDown, removeButton);
    container.append(row);
  });

  container.append(
    createButton({
      className: 'secondary-button compact-button',
      text: '新增成長項目',
      onClick: () => {
        const nextAbility = abilityOrder[items.length % abilityOrder.length] ?? 'attack';
        options.onChange([...items, nextAbility]);
      },
    }),
  );

  return createFieldShell(
    {
      fieldPath: 'growthAbilities',
      label: '成長能力順序',
      rangeText: '至少 1 項能力',
      description: '武將逢雙數等級時會依此順序輪流提升 1 點能力（已達 9 點則順延下一項）。',
      isModified: options.isModified,
      ...(options.canRevert ? { onRevert: options.onRevert } : {}),
    },
    container,
  );
}

function readPersonalSkills(record: Record<string, unknown>): CharacterSkill[] {
  const raw = record['personalSkills'];
  if (!Array.isArray(raw)) return [];
  const items: CharacterSkill[] = [];
  for (const entry of raw) {
    if (!isPlainObject(entry)) continue;
    const personalSkillId = typeof entry['personalSkillId'] === 'string' ? entry['personalSkillId'] : '';
    const familiarityRaw = entry['familiarity'];
    const familiarity =
      typeof familiarityRaw === 'number' && Number.isFinite(familiarityRaw)
        ? Math.max(0, Math.floor(familiarityRaw))
        : 0;
    items.push({ personalSkillId, familiarity });
  }
  return items;
}

function renderPersonalSkillsEditor(options: {
  items: CharacterSkill[];
  skillChoices: SelectOptionItem[];
  isModified: boolean;
  canRevert: boolean;
  onChange: (nextItems: CharacterSkill[]) => void;
  onRevert: () => void;
}): HTMLElement {
  const container = createElement('div', 'personal-skill-list-editor');
  const maximumSkills = 3;

  if (options.items.length === 0) {
    container.append(createElement('p', 'empty-hint', '目前未設定個人技能，最多可新增 3 個。'));
  }

  options.items.forEach((entry, index) => {
    const row = createElement('div', 'personal-skill-item-row');
    row.append(createElement('span', 'growth-order-badge', `技能 ${index + 1}`));

    const select = document.createElement('select');
    select.className = 'editor-select personal-skill-select';
    if (index === 0) {
      select.setAttribute('data-field-input', 'personalSkills');
    }
    select.setAttribute('data-skill-select-index', String(index));
    select.setAttribute('aria-label', `第 ${index + 1} 個個人技能`);

    const hasCurrentChoice = options.skillChoices.some((choice) => choice.value === entry.personalSkillId);
    if (!hasCurrentChoice && entry.personalSkillId !== '') {
      const missingOption = document.createElement('option');
      missingOption.value = entry.personalSkillId;
      missingOption.textContent = '（找不到對應技能，請重新選擇）';
      select.append(missingOption);
    }
    for (const choice of options.skillChoices) {
      const optionElement = document.createElement('option');
      optionElement.value = choice.value;
      optionElement.textContent = choice.label;
      select.append(optionElement);
    }
    select.value = entry.personalSkillId;
    select.addEventListener('change', () => {
      const updated = options.items.map((item, position) =>
        position === index ? { ...item, personalSkillId: select.value } : { ...item },
      );
      options.onChange(updated);
    });

    const familiarityLabel = createElement('label', 'personal-skill-familiarity-label');
    familiarityLabel.append(createElement('span', 'control-unit-suffix', '熟悉度'));
    const familiarityInput = document.createElement('input');
    familiarityInput.type = 'number';
    familiarityInput.className = 'editor-input personal-skill-familiarity-input';
    familiarityInput.min = '0';
    familiarityInput.step = '5';
    familiarityInput.value = String(entry.familiarity);
    familiarityInput.setAttribute('data-skill-familiarity-index', String(index));
    familiarityInput.setAttribute('aria-label', `第 ${index + 1} 個個人技能解鎖熟悉度`);
    familiarityInput.addEventListener('change', () => {
      const parsed = Number(familiarityInput.value);
      const nextFamiliarity = Number.isFinite(parsed) ? Math.max(0, Math.floor(parsed)) : 0;
      const updated = options.items.map((item, position) =>
        position === index ? { ...item, familiarity: nextFamiliarity } : { ...item },
      );
      options.onChange(updated);
    });
    familiarityLabel.append(familiarityInput, createElement('span', 'control-unit-suffix', '解鎖'));

    const moveUp = createButton({
      className: 'secondary-button compact-button',
      text: '上移',
      disabled: index === 0,
      onClick: () => {
        const updated = options.items.map((item) => ({ ...item }));
        const previous = updated[index - 1]!;
        updated[index - 1] = updated[index]!;
        updated[index] = previous;
        options.onChange(updated);
      },
    });
    const moveDown = createButton({
      className: 'secondary-button compact-button',
      text: '下移',
      disabled: index === options.items.length - 1,
      onClick: () => {
        const updated = options.items.map((item) => ({ ...item }));
        const next = updated[index + 1]!;
        updated[index + 1] = updated[index]!;
        updated[index] = next;
        options.onChange(updated);
      },
    });
    const removeButton = createButton({
      className: 'secondary-button compact-button',
      text: '移除',
      onClick: () => {
        const updated = options.items.filter((_, position) => position !== index);
        options.onChange(updated);
      },
    });
    removeButton.setAttribute('data-skill-remove-index', String(index));

    row.append(select, familiarityLabel, moveUp, moveDown, removeButton);
    container.append(row);
  });

  const footer = createElement('div', 'personal-skill-footer');
  const atMaximum = options.items.length >= maximumSkills;
  const addButton = createButton({
    className: 'secondary-button compact-button',
    text: '新增個人技能',
    disabled: atMaximum || options.skillChoices.length === 0,
    onClick: () => {
      if (options.items.length >= maximumSkills || options.skillChoices.length === 0) return;
      const usedIds = new Set(options.items.map((item) => item.personalSkillId));
      const nextChoice =
        options.skillChoices.find((choice) => !usedIds.has(choice.value)) ??
        options.skillChoices[0]!;
      const defaultFamiliarity =
        options.items.length === 0 ? 0 : options.items.length === 1 ? 30 : 60;
      options.onChange([
        ...options.items.map((item) => ({ ...item })),
        { personalSkillId: nextChoice.value, familiarity: defaultFamiliarity },
      ]);
    },
  });
  addButton.setAttribute('data-action', 'add-personal-skill');
  if (options.items.length === 0) {
    addButton.setAttribute('data-field-input', 'personalSkills');
  }
  footer.append(
    addButton,
    createElement(
      'span',
      'field-description',
      atMaximum ? '已達個人技能上限（最多 3 個）。' : `已設定 ${options.items.length} / ${maximumSkills} 個。`,
    ),
  );
  container.append(footer);

  return createFieldShell(
    {
      fieldPath: 'personalSkills',
      label: '個人技能（最多 3 個）',
      rangeText: '0 至 3 個，解鎖熟悉度為 0 以上整數',
      description: '武將熟悉度達到指定門檻後解鎖對應技能；技能從技能清單選擇，不可手動輸入代號。',
      isModified: options.isModified,
      ...(options.canRevert ? { onRevert: options.onRevert } : {}),
    },
    container,
  );
}

export function renderCharacterPanel(options: CharacterPanelOptions): HTMLElement {
  const { state, characterId } = options;
  const character = findEntryById(getCollectionEntries(state, 'characters.json'), characterId);
  const panel = createElement('div', 'editor-form-stack');

  if (character === undefined) {
    panel.append(createElement('p', 'empty-hint', '請從左側清單選擇一名武將，或新增武將開始編輯。'));
    return panel;
  }

  const isAdded = isEntryAdded(state, 'characters.json', characterId);
  const canRevert = (fieldPath: string): boolean => !isAdded && isFieldModified(state, 'characters.json', characterId, fieldPath);
  const revertHandler = (fieldPath: string) =>
    canRevert(fieldPath)
      ? { onRevert: () => options.onRevertField('characters.json', characterId, fieldPath) }
      : {};

  const name = readString(character, 'name');
  const factionId = readString(character, 'factionId');
  const troopTypeId = readString(character, 'troopTypeId');
  const personalSkills = readPersonalSkills(character);
  const portrait = readString(character, 'portrait');
  const leadership = readNumber(character, 'leadership', 5);

  const faction = findEntryById(getCollectionEntries(state, 'factions.json'), factionId);
  const factionColor =
    faction !== undefined && typeof faction['color'] === 'string' ? faction['color'] : '#3a332c';

  const troopType = findEntryById(getCollectionEntries(state, 'troop-types.json'), troopTypeId);
  const troopTypeName =
    troopType !== undefined && typeof troopType['name'] === 'string' ? troopType['name'] : '同兵種';

  const abilitiesRecord = isPlainObject(character['abilities']) ? character['abilities'] : {};
  const abilities: Record<AbilityName, number> = {
    attack: readNumber(abilitiesRecord, 'attack', 0),
    defense: readNumber(abilitiesRecord, 'defense', 0),
    intellect: readNumber(abilitiesRecord, 'intellect', 0),
    speed: readNumber(abilitiesRecord, 'speed', 0),
  };

  const strategyRecord = isPlainObject(character['strategy']) ? character['strategy'] : {};
  const strategy = {
    exploration: readNumber(strategyRecord, 'exploration', 0),
    negotiation: readNumber(strategyRecord, 'negotiation', 0),
    construction: readNumber(strategyRecord, 'construction', 0),
  };

  const growthAbilities: AbilityName[] = Array.isArray(character['growthAbilities'])
    ? character['growthAbilities'].filter(
        (entry): entry is AbilityName =>
          entry === 'attack' || entry === 'defense' || entry === 'intellect' || entry === 'speed',
      )
    : ['attack'];

  const basicCard = createElement('section', 'editor-card');
  basicCard.append(createElement('h3', 'section-title', '基本資料與立繪'));

  const heroRow = createElement('div', 'character-hero-row');
  const portraitPreview = createImagePreview({
    contentAddress: options.contentAddress,
    relativePath: portrait,
    fallbackText: name,
    accentColor: factionColor,
    sizeClass: 'is-large',
  });

  const portraitInfo = describeImagePath(state, portrait);
  const portraitControl = createElement('div', 'image-selector-row');
  portraitControl.append(
    createElement(
      'span',
      'image-selected-name',
      portrait.trim().length > 0 ? portraitInfo.label : '尚未指定立繪（將使用姓氏替代圖）',
    ),
    createButton({
      className: 'secondary-button',
      text: '選擇立繪',
      onClick: () =>
        options.onOpenImagePicker({
          title: `選擇「${name || '武將'}」的立繪`,
          currentPath: portrait,
          fallbackText: name,
          accentColor: factionColor,
          onSelect: (selectedPath) =>
            options.onUpdateField('characters.json', characterId, 'portrait', selectedPath),
        }),
    }),
  );
  const chooseButton = portraitControl.querySelector('button');
  if (chooseButton !== null) {
    chooseButton.setAttribute('data-field-input', 'portrait');
  }

  const portraitField = createFieldShell(
    {
      fieldPath: 'portrait',
      label: '武將立繪',
      description: '從內容包素材庫選擇立繪；找不到圖檔時會顯示與遊戲相同的姓氏替代圖。',
      isModified: isFieldModified(state, 'characters.json', characterId, 'portrait'),
      ...revertHandler('portrait'),
    },
    portraitControl,
  );

  heroRow.append(portraitPreview, portraitField);
  basicCard.append(heroRow);

  const basicGrid = createElement('div', 'field-grid');
  basicGrid.append(
    renderReadOnlyField({
      fieldPath: 'id',
      label: '固定代號',
      value: characterId,
      description: '建立後不可修改代號，因為存檔與其他內容會以此代號引用。',
    }),
    renderReadOnlyField({
      fieldPath: 'talentPool',
      label: '所屬人才庫',
      value: describeCharacterTalentPool(state, characterId),
      description: '顯示此武將在勢力配置中歸屬的人才庫，這一版僅供檢視。',
    }),
    renderTextField({
      fieldPath: 'name',
      label: '姓名',
      value: name,
      description: '顯示於戰略地圖、合戰卡片與對話視窗中的武將姓名。',
      isModified: isFieldModified(state, 'characters.json', characterId, 'name'),
      onChange: (next) => options.onUpdateField('characters.json', characterId, 'name', next),
      ...revertHandler('name'),
    }),
    renderSelectField({
      fieldPath: 'factionId',
      label: '所屬勢力',
      value: factionId,
      choices: buildSelectChoices(state, 'factions.json'),
      description: '決定武將預設所屬的勢力與代表色。',
      isModified: isFieldModified(state, 'characters.json', characterId, 'factionId'),
      onChange: (next) => options.onUpdateField('characters.json', characterId, 'factionId', next),
      ...revertHandler('factionId'),
    }),
    renderSelectField({
      fieldPath: 'troopTypeId',
      label: '兵種',
      value: troopTypeId,
      choices: buildSelectChoices(state, 'troop-types.json'),
      description: '決定武將合戰時的基礎攻防、待機速度、相剋對象與特性。',
      isModified: isFieldModified(state, 'characters.json', characterId, 'troopTypeId'),
      onChange: (next) => options.onUpdateField('characters.json', characterId, 'troopTypeId', next),
      ...revertHandler('troopTypeId'),
    }),
    renderNumberField({
      fieldPath: 'leadership',
      label: '統御',
      value: leadership,
      unit: '點',
      rangeText: '1 到 10 的整數',
      description: '統御越高，兵力上限越高。',
      minimum: 1,
      maximum: 10,
      step: 1,
      isInteger: true,
      isModified: isFieldModified(state, 'characters.json', characterId, 'leadership'),
      onChange: (next) =>
        options.onUpdateField('characters.json', characterId, 'leadership', next),
      ...revertHandler('leadership'),
    }),
    renderReadOnlyField({
      fieldPath: 'levelOneTroopLimit',
      label: '等級 1 兵力上限',
      value: `${calculateLevelOneTroopLimit(state, leadership).toLocaleString('zh-Hant')} 人`,
      description: '由統御換算。換算方式在數值面板的「戰略與經濟」設定。',
    }),
  );
  basicCard.append(basicGrid);
  basicCard.append(
    renderPersonalSkillsEditor({
      items: personalSkills,
      skillChoices: buildSelectChoices(state, 'personal-skills.json'),
      isModified: isFieldModified(state, 'characters.json', characterId, 'personalSkills'),
      canRevert: canRevert('personalSkills'),
      onChange: (next) =>
        options.onUpdateField('characters.json', characterId, 'personalSkills', next),
      onRevert: () => options.onRevertField('characters.json', characterId, 'personalSkills'),
    }),
  );
  panel.append(basicCard);

  const abilityCard = createElement('section', 'editor-card');
  abilityCard.append(createElement('h3', 'section-title', '戰鬥四項能力'));
  const abilityGrid = createElement('div', 'field-grid');
  const abilityDescriptions: Record<AbilityName, string> = {
    attack: '影響非陰陽師兵種的合戰與個人戰攻擊力。',
    defense: '影響合戰防禦加成與個人戰防禦力。',
    intellect: '影響陰陽師兵種的合戰與個人戰攻擊力。',
    speed: '每點速度可縮短合戰與個人戰的行動待機。',
  };
  for (const ability of abilityOrder) {
    const fieldPath = `abilities.${ability}`;
    abilityGrid.append(
      renderSliderField({
        fieldPath,
        label: abilityLabels[ability],
        value: abilities[ability],
        minimum: 0,
        maximum: 9,
        unit: '點',
        rangeText: '0 至 9 整數',
        description: abilityDescriptions[ability],
        isModified: isFieldModified(state, 'characters.json', characterId, fieldPath),
        onChange: (next) => options.onUpdateField('characters.json', characterId, fieldPath, next),
        ...revertHandler(fieldPath),
      }),
    );
  }
  abilityCard.append(abilityGrid);
  panel.append(abilityCard);

  const averages = calculateTroopTypeAverages(state, troopTypeId);
  panel.append(renderAbilityComparisonBars(abilities, averages, troopTypeName));
  panel.append(renderDuelPreviewCard(state, characterId));

  const strategyCard = createElement('section', 'editor-card');
  strategyCard.append(createElement('h3', 'section-title', '戰略能力與成長順序'));
  const strategyGrid = createElement('div', 'field-grid');
  const strategyDescriptions: Record<'exploration' | 'negotiation' | 'construction', string> = {
    exploration: '提升在領國執行探索行動時的成功率。',
    negotiation: '降低勸誘俘虜加入勢力所需的金錢花費，並提高尋才登用機率。',
    construction: '提高執行建設行動時額外增加的國力。',
  };
  for (const key of ['exploration', 'negotiation', 'construction'] as const) {
    const fieldPath = `strategy.${key}`;
    strategyGrid.append(
      renderSliderField({
        fieldPath,
        label: strategyLabels[key],
        value: strategy[key],
        minimum: 0,
        maximum: 9,
        unit: '點',
        rangeText: '0 至 9 整數',
        description: strategyDescriptions[key],
        isModified: isFieldModified(state, 'characters.json', characterId, fieldPath),
        onChange: (next) => options.onUpdateField('characters.json', characterId, fieldPath, next),
        ...revertHandler(fieldPath),
      }),
    );
  }
  strategyCard.append(
    strategyGrid,
    renderGrowthAbilitiesEditor({
      values: growthAbilities,
      isModified: isFieldModified(state, 'characters.json', characterId, 'growthAbilities'),
      canRevert: canRevert('growthAbilities'),
      onChange: (next) =>
        options.onUpdateField('characters.json', characterId, 'growthAbilities', next),
      onRevert: () => options.onRevertField('characters.json', characterId, 'growthAbilities'),
    }),
  );
  panel.append(strategyCard);

  const references = findReferences(state, 'characters.json', characterId);
  const referenceCard = createElement('section', 'editor-card reference-card');
  referenceCard.append(createElement('h3', 'section-title', '勢力配置與劇情引用（唯讀）'));
  if (references.length === 0) {
    referenceCard.append(
      createElement('p', 'empty-hint', '目前沒有勢力配置或劇情事件引用此武將，可以刪除。'),
    );
  } else {
    referenceCard.append(
      createElement(
        'p',
        'reference-warning',
        '此武將仍被以下勢力配置或劇情事件引用，為避免遊戲進行時缺少角色而無法刪除：',
      ),
    );
    const list = createElement('ul', 'reference-list');
    for (const reference of references) {
      list.append(createElement('li', 'reference-item', `${reference.source}：${reference.detail}`));
    }
    referenceCard.append(list);
  }
  panel.append(referenceCard);

  return panel;
}
