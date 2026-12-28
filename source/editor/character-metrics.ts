import type { AbilityName, AbilityScores } from '../contracts/content.ts';
import {
  type EditorState,
  findEntryById,
  getCollectionEntries,
  getFileData,
  isPlainObject,
} from './editor-state.ts';
import { troopLimitFromSettings } from '../rules/strategy/economy.ts';
import { abilityOrder } from './field-catalog.ts';
import { roundDecimal } from './percentage.ts';

export type DuelPreview = {
  attackAbility: 'attack' | 'intellect';
  levelOneHealth: number;
  levelOneAttack: number;
  levelTenHealth: number;
  levelTenAttack: number;
  levelTenAbilityScore: number;
};

function readNumber(record: Record<string, unknown>, key: string, fallback: number): number {
  const value = record[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function readAbilities(character: Record<string, unknown>): AbilityScores {
  const abilities = isPlainObject(character['abilities']) ? character['abilities'] : {};
  return {
    attack: readNumber(abilities, 'attack', 0),
    defense: readNumber(abilities, 'defense', 0),
    intellect: readNumber(abilities, 'intellect', 0),
    speed: readNumber(abilities, 'speed', 0),
  };
}

export function calculateTroopTypeAverages(
  state: EditorState,
  troopTypeId: string,
): AbilityScores {
  const characters = getCollectionEntries(state, 'characters.json').filter(
    (entry) => entry['troopTypeId'] === troopTypeId,
  );
  if (characters.length === 0) {
    return { attack: 0, defense: 0, intellect: 0, speed: 0 };
  }
  const totals: AbilityScores = { attack: 0, defense: 0, intellect: 0, speed: 0 };
  for (const character of characters) {
    const scores = readAbilities(character);
    for (const ability of abilityOrder) {
      totals[ability] += scores[ability];
    }
  }
  return {
    attack: roundDecimal(totals.attack / characters.length, 1),
    defense: roundDecimal(totals.defense / characters.length, 1),
    intellect: roundDecimal(totals.intellect / characters.length, 1),
    speed: roundDecimal(totals.speed / characters.length, 1),
  };
}

function simulateGrowthToLevel(
  baseAbilities: AbilityScores,
  growthAbilities: AbilityName[],
  targetLevel: number,
): AbilityScores {
  const grown: AbilityScores = { ...baseAbilities };
  if (growthAbilities.length === 0) return grown;
  for (let level = 2; level <= targetLevel; level += 2) {
    for (let offset = 0; offset < growthAbilities.length; offset += 1) {
      const ability = growthAbilities[(level / 2 - 1 + offset) % growthAbilities.length];
      if (ability !== undefined && grown[ability] < 9) {
        grown[ability] += 1;
        break;
      }
    }
  }
  return grown;
}

export function calculateDuelPreview(
  state: EditorState,
  characterId: string,
): DuelPreview | null {
  const character = findEntryById(getCollectionEntries(state, 'characters.json'), characterId);
  const adventureSettings = getFileData(state, 'adventure-settings.json');
  if (character === undefined || !isPlainObject(adventureSettings)) return null;

  const troopTypes = getCollectionEntries(state, 'troop-types.json');
  const troopType = findEntryById(
    troopTypes,
    typeof character['troopTypeId'] === 'string' ? character['troopTypeId'] : '',
  );
  const attackAbility: 'attack' | 'intellect' =
    troopType !== undefined && troopType['attackAbility'] === 'intellect' ? 'intellect' : 'attack';

  const baseAbilities = readAbilities(character);
  const growthAbilities: AbilityName[] = Array.isArray(character['growthAbilities'])
    ? character['growthAbilities'].filter(
        (entry): entry is AbilityName =>
          entry === 'attack' || entry === 'defense' || entry === 'intellect' || entry === 'speed',
      )
    : [];

  const levelTenAbilities = simulateGrowthToLevel(baseAbilities, growthAbilities, 10);

  const duelBaseHealth = readNumber(adventureSettings, 'duelBaseHealth', 100);
  const duelHealthPerLevel = readNumber(adventureSettings, 'duelHealthPerLevel', 20);
  const duelBaseAttack = readNumber(adventureSettings, 'duelBaseAttack', 10);
  const duelAttackPerLevel = readNumber(adventureSettings, 'duelAttackPerLevel', 2);
  const duelAttackPerAbility = readNumber(adventureSettings, 'duelAttackPerAbility', 2);

  return {
    attackAbility,
    levelOneHealth: duelBaseHealth + duelHealthPerLevel,
    levelOneAttack: duelBaseAttack + duelAttackPerLevel + baseAbilities[attackAbility] * duelAttackPerAbility,
    levelTenHealth: duelBaseHealth + 10 * duelHealthPerLevel,
    levelTenAttack:
      duelBaseAttack + 10 * duelAttackPerLevel + levelTenAbilities[attackAbility] * duelAttackPerAbility,
    levelTenAbilityScore: levelTenAbilities[attackAbility],
  };
}

export type ImageDescription = {
  path: string;
  label: string;
  keywords: string;
};

const folderLabels: Record<string, string> = {
  characters: '武將立繪',
  enemies: '敵人立繪',
  items: '道具圖示',
  maps: '戰略地圖',
  pictures: '獎勵圖片',
  'dungeon-backgrounds': '迷宮背景',
  'battle-backgrounds': '合戰背景',
};

const variantLabels: Record<string, string> = {
  'portrait-normal': '一般立繪',
  'portrait-happy': '喜悅立繪',
  'portrait-angry': '怒容立繪',
  'portrait-serious': '嚴肅立繪',
};

export function describeImagePath(state: EditorState, imagePath: string): ImageDescription {
  const matchedNames: string[] = [];
  for (const character of getCollectionEntries(state, 'characters.json')) {
    if (character['portrait'] === imagePath && typeof character['name'] === 'string') {
      matchedNames.push(character['name']);
    }
  }
  for (const enemy of getCollectionEntries(state, 'duel-enemies.json')) {
    if (enemy['portrait'] === imagePath && typeof enemy['name'] === 'string') {
      matchedNames.push(enemy['name']);
    }
  }
  for (const item of getCollectionEntries(state, 'items.json')) {
    if (item['icon'] === imagePath && typeof item['name'] === 'string') {
      matchedNames.push(item['name']);
    }
  }

  const segments = imagePath.split('/');
  const folder = segments[0] ?? '';
  const folderLabel = folderLabels[folder] ?? '圖片素材';
  const fileBase = (segments[segments.length - 1] ?? '').replace(/\.[^.]+$/, '');
  const variantLabel = variantLabels[fileBase] ?? '';

  let label = folderLabel;
  if (matchedNames.length > 0) {
    label = variantLabel.length > 0
      ? `${matchedNames[0]}・${variantLabel}`
      : `${folderLabel}・${matchedNames[0]}`;
  } else if (segments.length >= 2) {
    const subject = segments.length >= 3 ? segments[1]! : fileBase;
    label = variantLabel.length > 0 ? `${folderLabel}・${subject}（${variantLabel}）` : `${folderLabel}・${subject}`;
  }

  const keywords = [label, folderLabel, variantLabel, ...matchedNames, imagePath].join(' ').toLowerCase();
  return { path: imagePath, label, keywords };
}

export function calculateLevelOneTroopLimit(state: EditorState, leadership: number): number {
  const data = getFileData(state, 'strategy-settings.json');
  const settings = isPlainObject(data) ? data : {};
  return troopLimitFromSettings(leadership, 1, {
    baseTroopLimit: readNumber(settings, 'baseTroopLimit', 0),
    troopLimitPerLeadership: readNumber(settings, 'troopLimitPerLeadership', 0),
    troopLimitPerLevel: readNumber(settings, 'troopLimitPerLevel', 0),
  });
}

export function describeCharacterTalentPool(state: EditorState, characterId: string): string {
  const scenario = getFileData(state, 'scenario.json');
  if (!isPlainObject(scenario) || !isPlainObject(scenario['talentPools'])) {
    return '不屬於人才庫';
  }
  const talentPools = scenario['talentPools'];
  const provinces = Array.isArray(scenario['provinces']) ? scenario['provinces'] : [];
  const resolveProvinceName = (provinceId: string): string => {
    const found = provinces.find((entry) => isPlainObject(entry) && entry['id'] === provinceId);
    if (isPlainObject(found) && typeof found['name'] === 'string' && found['name'].trim().length > 0) {
      return found['name'];
    }
    return provinceId;
  };

  const memberships: string[] = [];
  if (Array.isArray(talentPools['settled'])) {
    for (const pool of talentPools['settled']) {
      if (!isPlainObject(pool) || !Array.isArray(pool['characterIds'])) continue;
      if (pool['characterIds'].includes(characterId)) {
        const provinceId = typeof pool['provinceId'] === 'string' ? pool['provinceId'] : '';
        memberships.push(`固定人才（${resolveProvinceName(provinceId)}）`);
      }
    }
  }
  if (
    Array.isArray(talentPools['roamingCharacterIds']) &&
    talentPools['roamingCharacterIds'].includes(characterId)
  ) {
    memberships.push('流動人才');
  }

  return memberships.length > 0 ? memberships.join('、') : '不屬於人才庫';
}
