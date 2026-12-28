import type { AbilityScores, EffectKind } from './content.ts';
import type { DuelCommand, DuelEvent, DuelFighterSetup, DuelSide, DuelState } from './duel.ts';

export type ItemCategory = 'special' | 'consumable' | 'equipment' | 'army-equipment' | 'permit';

export type ItemEffect =
  | { kind: 'currency' }
  | { kind: 'heal-in-duel'; share: number }
  | { kind: 'fill-troops' }
  | { kind: 'raise-ability'; amount: number; usesPerOfficer: number }
  | { kind: 'raise-all-familiarity'; amount: number }
  | { kind: 'equip-abilities'; abilities: Partial<AbilityScores>; isPermanent: boolean }
  | { kind: 'army-bonus'; bonus: 'experience' | 'income'; share: number }
  | { kind: 'battle-permit'; troopTypeId: string };

export type Item = {
  id: string;
  name: string;
  category: ItemCategory;
  description: string;
  icon: string;
  effect: ItemEffect;
  goldPrice: number | null;
  spiritStonePrice: number | null;
};

export type ItemStack = { itemId: string; count: number };

export type PersonalSkill = {
  id: string;
  name: string;
  description: string;
  kind: 'strike-one' | 'strike-all' | 'heal-one' | 'protect-all';
  power: number;
  cooldown: number;
  effect: EffectKind;
};

export type DuelEnemy = {
  id: string;
  name: string;
  portrait: string;
  health: number;
  attack: number;
  defense: number;
  speed: number;
  personalSkillId: string;
};

export type LootChance = { itemId: string; count: number; chance: number };

export type DungeonRoom =
  | { kind: 'duel'; name: string; enemyIds: string[]; loot: LootChance[] }
  | { kind: 'treasure'; name: string; loot: LootChance[] }
  | { kind: 'rest'; name: string; healShare: number }
  | { kind: 'boss'; name: string; enemyIds: string[]; loot: LootChance[] };

export type Dungeon = {
  id: string;
  name: string;
  description: string;
  provinceId: string;
  background: string;
  floors: { rooms: DungeonRoom[] }[];
};

export type Discovery =
  | { kind: 'dungeon'; dungeonId: string }
  | { kind: 'item'; itemId: string; count: number }
  | { kind: 'gold'; amount: number };

export type ProvinceDiscoveries = { provinceId: string; discoveries: Discovery[] };

export type Picture = { id: string; name: string; description: string; image: string };

export type AdventureSettings = {
  explorationBaseChance: number;
  explorationChancePerAbility: number;
  explorationFailureGold: number;
  explorationExhaustedGold: number;
  interactionFamiliarity: number;
  victoryFamiliarity: number;
  acquaintanceFamiliarity: number;
  trustFamiliarity: number;
  bondFamiliarity: number;
  maximumFamiliarity: number;
  dungeonStrengthPerExperience: number;
  dungeonFamiliarity: number;
  delegationRetreatHealthShare: number;
  permitMinimumTroops: number;
  permitEnemyLossShare: number;
  permitOwnLossShare: number;
  permitExperience: number;
  duelBaseHealth: number;
  duelHealthPerLevel: number;
  duelBaseAttack: number;
  duelAttackPerLevel: number;
  duelAttackPerAbility: number;
  duelBaseDefense: number;
  duelBaseWait: number;
  duelWaitPerSpeed: number;
  duelDefenseWeight: number;
  duelRandomMinimum: number;
  duelRandomMaximum: number;
  duelDefendShare: number;
  duelMissChance: number;
  duelCriticalChance: number;
  duelCriticalMultiplier: number;
};

export type AdventureContent = {
  settings: AdventureSettings;
  items: Item[];
  personalSkills: PersonalSkill[];
  duelEnemies: DuelEnemy[];
  dungeons: Dungeon[];
  discoveries: ProvinceDiscoveries[];
  pictures: Picture[];
};

export type EquipmentSlot = 'single' | 'special';

export type OfficerEquipment = {
  singleItemId: string | null;
  specialItemId: string | null;
  isPermitEnabled: boolean;
};

export type DungeonRunSetup = {
  dungeonId: string;
  seed: number;
  fighters: DuelFighterSetup[];
  healingItems: ItemStack[];
};

export type DungeonRunPhase = 'choosing-room' | 'duel' | 'floor-cleared' | 'finished';

export type DungeonRunState = {
  dungeonId: string;
  phase: DungeonRunPhase;
  floorIndex: number;
  roomIndex: number | null;
  randomState: number;
  fighters: DuelFighterSetup[];
  healingItems: ItemStack[];
  usedItems: ItemStack[];
  loot: ItemStack[];
  defeatedEnemyIds: string[];
  duel: DuelState | null;
  result: 'cleared' | 'left' | 'defeated' | null;
};

export type DungeonCommand =
  | { kind: 'enter-room'; roomIndex: number }
  | { kind: 'duel'; command: DuelCommand }
  | { kind: 'go-deeper' }
  | { kind: 'leave' };

export type DungeonEvent =
  | { kind: 'room-entered'; floorIndex: number; roomIndex: number }
  | { kind: 'duel-started'; fighters: { fighterId: string; name: string; side: DuelSide }[] }
  | { kind: 'duel'; event: DuelEvent }
  | { kind: 'loot-found'; items: ItemStack[] }
  | { kind: 'party-rested'; healShare: number }
  | { kind: 'floor-cleared'; floorIndex: number }
  | { kind: 'run-finished'; result: 'cleared' | 'left' | 'defeated' };

export type DungeonStep = { state: DungeonRunState; events: DungeonEvent[] };

