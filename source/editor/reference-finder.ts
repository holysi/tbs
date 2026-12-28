import type { EditableFile } from '../contracts/editor.ts';
import { type EditorState, getCollectionEntries, getFileData, isPlainObject } from './editor-state.ts';

export type ReferenceLocation = {
  source: string;
  detail: string;
};

function labelForEntry(entry: Record<string, unknown>, fallback: string): string {
  return typeof entry['name'] === 'string' && entry['name'].trim().length > 0
    ? entry['name']
    : fallback;
}

function findFactionName(state: EditorState, factionId: string): string {
  const faction = getCollectionEntries(state, 'factions.json').find((entry) => entry['id'] === factionId);
  return faction !== undefined ? labelForEntry(faction, factionId) : factionId;
}

function findProvinceName(state: EditorState, provinceId: string): string {
  const scenario = getFileData(state, 'scenario.json');
  if (isPlainObject(scenario) && Array.isArray(scenario['provinces'])) {
    const province = scenario['provinces'].find(
      (entry) => isPlainObject(entry) && entry['id'] === provinceId,
    );
    if (isPlainObject(province)) return labelForEntry(province, provinceId);
  }
  return provinceId;
}

function collectCharacterReferences(state: EditorState, characterId: string): ReferenceLocation[] {
  const references: ReferenceLocation[] = [];

  const scenario = getFileData(state, 'scenario.json');
  if (isPlainObject(scenario) && Array.isArray(scenario['startingFactions'])) {
    for (const faction of scenario['startingFactions']) {
      if (!isPlainObject(faction) || !Array.isArray(faction['characterIds'])) continue;
      if (faction['characterIds'].includes(characterId)) {
        const factionId = typeof faction['factionId'] === 'string' ? faction['factionId'] : '';
        references.push({
          source: '勢力配置',
          detail: `${findFactionName(state, factionId)}的起始武將`,
        });
      }
    }
  }
  if (isPlainObject(scenario) && isPlainObject(scenario['talentPools'])) {
    const talentPools = scenario['talentPools'];
    if (Array.isArray(talentPools['settled'])) {
      for (const pool of talentPools['settled']) {
        if (!isPlainObject(pool) || !Array.isArray(pool['characterIds'])) continue;
        if (pool['characterIds'].includes(characterId)) {
          const provinceId = typeof pool['provinceId'] === 'string' ? pool['provinceId'] : '';
          references.push({
            source: '勢力配置',
            detail: `${findProvinceName(state, provinceId)}的固定人才庫`,
          });
        }
      }
    }
    if (
      Array.isArray(talentPools['roamingCharacterIds']) &&
      talentPools['roamingCharacterIds'].includes(characterId)
    ) {
      references.push({
        source: '勢力配置',
        detail: '流動人才庫',
      });
    }
  }

  const storyEvents = getFileData(state, 'story-events.json');
  if (Array.isArray(storyEvents)) {
    for (const event of storyEvents) {
      if (!isPlainObject(event)) continue;
      const eventName = labelForEntry(event, typeof event['id'] === 'string' ? event['id'] : '未命名事件');
      const roles = new Set<string>();

      if (Array.isArray(event['conditions'])) {
        for (const condition of event['conditions']) {
          if (isPlainObject(condition) && condition['characterId'] === characterId) {
            roles.add('觸發條件');
          }
        }
      }

      if (Array.isArray(event['results'])) {
        for (const result of event['results']) {
          if (!isPlainObject(result)) continue;
          const kind = result['kind'];
          if (result['characterId'] === characterId) {
            if (kind === 'character-joins') roles.add('武將加入');
            else if (kind === 'raise-ability') roles.add('能力獎勵');
            else if (kind === 'raise-troop-limit') roles.add('兵力上限獎勵');
            else if (kind === 'learn-skill') roles.add('習得個人技能');
            else roles.add('事件結果');
          }
          if (kind === 'show-dialogue' && Array.isArray(result['lines'])) {
            if (result['lines'].some((line) => isPlainObject(line) && line['characterId'] === characterId)) {
              roles.add('對話演出');
            }
          }
          if (kind === 'offer-choice' && Array.isArray(result['choices'])) {
            const matchedChoice = result['choices'].some(
              (choice) =>
                isPlainObject(choice) &&
                Array.isArray(choice['lines']) &&
                choice['lines'].some((line) => isPlainObject(line) && line['characterId'] === characterId),
            );
            if (matchedChoice) roles.add('選項對話');
          }
        }
      }

      if (roles.size > 0) {
        references.push({
          source: '劇情事件',
          detail: `${eventName}（${[...roles].join('、')}）`,
        });
      }
    }
  }

  return references;
}

function collectItemReferences(state: EditorState, itemId: string): ReferenceLocation[] {
  const references: ReferenceLocation[] = [];

  const dungeons = getFileData(state, 'dungeons.json');
  if (Array.isArray(dungeons)) {
    for (const dungeon of dungeons) {
      if (!isPlainObject(dungeon) || !Array.isArray(dungeon['floors'])) continue;
      const dungeonName = labelForEntry(dungeon, '未命名迷宮');
      dungeon['floors'].forEach((floor, floorIndex) => {
        if (!isPlainObject(floor) || !Array.isArray(floor['rooms'])) return;
        for (const room of floor['rooms']) {
          if (!isPlainObject(room) || !Array.isArray(room['loot'])) continue;
          const hasItem = room['loot'].some((entry) => isPlainObject(entry) && entry['itemId'] === itemId);
          if (hasItem) {
            const roomName = labelForEntry(room, '房間');
            references.push({
              source: '迷宮',
              detail: `${dungeonName}・第 ${floorIndex + 1} 層「${roomName}」戰利品`,
            });
          }
        }
      });
    }
  }

  const discoveries = getFileData(state, 'discoveries.json');
  if (Array.isArray(discoveries)) {
    for (const group of discoveries) {
      if (!isPlainObject(group) || !Array.isArray(group['discoveries'])) continue;
      const provinceId = typeof group['provinceId'] === 'string' ? group['provinceId'] : '';
      const hasItem = group['discoveries'].some(
        (entry) => isPlainObject(entry) && entry['kind'] === 'item' && entry['itemId'] === itemId,
      );
      if (hasItem) {
        references.push({
          source: '領國探索',
          detail: `${findProvinceName(state, provinceId)}的探索發現`,
        });
      }
    }
  }

  const storyEvents = getFileData(state, 'story-events.json');
  if (Array.isArray(storyEvents)) {
    for (const event of storyEvents) {
      if (!isPlainObject(event) || !Array.isArray(event['results'])) continue;
      const hasItem = event['results'].some(
        (result) => isPlainObject(result) && result['kind'] === 'gain-item' && result['itemId'] === itemId,
      );
      if (hasItem) {
        references.push({
          source: '劇情事件',
          detail: `${labelForEntry(event, '未命名事件')}（取得道具）`,
        });
      }
    }
  }

  return references;
}

function collectPersonalSkillReferences(state: EditorState, skillId: string): ReferenceLocation[] {
  const references: ReferenceLocation[] = [];

  for (const character of getCollectionEntries(state, 'characters.json')) {
    const personalSkills = character['personalSkills'];
    const hasSkillInList =
      Array.isArray(personalSkills) &&
      personalSkills.some((entry) => isPlainObject(entry) && entry['personalSkillId'] === skillId);
    if (hasSkillInList || character['personalSkillId'] === skillId) {
      references.push({
        source: '武將',
        detail: `${labelForEntry(character, '未命名武將')}的個人技能`,
      });
    }
  }

  for (const enemy of getCollectionEntries(state, 'duel-enemies.json')) {
    if (enemy['personalSkillId'] === skillId) {
      references.push({
        source: '迷宮敵人',
        detail: `${labelForEntry(enemy, '未命名敵人')}的個人技能`,
      });
    }
  }

  const storyEvents = getFileData(state, 'story-events.json');
  if (Array.isArray(storyEvents)) {
    for (const event of storyEvents) {
      if (!isPlainObject(event) || !Array.isArray(event['results'])) continue;
      const hasSkill = event['results'].some(
        (result) =>
          isPlainObject(result) && result['kind'] === 'learn-skill' && result['personalSkillId'] === skillId,
      );
      if (hasSkill) {
        references.push({
          source: '劇情事件',
          detail: `${labelForEntry(event, '未命名事件')}（習得個人技能）`,
        });
      }
    }
  }

  return references;
}

function collectTroopTypeReferences(state: EditorState, troopTypeId: string): ReferenceLocation[] {
  const references: ReferenceLocation[] = [];

  for (const character of getCollectionEntries(state, 'characters.json')) {
    if (character['troopTypeId'] === troopTypeId) {
      references.push({
        source: '武將',
        detail: `${labelForEntry(character, '未命名武將')}的兵種`,
      });
    }
  }

  for (const troopType of getCollectionEntries(state, 'troop-types.json')) {
    if (troopType['id'] !== troopTypeId && troopType['strongAgainst'] === troopTypeId) {
      references.push({
        source: '兵種與相剋',
        detail: `${labelForEntry(troopType, '未命名兵種')}的剋制目標`,
      });
    }
  }

  for (const item of getCollectionEntries(state, 'items.json')) {
    const effect = item['effect'];
    if (isPlainObject(effect) && effect['kind'] === 'battle-permit' && effect['troopTypeId'] === troopTypeId) {
      references.push({
        source: '道具',
        detail: `${labelForEntry(item, '未命名道具')}的適用兵種`,
      });
    }
  }

  const settings = getFileData(state, 'strategy-settings.json');
  if (isPlainObject(settings) && settings['garrisonTroopTypeId'] === troopTypeId) {
    references.push({ source: '戰略與經濟數值', detail: '守備隊兵種' });
  }

  const scenario = getFileData(state, 'scenario.json');
  if (isPlainObject(scenario) && Array.isArray(scenario['anonymousOfficers'])) {
    for (const officer of scenario['anonymousOfficers']) {
      if (isPlainObject(officer) && officer['troopTypeId'] === troopTypeId) {
        references.push({
          source: '勢力配置',
          detail: `無名武將「${labelForEntry(officer, '無名武將')}」的兵種`,
        });
      }
    }
  }

  return references;
}

function collectFactionReferences(state: EditorState, factionId: string): ReferenceLocation[] {
  const references: ReferenceLocation[] = [];

  for (const character of getCollectionEntries(state, 'characters.json')) {
    if (character['factionId'] === factionId) {
      references.push({
        source: '武將',
        detail: `${labelForEntry(character, '未命名武將')}的所屬勢力`,
      });
    }
  }

  const scenario = getFileData(state, 'scenario.json');
  if (isPlainObject(scenario)) {
    if (scenario['playerFactionId'] === factionId) {
      references.push({
        source: '勢力配置',
        detail: '玩家勢力',
      });
    }
    if (Array.isArray(scenario['startingFactions'])) {
      if (scenario['startingFactions'].some((entry) => isPlainObject(entry) && entry['factionId'] === factionId)) {
        references.push({
          source: '勢力配置',
          detail: '起始勢力配置',
        });
      }
    }
    if (Array.isArray(scenario['anonymousOfficers'])) {
      for (const officer of scenario['anonymousOfficers']) {
        if (isPlainObject(officer) && officer['factionId'] === factionId) {
          references.push({
            source: '勢力配置',
            detail: `無名武將「${labelForEntry(officer, '無名武將')}」`,
          });
        }
      }
    }
  }

  return references;
}

function collectDuelEnemyReferences(state: EditorState, enemyId: string): ReferenceLocation[] {
  const references: ReferenceLocation[] = [];
  const dungeons = getFileData(state, 'dungeons.json');
  if (Array.isArray(dungeons)) {
    for (const dungeon of dungeons) {
      if (!isPlainObject(dungeon) || !Array.isArray(dungeon['floors'])) continue;
      const dungeonName = labelForEntry(dungeon, '未命名迷宮');
      dungeon['floors'].forEach((floor, floorIndex) => {
        if (!isPlainObject(floor) || !Array.isArray(floor['rooms'])) return;
        for (const room of floor['rooms']) {
          if (!isPlainObject(room) || !Array.isArray(room['enemyIds'])) continue;
          if (room['enemyIds'].includes(enemyId)) {
            references.push({
              source: '迷宮',
              detail: `${dungeonName}・第 ${floorIndex + 1} 層「${labelForEntry(room, '房間')}」`,
            });
          }
        }
      });
    }
  }
  return references;
}

export function findReferences(
  state: EditorState,
  file: EditableFile,
  entryId: string,
): ReferenceLocation[] {
  switch (file) {
    case 'characters.json':
      return collectCharacterReferences(state, entryId);
    case 'items.json':
      return collectItemReferences(state, entryId);
    case 'personal-skills.json':
      return collectPersonalSkillReferences(state, entryId);
    case 'troop-types.json':
      return collectTroopTypeReferences(state, entryId);
    case 'factions.json':
      return collectFactionReferences(state, entryId);
    case 'duel-enemies.json':
      return collectDuelEnemyReferences(state, entryId);
    default:
      return [];
  }
}
