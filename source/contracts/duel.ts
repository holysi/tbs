import type { ItemStack, PersonalSkill } from './adventure.ts';
import type { GameContent } from './content.ts';
import type { DungeonCommand, DungeonRunSetup, DungeonRunState, DungeonStep } from './adventure.ts';

export type DuelSide = 'player' | 'enemy';

export type SkillCooldown = { skillId: string; turnsLeft: number };

export type DuelFighterSetup = {
  fighterId: string;
  name: string;
  portrait: string;
  maximumHealth: number;
  health: number;
  attack: number;
  defense: number;
  wait: number;
  skills: PersonalSkill[];
};

export type DuelFighter = DuelFighterSetup & {
  side: DuelSide;
  nextActionAt: number;
  cooldowns: SkillCooldown[];
  isDefending: boolean;
  isProtected: boolean;
};

export type DuelSetup = {
  seed: number;
  players: DuelFighterSetup[];
  enemies: DuelFighterSetup[];
  healingItems: ItemStack[];
};

export type DuelState = {
  fighters: DuelFighter[];
  activeFighterId: string | null;
  randomState: number;
  healingItems: ItemStack[];
  usedItems: ItemStack[];
  outcome: 'victory' | 'defeat' | null;
};

export type DuelCommand =
  | { kind: 'attack'; targetId: string }
  | { kind: 'skill'; skillId: string; targetId: string | null }
  | { kind: 'defend' }
  | { kind: 'use-item'; itemId: string; targetId: string };

export type DuelEvent =
  | {
      kind: 'damage';
      sourceId: string;
      targetId: string;
      amount: number;
      skillName: string | null;
      isCritical: boolean;
      isReduced: boolean;
    }
  | { kind: 'missed'; sourceId: string; targetId: string; skillName: string | null }
  | { kind: 'healed'; sourceId: string; targetId: string; amount: number; sourceName: string }
  | { kind: 'defending'; fighterId: string }
  | { kind: 'party-protected'; sourceId: string; skillName: string }
  | { kind: 'fell'; fighterId: string }
  | { kind: 'duel-ended'; outcome: 'victory' | 'defeat' };

export type DuelStep = { state: DuelState; events: DuelEvent[] };

export type DuelEstimate = { minimum: number; maximum: number };

export type DuelEngine = {
  createDuel(setup: DuelSetup, content: GameContent): DuelState;
  listCommands(state: DuelState, content: GameContent): DuelCommand[];
  applyCommand(state: DuelState, command: DuelCommand, content: GameContent): DuelStep;
  chooseCommand(state: DuelState, content: GameContent): DuelCommand;
  previewTurnOrder(state: DuelState, count: number): string[];
  estimateDamage(state: DuelState, command: DuelCommand, content: GameContent): DuelEstimate | null;
};

export type DungeonEngine = {
  startRun(setup: DungeonRunSetup, content: GameContent): DungeonRunState;
  listCommands(state: DungeonRunState, content: GameContent): DungeonCommand[];
  applyCommand(state: DungeonRunState, command: DungeonCommand, content: GameContent): DungeonStep;
  runAutomatically(state: DungeonRunState, content: GameContent): DungeonStep;
};
