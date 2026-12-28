import type { AbilityScores, GameContent } from './content.ts';

export type BattleSide = 'attacker' | 'defender';

export type BattlePosition = {
  row: 'front' | 'back';
  column: number;
};

export type BattleUnitSetup = {
  unitId: string;
  characterId: string;
  name: string;
  troopTypeId: string;
  abilities: AbilityScores;
  troops: number;
  damageReduction?: number;
  position: BattlePosition;
};

export type BattleSetup = {
  seed: number;
  attacker: BattleUnitSetup[];
  defender: BattleUnitSetup[];
};

export type BattleUnit = BattleUnitSetup & {
  side: BattleSide;
  startingTroops: number;
  nextActionAt: number;
  actionsLeft: number;
  cooldownLeft: number;
  guardedByUnitId: string | null;
  isShielded: boolean;
};

export type BattleOutcome = {
  winner: BattleSide;
  reason: 'all-routed' | 'remaining-troops' | 'retreat';
};

export type BattleState = {
  units: BattleUnit[];
  activeUnitId: string | null;
  randomState: number;
  outcome: BattleOutcome | null;
};

export type BattleCommand =
  | { kind: 'attack'; targetUnitId: string }
  | { kind: 'trait'; targetUnitId: string }
  | { kind: 'wait' }
  | { kind: 'retreat' };

export type BattleEvent =
  | {
      kind: 'damage';
      sourceUnitId: string;
      targetUnitId: string;
      amount: number;
      isCounter: boolean;
      isTrait: boolean;
      hasAdvantage: boolean;
      isCritical: boolean;
    }
  | {
      kind: 'missed';
      sourceUnitId: string;
      targetUnitId: string;
      isCounter: boolean;
      isTrait: boolean;
    }
  | { kind: 'guard-prepared'; sourceUnitId: string; targetUnitId: string }
  | { kind: 'guard-triggered'; sourceUnitId: string; targetUnitId: string }
  | { kind: 'shield-prepared'; sourceUnitId: string; targetUnitId: string }
  | { kind: 'shield-triggered'; targetUnitId: string }
  | { kind: 'waited'; sourceUnitId: string }
  | { kind: 'routed'; targetUnitId: string }
  | { kind: 'battle-ended'; outcome: BattleOutcome };

export type BattleStep = {
  state: BattleState;
  events: BattleEvent[];
};

export type DamageEstimate = {
  minimum: number;
  maximum: number;
  hasAdvantage: boolean;
};

export type BattleEngine = {
  createBattle(setup: BattleSetup, content: GameContent): BattleState;
  listCommands(state: BattleState, content: GameContent): BattleCommand[];
  applyCommand(state: BattleState, command: BattleCommand, content: GameContent): BattleStep;
  chooseCommand(state: BattleState, content: GameContent): BattleCommand;
  previewTurnOrder(state: BattleState, content: GameContent, count: number): string[];
  estimateDamage(
    state: BattleState,
    command: BattleCommand,
    content: GameContent,
  ): DamageEstimate | null;
};
