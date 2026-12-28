export function officerDefaults() {
  return {
    learnedSkillIds: [] as string[],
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
