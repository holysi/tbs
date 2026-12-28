import { calculateTroopLimit } from '../rules/strategy/economy.ts';
import type { BattlePosition, BattleSide } from '../contracts/battle.ts';
import type { Character, ContentProblem, GameContent, TroopType } from '../contracts/content.ts';
import type { FormationState, FormationUnit } from './formation-state.ts';

export type PracticeRosterResult = {
  formation: FormationState;
  problems: ContentProblem[];
};

const rosterFileName = 'practice-battle.json';

function findNextFreeSlot(
  preferredRow: 'front' | 'back',
  columnsPerRow: number,
  occupied: Set<string>,
): BattlePosition | null {
  const secondaryRow = preferredRow === 'front' ? 'back' : 'front';
  for (const row of [preferredRow, secondaryRow] as const) {
    for (let column = 0; column < columnsPerRow; column += 1) {
      const key = `${row}:${column}`;
      if (!occupied.has(key)) {
        occupied.add(key);
        return { row, column };
      }
    }
  }
  return null;
}

const troopsWithoutCampaign = 1000;

function calculateStartingTroops(character: Character, content: GameContent): number {
  return content.campaign === null
    ? troopsWithoutCampaign
    : calculateTroopLimit(character.leadership, 1, content);
}

function assignDefaultPositions(
  characters: Character[],
  content: GameContent,
  side: BattleSide,
  troopTypesById: Map<string, TroopType>,
  columnsPerRow: number,
  troops: number | null = null,
): FormationUnit[] {
  const occupied = new Set<string>();
  const units: FormationUnit[] = [];
  for (let index = 0; index < characters.length; index += 1) {
    const character = characters[index];
    if (character === undefined) continue;
    const troopType = troopTypesById.get(character.troopTypeId);
    const preferredRow = troopType?.attackReach === 'front' ? 'front' : 'back';
    const position = findNextFreeSlot(preferredRow, columnsPerRow, occupied);
    if (position === null) break;
    units.push({
      unitId: `${side}-${index + 1}-${character.id}`,
      characterId: character.id,
      troops: troops ?? calculateStartingTroops(character, content),
      position,
    });
  }
  return units;
}

function getSideCapacity(content: GameContent): number {
  return Math.max(
    1,
    Math.min(content.battleSettings.maximumUnitsPerSide, content.battleSettings.columnsPerRow * 2),
  );
}

function buildFallbackSelection(
  usableCharacters: Character[],
  capacity: number,
): { attacker: Character[]; defender: Character[] } {
  if (usableCharacters.length >= capacity + 1) {
    return {
      attacker: usableCharacters.slice(0, capacity),
      defender: usableCharacters.slice(capacity, capacity * 2),
    };
  }
  if (usableCharacters.length >= 2) {
    const attackerCount = Math.ceil(usableCharacters.length / 2);
    return {
      attacker: usableCharacters.slice(0, attackerCount),
      defender: usableCharacters.slice(attackerCount),
    };
  }
  if (usableCharacters.length === 1 && usableCharacters[0] !== undefined) {
    return {
      attacker: [usableCharacters[0]],
      defender: [usableCharacters[0]],
    };
  }
  return { attacker: [], defender: [] };
}

function getUsableCharacters(content: GameContent): {
  usableCharacters: Character[];
  charactersById: Map<string, Character>;
  troopTypesById: Map<string, TroopType>;
} {
  const troopTypesById = new Map<string, TroopType>();
  for (const troopType of content.troopTypes) {
    troopTypesById.set(troopType.id, troopType);
  }
  const usableCharacters: Character[] = [];
  const charactersById = new Map<string, Character>();
  for (const character of content.characters) {
    if (!troopTypesById.has(character.troopTypeId)) continue;
    usableCharacters.push(character);
    charactersById.set(character.id, character);
  }
  return { usableCharacters, charactersById, troopTypesById };
}

export function createFallbackFormation(
  content: GameContent,
  problemMessage: string,
): PracticeRosterResult {
  const { usableCharacters, troopTypesById } = getUsableCharacters(content);
  const capacity = getSideCapacity(content);
  const selection = buildFallbackSelection(usableCharacters, capacity);
  const columnsPerRow = content.battleSettings.columnsPerRow;
  return {
    formation: {
      attacker: assignDefaultPositions(selection.attacker, content, 'attacker', troopTypesById, columnsPerRow),
      defender: assignDefaultPositions(selection.defender, content, 'defender', troopTypesById, columnsPerRow),
      selectedUnitId: null,
    },
    problems: [
      {
        file: rosterFileName,
        entry: '全部',
        field: 'roster',
        message: problemMessage,
      },
    ],
  };
}

function resolveSideList(
  rawList: unknown[],
  fieldName: 'attacker' | 'defender',
  charactersById: Map<string, Character>,
  capacity: number,
  problems: ContentProblem[],
): Character[] {
  const selected: Character[] = [];
  const usedIds = new Set<string>();
  for (let index = 0; index < rawList.length; index += 1) {
    const entry = rawList[index];
    if (typeof entry !== 'string' || entry.trim() === '') {
      problems.push({
        file: rosterFileName,
        entry: `第 ${index + 1} 筆`,
        field: fieldName,
        message: '武將代號必須是非空文字，已略過',
      });
      continue;
    }
    if (usedIds.has(entry)) {
      problems.push({
        file: rosterFileName,
        entry,
        field: fieldName,
        message: '同一陣營重複列出相同武將，已略過',
      });
      continue;
    }
    const character = charactersById.get(entry);
    if (character === undefined) {
      problems.push({
        file: rosterFileName,
        entry,
        field: fieldName,
        message: '找不到此武將，已略過',
      });
      continue;
    }
    if (selected.length >= capacity) {
      problems.push({
        file: rosterFileName,
        entry,
        field: fieldName,
        message: `超出每方出戰上限 ${capacity} 名，已略過`,
      });
      continue;
    }
    usedIds.add(entry);
    selected.push(character);
  }
  return selected;
}

function resolveDefenderTroops(value: unknown, problems: ContentProblem[]): number | null {
  if (value === undefined) return null;
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return value;
  problems.push({
    file: rosterFileName,
    entry: '全部',
    field: 'defenderTroops',
    message: '敵方兵力必須是正整數，已改用各武將的兵力上限',
  });
  return null;
}

export function resolvePracticeRoster(rawText: string, content: GameContent): PracticeRosterResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return createFallbackFormation(content, '練習合戰名單不是合法的 JSON，已改依內容順序配置雙方武將');
  }

  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return createFallbackFormation(content, '練習合戰名單格式錯誤，已改依內容順序配置雙方武將');
  }

  const record = parsed as Record<string, unknown>;
  if (!Array.isArray(record['attacker']) || !Array.isArray(record['defender'])) {
    return createFallbackFormation(
      content,
      '練習合戰名單缺少進攻方或防守方名單陣列，已改依內容順序配置雙方武將',
    );
  }

  const { usableCharacters, charactersById, troopTypesById } = getUsableCharacters(content);
  const capacity = getSideCapacity(content);
  const problems: ContentProblem[] = [];

  const attackerCharacters = resolveSideList(
    record['attacker'],
    'attacker',
    charactersById,
    capacity,
    problems,
  );
  const defenderCharacters = resolveSideList(
    record['defender'],
    'defender',
    charactersById,
    capacity,
    problems,
  );

  if (attackerCharacters.length === 0 || defenderCharacters.length === 0) {
    const fallback = buildFallbackSelection(usableCharacters, capacity);
    problems.push({
      file: rosterFileName,
      entry: '全部',
      field: 'roster',
      message: '練習名單中至少有一方沒有可用武將，已改依內容順序配置雙方武將',
    });
    const columnsPerRow = content.battleSettings.columnsPerRow;
    return {
      formation: {
        attacker: assignDefaultPositions(fallback.attacker, content, 'attacker', troopTypesById, columnsPerRow),
        defender: assignDefaultPositions(fallback.defender, content, 'defender', troopTypesById, columnsPerRow),
        selectedUnitId: null,
      },
      problems,
    };
  }

  const columnsPerRow = content.battleSettings.columnsPerRow;
  return {
    formation: {
      attacker: assignDefaultPositions(attackerCharacters, content, 'attacker', troopTypesById, columnsPerRow),
      defender: assignDefaultPositions(
        defenderCharacters,
        content,
        'defender',
        troopTypesById,
        columnsPerRow,
        resolveDefenderTroops(record['defenderTroops'], problems),
      ),
      selectedUnitId: null,
    },
    problems,
  };
}
