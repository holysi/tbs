import type { Collection } from '../contracts/collection.ts';
import type { GameContent } from '../contracts/content.ts';
import { formatWording } from '../content/wording.ts';
import { isAdventureAvailable } from './adventure-formatters.ts';
import { resolvePortraitAddress } from './battle-formatters.ts';

export type PictureEntry = {
  pictureId: string;
  isUnlocked: boolean;
  displayName: string;
  description: string;
  imageAddress: string | null;
};

export type OfficerEntry = {
  officerId: string;
  isUnlocked: boolean;
  displayName: string;
  troopTypeName: string;
  portraitAddress: string | null;
};

export type OfficerGroup = {
  factionId: string;
  factionName: string;
  factionColor: string;
  unlockedCount: number;
  officers: OfficerEntry[];
};

export type OfficerProfile = {
  displayName: string;
  factionName: string;
  troopTypeName: string;
  portraitAddress: string | null;
  scores: [string, number][];
  skills: { name: string; description: string; familiarity: number }[];
};

export type GalleryCounts = {
  unlockedPictures: number;
  totalPictures: number;
  unlockedOfficers: number;
  totalOfficers: number;
};

export function buildPictureEntries(
  collection: Collection,
  content: GameContent,
  contentAddress: string,
): PictureEntry[] {
  const unlockedIds = new Set(collection.pictureIds);
  return (content.adventure?.pictures ?? []).map((picture) => {
    const isUnlocked = unlockedIds.has(picture.id);
    return {
      pictureId: picture.id,
      isUnlocked,
      displayName: isUnlocked ? picture.name : '尚未解鎖',
      description: isUnlocked ? picture.description : '',
      imageAddress: isUnlocked ? resolvePortraitAddress(contentAddress, picture.image) : null,
    };
  });
}

function findTroopTypeName(content: GameContent, troopTypeId: string): string {
  return content.troopTypes.find((entry) => entry.id === troopTypeId)?.name ?? troopTypeId;
}

export function buildOfficerGroups(
  collection: Collection,
  content: GameContent,
  contentAddress: string,
): OfficerGroup[] {
  const unlockedIds = new Set(collection.officerIds);
  return content.factions
    .map((faction) => {
      const officers = content.characters
        .filter((character) => character.factionId === faction.id)
        .map((character) => {
          const isUnlocked = unlockedIds.has(character.id);
          return {
            officerId: character.id,
            isUnlocked,
            displayName: isUnlocked ? character.name : '尚未收錄',
            troopTypeName: isUnlocked ? findTroopTypeName(content, character.troopTypeId) : '',
            portraitAddress: isUnlocked
              ? resolvePortraitAddress(contentAddress, character.portrait)
              : null,
          };
        });
      return {
        factionId: faction.id,
        factionName: faction.name,
        factionColor: faction.color,
        unlockedCount: officers.filter((officer) => officer.isUnlocked).length,
        officers,
      };
    })
    .filter((group) => group.officers.length > 0);
}

export function buildOfficerProfile(
  officerId: string,
  collection: Collection,
  content: GameContent,
  contentAddress: string,
): OfficerProfile | null {
  const character = content.characters.find((entry) => entry.id === officerId);
  if (character === undefined || !collection.officerIds.includes(officerId)) return null;
  const { abilities, strategy } = character;
  return {
    displayName: character.name,
    factionName:
      content.factions.find((entry) => entry.id === character.factionId)?.name ?? character.factionId,
    troopTypeName: findTroopTypeName(content, character.troopTypeId),
    portraitAddress: resolvePortraitAddress(contentAddress, character.portrait),
    scores: [
      ['攻', abilities.attack],
      ['防', abilities.defense],
      ['知', abilities.intellect],
      ['速', abilities.speed],
      [formatWording(content, 'strategy-stat-leadership'), character.leadership],
      ...(isAdventureAvailable(content) ? [['探索', strategy.exploration] as [string, number]] : []),
      ['交涉', strategy.negotiation],
      ['建設', strategy.construction],
    ],
    skills: character.personalSkills.flatMap(({ personalSkillId, familiarity }) => {
      const skill = content.adventure?.personalSkills.find((entry) => entry.id === personalSkillId);
      return skill === undefined
        ? []
        : [{ name: skill.name, description: skill.description, familiarity }];
    }),
  };
}

export function countGallery(collection: Collection, content: GameContent): GalleryCounts {
  const pictures = content.adventure?.pictures ?? [];
  const pictureIds = new Set(collection.pictureIds);
  const officerIds = new Set(collection.officerIds);
  return {
    unlockedPictures: pictures.filter((picture) => pictureIds.has(picture.id)).length,
    totalPictures: pictures.length,
    unlockedOfficers: content.characters.filter((character) => officerIds.has(character.id)).length,
    totalOfficers: content.characters.length,
  };
}
