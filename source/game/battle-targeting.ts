import type {
  BattleCommand,
  BattleEngine,
  BattleState,
  DamageEstimate,
} from '../contracts/battle.ts';
import type { GameContent } from '../contracts/content.ts';
import { calculateAdvantagePercentage, formatInteger } from './battle-formatters.ts';

export type TargetCommandKind = 'attack' | 'trait';

export type AvailableCommandsSummary = {
  canAttack: boolean;
  canTrait: boolean;
  canWait: boolean;
  canRetreat: boolean;
  traitLabel: string;
  traitDescription: string;
  traitStatusText: string;
};

export type TargetOption = {
  targetUnitId: string;
  command: BattleCommand;
  damageEstimate: DamageEstimate | null;
  damageText: string | null;
  advantageText: string | null;
  actionText: string;
};

export function summarizeAvailableCommands(
  state: BattleState,
  commands: BattleCommand[],
  content: GameContent,
): AvailableCommandsSummary {
  const activeUnit = state.units.find((unit) => unit.unitId === state.activeUnitId);
  const troopType =
    activeUnit === undefined
      ? undefined
      : content.troopTypes.find((entry) => entry.id === activeUnit.troopTypeId);
  const traitName = troopType?.trait.name ?? '特性';
  const traitDescription = troopType?.trait.description ?? '';

  const canAttack = commands.some((command) => command.kind === 'attack');
  const hasTraitCommand = commands.some((command) => command.kind === 'trait');
  const canWait = commands.some((command) => command.kind === 'wait');
  const canRetreat = commands.some((command) => command.kind === 'retreat');

  const cooldownLeft = activeUnit?.cooldownLeft ?? 0;
  let traitStatusText = '可使用';
  if (cooldownLeft > 0) {
    traitStatusText = `冷卻中，還需 ${cooldownLeft} 次行動`;
  } else if (!hasTraitCommand) {
    traitStatusText = '目前無可選目標';
  }

  return {
    canAttack,
    canTrait: cooldownLeft === 0 && hasTraitCommand,
    canWait,
    canRetreat,
    traitLabel: `特性：${traitName}`,
    traitDescription,
    traitStatusText,
  };
}

export function buildTargetOptions(
  state: BattleState,
  commands: BattleCommand[],
  commandKind: TargetCommandKind,
  content: GameContent,
  battleEngine: BattleEngine,
): Map<string, TargetOption> {
  const options = new Map<string, TargetOption>();
  const activeUnit = state.units.find((unit) => unit.unitId === state.activeUnitId);
  const troopType =
    activeUnit === undefined
      ? undefined
      : content.troopTypes.find((entry) => entry.id === activeUnit.troopTypeId);
  const traitName = troopType?.trait.name ?? '特性';
  const advantagePercent = calculateAdvantagePercentage(content.battleSettings);

  for (const command of commands) {
    if (command.kind !== commandKind) continue;
    const estimate = battleEngine.estimateDamage(state, command, content);
    const damageText =
      estimate === null
        ? null
        : `預估傷害 ${formatInteger(estimate.minimum)}～${formatInteger(estimate.maximum)}`;
    const advantageText =
      estimate !== null && estimate.hasAdvantage ? `相剋 +${advantagePercent}%` : null;
    const actionText =
      commandKind === 'attack'
        ? '普通攻擊'
        : estimate === null
          ? `施放「${traitName}」`
          : `發動「${traitName}」`;

    options.set(command.targetUnitId, {
      targetUnitId: command.targetUnitId,
      command,
      damageEstimate: estimate,
      damageText,
      advantageText,
      actionText,
    });
  }
  return options;
}
