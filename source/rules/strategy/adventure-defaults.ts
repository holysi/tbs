import type { GameContent } from '../../contracts/content.ts';

export function officerDefaults(content: GameContent, officerId: unknown) {
  const skill = content.characters.find(character => character.id === officerId)?.personalSkillId;
  return {
    personalSkillId: content.adventure?.personalSkills.find(entry => entry.id === skill)?.id ?? '',
    equipment: { singleItemId: null, specialItemId: null, isPermitEnabled: true },
    familiarity: 0, lastInteractionTurn: 0, abilityItemUses: 0,
  };
}

export function adventureDefaults() {
  return {
    pendingDungeon: null, knownDungeonIds: [], clearedDungeonIds: [], inventory: [],
    discoveryProgress: [], storyChoices: [], unlockedPictureIds: [],
  };
}
