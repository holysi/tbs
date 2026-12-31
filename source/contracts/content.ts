import type { SoundHits } from './sound.ts';
import type { AdventureContent } from './adventure.ts';
import type { StrategyContent } from './strategy.ts';

export type AbilityName = 'attack' | 'defense' | 'intellect' | 'speed';

export type AbilityScores = Record<AbilityName, number>;

export type StrategyScores = {
  exploration: number;
  negotiation: number;
  construction: number;
};

export type TraitKind = 'guard-ally' | 'charge' | 'volley' | 'shield-ally';

export type EffectKind =
  | 'slash'
  | 'thrust'
  | 'heavy'
  | 'gunshot'
  | 'volley'
  | 'arrow'
  | 'arrow-volley'
  | 'throw'
  | 'charge'
  | 'flame'
  | 'spirit'
  | 'heal'
  | 'barrier'
  | 'guard';

export type TroopTrait = {
  kind: TraitKind;
  name: string;
  description: string;
  cooldown: number;
  damageMultiplier: number;
  effect: EffectKind;
};

export type AttackReach = 'front' | 'all';

export type TroopType = {
  id: string;
  name: string;
  attack: number;
  defense: number;
  baseWait: number;
  attackReach: AttackReach;
  attackAbility: 'attack' | 'intellect';
  attackEffect: EffectKind;
  ignoredDefenseShare: number;
  canCounter: boolean;
  provokesCounter: boolean;
  strongAgainst: string;
  trait: TroopTrait;
};

export type CharacterSkill = { personalSkillId: string; familiarity: number };

export type Character = {
  id: string;
  name: string;
  factionId: string;
  troopTypeId: string;
  abilities: AbilityScores;
  strategy: StrategyScores;
  growthAbilities: AbilityName[];
  personalSkills: CharacterSkill[];
  leadership: number;
  portrait: string;
};

export type Faction = {
  id: string;
  name: string;
  color: string;
};

export type BattleSettings = {
  abilityBonusPerPoint: number;
  damageScale: number;
  defenseWeight: number;
  randomMinimum: number;
  randomMaximum: number;
  advantageMultiplier: number;
  counterMultiplier: number;
  missChance: number;
  criticalChance: number;
  criticalMultiplier: number;
  waitReductionPerSpeed: number;
  actionsPerUnit: number;
  maximumUnitsPerSide: number;
  columnsPerRow: number;
};

export type PlayableScenario = {
  campaign: StrategyContent;
  adventure: AdventureContent | null;
};

export type GameContent = {
  id: string;
  name: string;
  formatVersion: number;
  revision: number;
  battleSettings: BattleSettings;
  factions: Faction[];
  troopTypes: TroopType[];
  characters: Character[];
  campaign: StrategyContent | null;
  adventure: AdventureContent | null;
  scenarios?: PlayableScenario[];
  soundHits?: SoundHits;
  wording?: Record<string, string>;
};

export type ContentProblem = {
  file: string;
  entry: string;
  field: string;
  message: string;
};

export type ContentLoadResult = {
  content: GameContent | null;
  problems: ContentProblem[];
};
