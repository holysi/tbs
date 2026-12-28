import type { ItemCategory, ItemEffect, PersonalSkill } from '../contracts/adventure.ts';
import type { EditableFile } from '../contracts/editor.ts';
import { describeImagePath } from './character-metrics.ts';
import { type EditorState, findEntryById, getCollectionEntries, isPlainObject } from './editor-state.ts';
import {
  getSettingsDefinitions,
  itemCategoryMetadata,
  itemEffectKindLabels,
  personalSkillKindLabels,
  type SettingFieldDefinition,
} from './field-catalog.ts';

function normalizeQuery(query: string): string {
  return query.trim().toLowerCase();
}

function buildEntrySearchText(
  state: EditorState,
  file: EditableFile,
  entry: Record<string, unknown>,
): string {
  const parts: string[] = [];
  if (typeof entry['name'] === 'string') parts.push(entry['name']);
  if (typeof entry['description'] === 'string') parts.push(entry['description']);
  if (typeof entry['id'] === 'string') parts.push(entry['id']);

  if (file === 'characters.json') {
    const factionId = typeof entry['factionId'] === 'string' ? entry['factionId'] : '';
    const troopTypeId = typeof entry['troopTypeId'] === 'string' ? entry['troopTypeId'] : '';
    const faction = findEntryById(getCollectionEntries(state, 'factions.json'), factionId);
    const troopType = findEntryById(getCollectionEntries(state, 'troop-types.json'), troopTypeId);
    if (faction !== undefined && typeof faction['name'] === 'string') parts.push(faction['name']);
    if (troopType !== undefined && typeof troopType['name'] === 'string') parts.push(troopType['name']);
    const skillEntries = getCollectionEntries(state, 'personal-skills.json');
    const personalSkills = entry['personalSkills'];
    if (Array.isArray(personalSkills)) {
      for (const skillItem of personalSkills) {
        if (!isPlainObject(skillItem) || typeof skillItem['personalSkillId'] !== 'string') continue;
        const skill = findEntryById(skillEntries, skillItem['personalSkillId']);
        if (skill !== undefined && typeof skill['name'] === 'string') parts.push(skill['name']);
      }
    }
  }

  if (file === 'items.json') {
    const category = entry['category'];
    if (typeof category === 'string' && Object.hasOwn(itemCategoryMetadata, category)) {
      parts.push(itemCategoryMetadata[category as ItemCategory].label);
    }
    const effect = entry['effect'];
    if (isPlainObject(effect) && typeof effect['kind'] === 'string') {
      if (Object.hasOwn(itemEffectKindLabels, effect['kind'])) {
        parts.push(itemEffectKindLabels[effect['kind'] as ItemEffect['kind']]);
      }
    }
  }

  if (file === 'personal-skills.json') {
    const kind = entry['kind'];
    if (typeof kind === 'string' && Object.hasOwn(personalSkillKindLabels, kind)) {
      parts.push(personalSkillKindLabels[kind as PersonalSkill['kind']]);
    }
  }

  if (file === 'troop-types.json') {
    const trait = entry['trait'];
    if (isPlainObject(trait)) {
      if (typeof trait['name'] === 'string') parts.push(trait['name']);
      if (typeof trait['description'] === 'string') parts.push(trait['description']);
    }
  }

  return parts.join(' ').toLowerCase();
}

export function filterEntriesByQuery(
  state: EditorState,
  file: EditableFile,
  query: string,
): string[] {
  const entries = getCollectionEntries(state, file);
  const normalized = normalizeQuery(query);
  const matched: string[] = [];
  for (const entry of entries) {
    const entryId = entry['id'];
    if (typeof entryId !== 'string') continue;
    if (normalized.length === 0 || buildEntrySearchText(state, file, entry).includes(normalized)) {
      matched.push(entryId);
    }
  }
  return matched;
}

export function filterSettingsByQuery(
  file: EditableFile,
  query: string,
): SettingFieldDefinition[] {
  const definitions = [...getSettingsDefinitions(file)];
  const normalized = normalizeQuery(query);
  if (normalized.length === 0) return definitions;
  return definitions.filter((field) => {
    const haystack = `${field.label} ${field.description} ${field.unit}`.toLowerCase();
    return haystack.includes(normalized);
  });
}

export function filterImagePathsByQuery(state: EditorState, query: string): string[] {
  const normalized = normalizeQuery(query);
  if (normalized.length === 0) return [...state.pack.imagePaths];
  return state.pack.imagePaths.filter((imagePath) =>
    describeImagePath(state, imagePath).keywords.includes(normalized),
  );
}
