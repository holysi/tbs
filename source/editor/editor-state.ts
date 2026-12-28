import type { ContentChange, ContentFile, ContentPack, EditableFile, ReadableFile } from '../contracts/editor.ts';
import { collectionFiles, editableFiles } from './field-catalog.ts';

const identifierPattern = /^[a-z0-9-]+$/;
const maximumHistoryLength = 200;

export type EditableDataMap = Partial<Record<EditableFile, unknown>>;

export type EditorState = {
  pack: ContentPack;
  baselineData: EditableDataMap;
  workingData: EditableDataMap;
  undoStack: EditableDataMap[];
  redoStack: EditableDataMap[];
};

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function deepEqual(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (typeof left !== typeof right || left === null || right === null) return false;
  if (Array.isArray(left) && Array.isArray(right)) {
    if (left.length !== right.length) return false;
    for (let index = 0; index < left.length; index += 1) {
      if (!deepEqual(left[index], right[index])) return false;
    }
    return true;
  }
  if (isPlainObject(left) && isPlainObject(right)) {
    const leftKeys = Object.keys(left);
    const rightKeys = Object.keys(right);
    if (leftKeys.length !== rightKeys.length) return false;
    for (const key of leftKeys) {
      if (!Object.hasOwn(right, key)) return false;
      if (!deepEqual(left[key], right[key])) return false;
    }
    return true;
  }
  return false;
}

export function getPackFile(pack: ContentPack, file: ReadableFile): ContentFile | undefined {
  return pack.files.find((entry) => entry.file === file);
}

export function getFileData(state: EditorState, file: ReadableFile): unknown {
  if (Object.hasOwn(state.workingData, file as EditableFile)) {
    return state.workingData[file as EditableFile];
  }
  return getPackFile(state.pack, file)?.data;
}

export function isFileReadable(state: EditorState, file: ReadableFile): boolean {
  const entry = getPackFile(state.pack, file);
  return entry !== undefined && entry.isReadable && entry.data !== null;
}

export function getCollectionEntries(
  state: EditorState,
  file: EditableFile,
): Record<string, unknown>[] {
  const data = state.workingData[file];
  if (!Array.isArray(data)) return [];
  return data.filter(isPlainObject);
}

export function getBaselineEntries(
  state: EditorState,
  file: EditableFile,
): Record<string, unknown>[] {
  const data = state.baselineData[file];
  if (!Array.isArray(data)) return [];
  return data.filter(isPlainObject);
}

export function findEntryById(
  entries: Record<string, unknown>[],
  entryId: string,
): Record<string, unknown> | undefined {
  return entries.find((entry) => entry['id'] === entryId);
}

export function getPathValue(target: unknown, fieldPath: string): unknown {
  if (fieldPath === '') return target;
  const segments = fieldPath.split('.');
  let current: unknown = target;
  for (const segment of segments) {
    if (!isPlainObject(current) || !Object.hasOwn(current, segment)) {
      return undefined;
    }
    current = current[segment];
  }
  return current;
}

function setPathValueInPlace(target: Record<string, unknown>, fieldPath: string, value: unknown): void {
  const segments = fieldPath.split('.');
  let current: Record<string, unknown> = target;
  for (let index = 0; index < segments.length - 1; index += 1) {
    const segment = segments[index]!;
    const existing = current[segment];
    if (isPlainObject(existing)) {
      current = existing;
    } else {
      const created: Record<string, unknown> = {};
      current[segment] = created;
      current = created;
    }
  }
  const finalKey = segments[segments.length - 1];
  if (finalKey !== undefined) {
    current[finalKey] = structuredClone(value);
  }
}

function deletePathValueInPlace(target: Record<string, unknown>, fieldPath: string): void {
  const segments = fieldPath.split('.');
  let current: Record<string, unknown> = target;
  for (let index = 0; index < segments.length - 1; index += 1) {
    const segment = segments[index]!;
    const existing = current[segment];
    if (!isPlainObject(existing)) return;
    current = existing;
  }
  const finalKey = segments[segments.length - 1];
  if (finalKey !== undefined) {
    delete current[finalKey];
  }
}

function extractEditableData(pack: ContentPack): EditableDataMap {
  const result: EditableDataMap = {};
  for (const file of editableFiles) {
    const entry = getPackFile(pack, file);
    if (entry !== undefined && entry.isReadable && entry.data !== null) {
      result[file] = structuredClone(entry.data);
    }
  }
  return result;
}

export function createEditorState(pack: ContentPack): EditorState {
  const clonedPack = structuredClone(pack);
  const baselineData = extractEditableData(clonedPack);
  return {
    pack: clonedPack,
    baselineData,
    workingData: structuredClone(baselineData),
    undoStack: [],
    redoStack: [],
  };
}

function pushWorkingSnapshot(state: EditorState, nextWorkingData: EditableDataMap): EditorState {
  const nextUndo = [...state.undoStack, structuredClone(state.workingData)];
  if (nextUndo.length > maximumHistoryLength) {
    nextUndo.shift();
  }
  return {
    ...state,
    workingData: nextWorkingData,
    undoStack: nextUndo,
    redoStack: [],
  };
}

export function canUndo(state: EditorState): boolean {
  return state.undoStack.length > 0;
}

export function canRedo(state: EditorState): boolean {
  return state.redoStack.length > 0;
}

export function undoEditorState(state: EditorState): EditorState {
  if (state.undoStack.length === 0) return state;
  const previous = state.undoStack[state.undoStack.length - 1]!;
  return {
    ...state,
    workingData: structuredClone(previous),
    undoStack: state.undoStack.slice(0, -1),
    redoStack: [...state.redoStack, structuredClone(state.workingData)],
  };
}

export function redoEditorState(state: EditorState): EditorState {
  if (state.redoStack.length === 0) return state;
  const next = state.redoStack[state.redoStack.length - 1]!;
  return {
    ...state,
    workingData: structuredClone(next),
    undoStack: [...state.undoStack, structuredClone(state.workingData)],
    redoStack: state.redoStack.slice(0, -1),
  };
}

export function updateField(
  state: EditorState,
  file: EditableFile,
  entryId: string | null,
  fieldPath: string,
  value: unknown,
): EditorState {
  const nextWorkingData = structuredClone(state.workingData);
  const fileData = nextWorkingData[file];
  if (fileData === undefined) return state;

  if (entryId === null) {
    if (!isPlainObject(fileData)) return state;
    if (deepEqual(getPathValue(fileData, fieldPath), value)) return state;
    setPathValueInPlace(fileData, fieldPath, value);
    return pushWorkingSnapshot(state, nextWorkingData);
  }

  if (!Array.isArray(fileData)) return state;
  const target = fileData.find((item) => isPlainObject(item) && item['id'] === entryId);
  if (!isPlainObject(target)) return state;
  if (deepEqual(getPathValue(target, fieldPath), value)) return state;
  setPathValueInPlace(target, fieldPath, value);
  return pushWorkingSnapshot(state, nextWorkingData);
}

export function updateMultipleFields(
  state: EditorState,
  file: EditableFile,
  entryId: string | null,
  updates: Array<{ fieldPath: string; value: unknown }>,
): EditorState {
  const nextWorkingData = structuredClone(state.workingData);
  const fileData = nextWorkingData[file];
  if (fileData === undefined) return state;

  let target: Record<string, unknown> | undefined;
  if (entryId === null) {
    if (isPlainObject(fileData)) target = fileData;
  } else if (Array.isArray(fileData)) {
    const found = fileData.find((item) => isPlainObject(item) && item['id'] === entryId);
    if (isPlainObject(found)) target = found;
  }
  if (target === undefined) return state;

  let hasAnyChange = false;
  for (const { fieldPath, value } of updates) {
    if (!deepEqual(getPathValue(target, fieldPath), value)) {
      setPathValueInPlace(target, fieldPath, value);
      hasAnyChange = true;
    }
  }
  if (!hasAnyChange) return state;
  return pushWorkingSnapshot(state, nextWorkingData);
}

function getBaselineTarget(
  state: EditorState,
  file: EditableFile,
  entryId: string | null,
): Record<string, unknown> | undefined {
  const baselineFile = state.baselineData[file];
  if (entryId === null) {
    return isPlainObject(baselineFile) ? baselineFile : undefined;
  }
  if (!Array.isArray(baselineFile)) return undefined;
  const found = baselineFile.find((item) => isPlainObject(item) && item['id'] === entryId);
  return isPlainObject(found) ? found : undefined;
}

function getWorkingTarget(
  state: EditorState,
  file: EditableFile,
  entryId: string | null,
): Record<string, unknown> | undefined {
  const workingFile = state.workingData[file];
  if (entryId === null) {
    return isPlainObject(workingFile) ? workingFile : undefined;
  }
  if (!Array.isArray(workingFile)) return undefined;
  const found = workingFile.find((item) => isPlainObject(item) && item['id'] === entryId);
  return isPlainObject(found) ? found : undefined;
}

export function isFieldModified(
  state: EditorState,
  file: EditableFile,
  entryId: string | null,
  fieldPath: string,
): boolean {
  const baselineTarget = getBaselineTarget(state, file, entryId);
  const workingTarget = getWorkingTarget(state, file, entryId);
  if (baselineTarget === undefined || workingTarget === undefined) return false;
  return !deepEqual(getPathValue(baselineTarget, fieldPath), getPathValue(workingTarget, fieldPath));
}

export function revertField(
  state: EditorState,
  file: EditableFile,
  entryId: string | null,
  fieldPath: string,
): EditorState {
  return revertMultipleFields(state, file, entryId, [fieldPath]);
}

export function revertMultipleFields(
  state: EditorState,
  file: EditableFile,
  entryId: string | null,
  fieldPaths: string[],
): EditorState {
  const baselineTarget = getBaselineTarget(state, file, entryId);
  if (baselineTarget === undefined) return state;

  const nextWorkingData = structuredClone(state.workingData);
  const fileData = nextWorkingData[file];
  let workingTarget: Record<string, unknown> | undefined;
  if (entryId === null) {
    if (isPlainObject(fileData)) workingTarget = fileData;
  } else if (Array.isArray(fileData)) {
    const found = fileData.find((item) => isPlainObject(item) && item['id'] === entryId);
    if (isPlainObject(found)) workingTarget = found;
  }
  if (workingTarget === undefined) return state;

  let hasAnyChange = false;
  for (const fieldPath of fieldPaths) {
    const baselineValue = getPathValue(baselineTarget, fieldPath);
    const workingValue = getPathValue(workingTarget, fieldPath);
    if (deepEqual(baselineValue, workingValue)) continue;

    if (baselineValue === undefined) {
      deletePathValueInPlace(workingTarget, fieldPath);
    } else {
      setPathValueInPlace(workingTarget, fieldPath, baselineValue);
    }
    hasAnyChange = true;
  }
  if (!hasAnyChange) return state;
  return pushWorkingSnapshot(state, nextWorkingData);
}

export function isEntryAdded(state: EditorState, file: EditableFile, entryId: string): boolean {
  if (!collectionFiles.has(file)) return false;
  return getBaselineTarget(state, file, entryId) === undefined && getWorkingTarget(state, file, entryId) !== undefined;
}

export function isEntryModified(state: EditorState, file: EditableFile, entryId: string): boolean {
  if (!collectionFiles.has(file)) return false;
  const baselineTarget = getBaselineTarget(state, file, entryId);
  const workingTarget = getWorkingTarget(state, file, entryId);
  if (baselineTarget === undefined) return workingTarget !== undefined;
  if (workingTarget === undefined) return true;
  return !deepEqual(baselineTarget, workingTarget);
}

export function isFileModified(state: EditorState, file: EditableFile): boolean {
  if (!Object.hasOwn(state.workingData, file)) return false;
  return !deepEqual(state.baselineData[file], state.workingData[file]);
}

function countObjectLeafDifferences(baseline: unknown, working: unknown): number {
  if (deepEqual(baseline, working)) return 0;
  if (isPlainObject(baseline) && isPlainObject(working)) {
    const keys = new Set([...Object.keys(baseline), ...Object.keys(working)]);
    let differences = 0;
    for (const key of keys) {
      differences += countObjectLeafDifferences(baseline[key], working[key]);
    }
    return differences;
  }
  return 1;
}

export function countUnsavedChanges(state: EditorState): number {
  let total = 0;
  for (const file of editableFiles) {
    if (!Object.hasOwn(state.workingData, file)) continue;
    const baseline = state.baselineData[file];
    const working = state.workingData[file];
    if (deepEqual(baseline, working)) continue;

    if (collectionFiles.has(file) && Array.isArray(baseline) && Array.isArray(working)) {
      const baselineMap = new Map<string, Record<string, unknown>>();
      for (const item of baseline) {
        if (isPlainObject(item) && typeof item['id'] === 'string') {
          baselineMap.set(item['id'], item);
        }
      }
      const workingMap = new Map<string, Record<string, unknown>>();
      for (const item of working) {
        if (isPlainObject(item) && typeof item['id'] === 'string') {
          workingMap.set(item['id'], item);
        }
      }
      for (const [entryId, workingEntry] of workingMap) {
        const baselineEntry = baselineMap.get(entryId);
        if (baselineEntry === undefined) {
          total += 1;
        } else {
          total += countObjectLeafDifferences(baselineEntry, workingEntry);
        }
      }
      for (const entryId of baselineMap.keys()) {
        if (!workingMap.has(entryId)) {
          total += 1;
        }
      }
    } else {
      total += countObjectLeafDifferences(baseline, working);
    }
  }
  return total;
}

export function buildContentChanges(state: EditorState): ContentChange[] {
  const changes: ContentChange[] = [];
  for (const file of editableFiles) {
    const packFile = getPackFile(state.pack, file);
    if (packFile === undefined || !packFile.isReadable || packFile.data === null) continue;
    if (!Object.hasOwn(state.workingData, file)) continue;
    const working = state.workingData[file];
    if (deepEqual(state.baselineData[file], working)) continue;
    changes.push({
      file,
      data: structuredClone(working),
      revision: packFile.revision,
    });
  }
  return changes;
}

export function validateIdentifier(
  state: EditorState,
  file: EditableFile,
  rawIdentifier: string,
): string | null {
  const candidate = rawIdentifier.trim();
  if (candidate.length === 0) {
    return '請輸入固定代號。';
  }
  if (!identifierPattern.test(candidate)) {
    return '代號只能使用小寫英文、數字和連字號。';
  }
  const entries = getCollectionEntries(state, file);
  if (entries.some((entry) => entry['id'] === candidate)) {
    return '此代號已存在，請使用其他代號。';
  }
  if (file === 'characters.json') {
    const scenarioData = getFileData(state, 'scenario.json');
    if (isPlainObject(scenarioData) && Array.isArray(scenarioData['anonymousOfficers'])) {
      const collidesAnonymous = scenarioData['anonymousOfficers'].some(
        (officer) => isPlainObject(officer) && officer['id'] === candidate,
      );
      if (collidesAnonymous) {
        return '此代號與勢力配置中的無名武將重複，請使用其他代號。';
      }
    }
  }
  return null;
}

function firstEntryId(state: EditorState, file: EditableFile): string {
  const entries = getCollectionEntries(state, file);
  const first = entries[0];
  return first !== undefined && typeof first['id'] === 'string' ? first['id'] : '';
}

function createDefaultEntry(state: EditorState, file: EditableFile, newId: string): Record<string, unknown> {
  const defaultImage = state.pack.imagePaths[0] ?? 'characters/placeholder.png';
  switch (file) {
    case 'characters.json': {
      const defaultSkillId = firstEntryId(state, 'personal-skills.json');
      return {
        id: newId,
        name: '新武將',
        factionId: firstEntryId(state, 'factions.json'),
        troopTypeId: firstEntryId(state, 'troop-types.json'),
        abilities: { attack: 5, defense: 5, intellect: 5, speed: 5 },
        strategy: { exploration: 5, negotiation: 5, construction: 5 },
        growthAbilities: ['attack', 'defense'],
        personalSkills:
          defaultSkillId !== '' ? [{ personalSkillId: defaultSkillId, familiarity: 0 }] : [],
        leadership: 5,
        portrait: defaultImage,
      };
    }
    case 'factions.json':
      return {
        id: newId,
        name: '新勢力',
        color: '#5a6b7c',
      };
    case 'troop-types.json':
      return {
        id: newId,
        name: '新兵種',
        attack: 70,
        defense: 25,
        baseWait: 100,
        attackReach: 'front',
        attackAbility: 'attack',
        attackEffect: 'slash',
        ignoredDefenseShare: 0,
        canCounter: true,
        provokesCounter: true,
        strongAgainst: '',
        trait: {
          kind: 'charge',
          name: '新特性',
          description: '輸入特性說明。',
          cooldown: 2,
          damageMultiplier: 1.2,
          effect: 'charge',
        },
      };
    case 'items.json':
      return {
        id: newId,
        name: '新道具',
        category: 'consumable',
        description: '輸入道具說明。',
        icon: defaultImage,
        effect: {
          kind: 'heal-in-duel',
          share: 0.5,
        },
        goldPrice: 100,
        spiritStonePrice: null,
      };
    case 'personal-skills.json':
      return {
        id: newId,
        name: '新個人技能',
        description: '輸入技能說明。',
        kind: 'strike-one',
        power: 1.5,
        cooldown: 3,
        effect: 'slash',
      };
    case 'duel-enemies.json':
      return {
        id: newId,
        name: '新迷宮敵人',
        portrait: defaultImage,
        health: 100,
        attack: 20,
        defense: 5,
        speed: 5,
        personalSkillId: firstEntryId(state, 'personal-skills.json'),
      };
    default:
      return { id: newId };
  }
}

export function addEntry(state: EditorState, file: EditableFile, newId: string): EditorState {
  if (!collectionFiles.has(file)) return state;
  if (validateIdentifier(state, file, newId) !== null) return state;
  const nextWorkingData = structuredClone(state.workingData);
  const currentList = nextWorkingData[file];
  if (!Array.isArray(currentList)) return state;
  currentList.push(createDefaultEntry(state, file, newId.trim()));
  return pushWorkingSnapshot(state, nextWorkingData);
}

export function duplicateEntry(
  state: EditorState,
  file: EditableFile,
  sourceId: string,
  newId: string,
): EditorState {
  if (!collectionFiles.has(file)) return state;
  if (validateIdentifier(state, file, newId) !== null) return state;
  const nextWorkingData = structuredClone(state.workingData);
  const currentList = nextWorkingData[file];
  if (!Array.isArray(currentList)) return state;
  const source = currentList.find((item) => isPlainObject(item) && item['id'] === sourceId);
  if (!isPlainObject(source)) return state;
  const copy = structuredClone(source);
  copy['id'] = newId.trim();
  if (typeof copy['name'] === 'string' && copy['name'].trim().length > 0) {
    copy['name'] = `${copy['name']}（複製）`;
  }
  currentList.push(copy);
  return pushWorkingSnapshot(state, nextWorkingData);
}

export function deleteEntry(state: EditorState, file: EditableFile, entryId: string): EditorState {
  if (!collectionFiles.has(file)) return state;
  const nextWorkingData = structuredClone(state.workingData);
  const currentList = nextWorkingData[file];
  if (!Array.isArray(currentList)) return state;
  const nextList = currentList.filter((item) => !(isPlainObject(item) && item['id'] === entryId));
  if (nextList.length === currentList.length) return state;
  nextWorkingData[file] = nextList;
  return pushWorkingSnapshot(state, nextWorkingData);
}

export function resetStateWithPack(pack: ContentPack): EditorState {
  return createEditorState(pack);
}
