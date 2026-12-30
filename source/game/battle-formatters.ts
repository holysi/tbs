import type {
  BattleEvent,
  BattleOutcome,
  BattleSide,
  BattleState,
  BattleUnit,
} from '../contracts/battle.ts';
import type {
  BattleSettings,
  Character,
  Faction,
  GameContent,
  TroopType,
} from '../contracts/content.ts';
import { formatWording } from '../content/wording.ts';

const integerFormatter = new Intl.NumberFormat('en-US');

export type UnitDisplay = {
  unitId: string;
  characterId: string;
  side: BattleSide;
  isPlayer: boolean;
  sideLabel: string;
  name: string;
  surnameInitial: string;
  portraitAddress: string | null;
  troopTypeName: string;
  factionName: string;
  factionColor: string;
  troops: number;
  startingTroops: number;
  troopsText: string;
  troopPercentage: number;
  actionsLeft: number;
  actionsText: string;
  cooldownLeft: number;
  cooldownText: string;
  traitName: string;
  traitDescription: string;
  guardText: string | null;
  shieldText: string | null;
  isActive: boolean;
  isRouted: boolean;
};

export type TurnOrderItem = {
  unitId: string;
  side: BattleSide;
  isPlayer: boolean;
  sideLabel: string;
  name: string;
  troopTypeName: string;
  isCurrent: boolean;
};

export type BattleSummaryUnit = {
  unitId: string;
  name: string;
  troopTypeName: string;
  troops: number;
  startingTroops: number;
  troopsText: string;
  isRouted: boolean;
};

export type BattleSummary = {
  winner: BattleSide;
  playerSide: BattleSide;
  isPlayerVictory: boolean;
  headlineText: string;
  winnerText: string;
  reason: BattleOutcome['reason'];
  reasonText: string;
  playerTotalTroops: number;
  playerStartingTroops: number;
  playerPercentage: number;
  enemyTotalTroops: number;
  enemyStartingTroops: number;
  enemyPercentage: number;
  playerUnits: BattleSummaryUnit[];
  enemyUnits: BattleSummaryUnit[];
  attackerTotalTroops: number;
  attackerStartingTroops: number;
  attackerPercentage: number;
  defenderTotalTroops: number;
  defenderStartingTroops: number;
  defenderPercentage: number;
  attackerUnits: BattleSummaryUnit[];
  defenderUnits: BattleSummaryUnit[];
};

export function formatInteger(value: number): string {
  return integerFormatter.format(Math.max(0, Math.round(value)));
}

export function calculateAdvantagePercentage(battleSettings: BattleSettings): number {
  return Math.round((battleSettings.advantageMultiplier - 1) * 100);
}

export function getSurnameInitial(
  name: string,
  content: Pick<GameContent, 'wording'>,
): string {
  const trimmed = name.trim();
  const characters = Array.from(trimmed);
  return characters[0] ?? formatWording(content, 'portrait-fallback', {});
}

export function resolveGuardTraitName(
  content: GameContent,
  units: BattleUnit[],
  unitId: string,
): string {
  const unit = findUnit(units, unitId);
  if (unit !== undefined) {
    const troopType = findTroopType(content, unit.troopTypeId);
    if (troopType !== undefined) return troopType.trait.name;
  }
  const guardTraits = content.troopTypes.filter((entry) => entry.trait.kind === 'guard-ally');
  if (guardTraits.length === 1) return guardTraits[0]!.trait.name;
  return formatWording(content, 'battle-guard-feedback', {});
}

export function resolvePortraitAddress(
  contentAddress: string,
  portraitPath: string,
): string | null {
  const cleanPortrait = portraitPath.trim().replace(/^\/+/, '');
  if (cleanPortrait === '') return null;
  const cleanBase = contentAddress.trim().replace(/\/+$/, '');
  if (cleanBase === '') return `/${cleanPortrait}`;
  return `${cleanBase}/${cleanPortrait}`;
}

export function formatSideLabel(
  side: BattleSide,
  playerSide: BattleSide = 'attacker',
): string {
  return side === playerSide ? '我方' : '敵方';
}

function findUnit(units: BattleUnit[], unitId: string): BattleUnit | undefined {
  return units.find((unit) => unit.unitId === unitId);
}

function findUnitName(units: BattleUnit[], unitId: string): string {
  return findUnit(units, unitId)?.name ?? unitId;
}

function findTroopType(content: GameContent, troopTypeId: string): TroopType | undefined {
  return content.troopTypes.find((entry) => entry.id === troopTypeId);
}

function findCharacter(content: GameContent, characterId: string): Character | undefined {
  return content.characters.find((entry) => entry.id === characterId);
}

function findFaction(content: GameContent, factionId: string): Faction | undefined {
  return content.factions.find((entry) => entry.id === factionId);
}

function findFactionForUnit(content: GameContent, characterId: string): Faction | undefined {
  const character = findCharacter(content, characterId);
  if (character !== undefined) {
    return findFaction(content, character.factionId);
  }
  const anonymous = content.campaign?.scenario.anonymousOfficers.find(
    (entry) => entry.id === characterId,
  );
  if (anonymous !== undefined) {
    return findFaction(content, anonymous.factionId);
  }
  return undefined;
}

export function formatStrikeChances(settings: BattleSettings): string {
  const missPercentage = Math.round(settings.missChance * 100);
  const criticalPercentage = Math.round(settings.criticalChance * 100);
  return `每次攻擊和反擊有 ${missPercentage}% 機率落空，${criticalPercentage}% 機率爆擊（傷害 ×${settings.criticalMultiplier}）。`;
}

export function formatOutcomeReason(
  outcome: BattleOutcome,
  playerSide: BattleSide = 'attacker',
): string {
  if (outcome.reason === 'retreat') {
    return playerSide === 'attacker' ? '我方主動撤退，保留剩餘兵力' : '敵方主動撤退';
  }
  if (outcome.reason === 'all-routed') {
    return outcome.winner === playerSide ? '敵方部隊全滅' : '我方部隊全滅';
  }
  return '雙方行動次數用盡，依剩餘兵力比例決勝';
}

export function formatOutcomeHeadline(
  winner: BattleSide,
  playerSide: BattleSide = 'attacker',
): string {
  return winner === playerSide ? '勝利' : '敗北';
}

export function formatOutcomeWinner(
  winner: BattleSide,
  playerSide: BattleSide = 'attacker',
): string {
  const roleLabel = winner === 'attacker' ? '進攻方' : '防守方';
  const sideLabel = formatSideLabel(winner, playerSide);
  return `${sideLabel}（${roleLabel}）獲勝`;
}

export function formatEnemySpeedButtonText(isFast: boolean): string {
  return isFast ? '敵方速度：快速' : '敵方速度：標準';
}

export function formatBattleEvent(
  event: BattleEvent,
  units: BattleUnit[],
  content: GameContent,
  playerSide: BattleSide = 'attacker',
): string {
  const advantagePercent = calculateAdvantagePercentage(content.battleSettings);
  switch (event.kind) {
    case 'damage': {
      const sourceUnit = findUnit(units, event.sourceUnitId);
      const sourceName = sourceUnit?.name ?? event.sourceUnitId;
      const targetName = findUnitName(units, event.targetUnitId);
      const amountText = formatInteger(event.amount);
      const notes = [
        ...(event.isCritical ? ['爆擊'] : []),
        ...(event.hasAdvantage ? [`相剋 +${advantagePercent}%`] : []),
      ];
      const noteSuffix = notes.length > 0 ? `（${notes.join('，')}）` : '';
      if (event.isCounter) {
        return `${sourceName} 反擊 ${targetName}，造成 ${amountText} 點傷害${noteSuffix}。`;
      }
      if (event.isTrait) {
        const traitName =
          sourceUnit === undefined
            ? '特性'
            : (findTroopType(content, sourceUnit.troopTypeId)?.trait.name ?? '特性');
        return `${sourceName} 發動「${traitName}」攻擊 ${targetName}，造成 ${amountText} 點傷害${noteSuffix}。`;
      }
      return `${sourceName} 攻擊 ${targetName}，造成 ${amountText} 點傷害${noteSuffix}。`;
    }
    case 'missed': {
      const sourceName = findUnitName(units, event.sourceUnitId);
      const targetName = findUnitName(units, event.targetUnitId);
      return `${sourceName} ${event.isCounter ? '反擊' : '攻擊'} ${targetName}，但是落空了。`;
    }
    case 'guard-prepared': {
      const sourceName = findUnitName(units, event.sourceUnitId);
      const targetName = findUnitName(units, event.targetUnitId);
      const traitName = resolveGuardTraitName(content, units, event.sourceUnitId);
      return formatWording(content, 'battle-guard-prepared', {
        source: sourceName,
        trait: traitName,
        target: targetName,
      });
    }
    case 'guard-triggered': {
      const sourceName = findUnitName(units, event.sourceUnitId);
      const targetName = findUnitName(units, event.targetUnitId);
      return `${sourceName} 挺身替 ${targetName} 承受這次攻擊。`;
    }
    case 'shield-prepared': {
      const sourceName = findUnitName(units, event.sourceUnitId);
      const targetName = findUnitName(units, event.targetUnitId);
      return formatWording(content, 'battle-shield-prepared', { source: sourceName, target: targetName });
    }
    case 'shield-triggered': {
      const targetName = findUnitName(units, event.targetUnitId);
      return formatWording(content, 'battle-shield-triggered', { target: targetName });
    }
    case 'waited': {
      const sourceName = findUnitName(units, event.sourceUnitId);
      return formatWording(content, 'battle-waited', { source: sourceName });
    }
    case 'routed': {
      const targetName = findUnitName(units, event.targetUnitId);
      return `${targetName} 兵力歸零，遭到擊潰。`;
    }
    case 'battle-ended': {
      const winnerText = formatOutcomeWinner(event.outcome.winner, playerSide);
      const reasonText = formatOutcomeReason(event.outcome, playerSide);
      return formatWording(content, 'battle-ended', { result: winnerText, reason: reasonText });
    }
  }
}

export function buildUnitDisplay(
  unit: BattleUnit,
  units: BattleUnit[],
  activeUnitId: string | null,
  content: GameContent,
  contentAddress: string,
  playerSide: BattleSide = 'attacker',
): UnitDisplay {
  const troopType = findTroopType(content, unit.troopTypeId);
  const character = findCharacter(content, unit.characterId);
  const faction = findFactionForUnit(content, unit.characterId);
  const traitName = troopType?.trait.name ?? '特性';
  const traitDescription = troopType?.trait.description ?? '';
  const troopPercentage =
    unit.startingTroops > 0
      ? Math.max(0, Math.min(100, Math.round((unit.troops / unit.startingTroops) * 100)))
      : 0;
  const guardianName =
    unit.guardedByUnitId === null ? null : findUnitName(units, unit.guardedByUnitId);
  const cooldownText =
    unit.cooldownLeft > 0
      ? `${traitName}：冷卻 ${unit.cooldownLeft} 次`
      : `${traitName}：可使用`;

  return {
    unitId: unit.unitId,
    characterId: unit.characterId,
    side: unit.side,
    isPlayer: unit.side === playerSide,
    sideLabel: formatSideLabel(unit.side, playerSide),
    name: unit.name,
    surnameInitial: getSurnameInitial(unit.name, content),
    portraitAddress:
      character === undefined ? null : resolvePortraitAddress(contentAddress, character.portrait),
    troopTypeName: troopType?.name ?? unit.troopTypeId,
    factionName: faction?.name ?? '',
    factionColor: faction?.color ?? '#6b6b6b',
    troops: unit.troops,
    startingTroops: unit.startingTroops,
    troopsText: `${formatInteger(unit.troops)} / 開戰 ${formatInteger(unit.startingTroops)}`,
    troopPercentage,
    actionsLeft: unit.actionsLeft,
    actionsText: `剩餘行動 ${unit.actionsLeft}`,
    cooldownLeft: unit.cooldownLeft,
    cooldownText,
    traitName,
    traitDescription,
    guardText:
      guardianName === null
        ? null
        : formatWording(content, 'battle-guard-status', {
            trait: resolveGuardTraitName(content, units, unit.guardedByUnitId!),
            guardian: guardianName,
          }),
    shieldText: unit.isShielded ? formatWording(content, 'battle-shield-status', {}) : null,
    isActive: unit.unitId === activeUnitId && unit.troops > 0,
    isRouted: unit.troops <= 0,
  };
}

export function buildTurnOrderDisplay(
  unitIds: string[],
  units: BattleUnit[],
  activeUnitId: string | null,
  content: GameContent,
  playerSide: BattleSide = 'attacker',
): TurnOrderItem[] {
  const items: TurnOrderItem[] = [];
  for (let index = 0; index < unitIds.length; index += 1) {
    const unitId = unitIds[index];
    if (unitId === undefined) continue;
    const unit = findUnit(units, unitId);
    if (unit === undefined) continue;
    const troopType = findTroopType(content, unit.troopTypeId);
    items.push({
      unitId: unit.unitId,
      side: unit.side,
      isPlayer: unit.side === playerSide,
      sideLabel: formatSideLabel(unit.side, playerSide),
      name: unit.name,
      troopTypeName: troopType?.name ?? unit.troopTypeId,
      isCurrent: index === 0 && unit.unitId === activeUnitId,
    });
  }
  return items;
}

function summarizeSideUnits(units: BattleUnit[], content: GameContent): BattleSummaryUnit[] {
  return units.map((unit) => {
    const troopType = findTroopType(content, unit.troopTypeId);
    return {
      unitId: unit.unitId,
      name: unit.name,
      troopTypeName: troopType?.name ?? unit.troopTypeId,
      troops: unit.troops,
      startingTroops: unit.startingTroops,
      troopsText:
        unit.troops > 0
          ? `${formatInteger(unit.troops)} / 開戰 ${formatInteger(unit.startingTroops)}`
          : `已擊潰（0 / 開戰 ${formatInteger(unit.startingTroops)}）`,
      isRouted: unit.troops <= 0,
    };
  });
}

export function buildBattleSummary(
  state: BattleState,
  content: GameContent,
  playerSide: BattleSide = 'attacker',
): BattleSummary | null {
  if (state.outcome === null) return null;
  const attackerList = state.units.filter((unit) => unit.side === 'attacker');
  const defenderList = state.units.filter((unit) => unit.side === 'defender');
  const attackerTotalTroops = attackerList.reduce((sum, unit) => sum + unit.troops, 0);
  const attackerStartingTroops = attackerList.reduce((sum, unit) => sum + unit.startingTroops, 0);
  const defenderTotalTroops = defenderList.reduce((sum, unit) => sum + unit.troops, 0);
  const defenderStartingTroops = defenderList.reduce((sum, unit) => sum + unit.startingTroops, 0);
  const attackerPercentage =
    attackerStartingTroops > 0
      ? Math.round((attackerTotalTroops / attackerStartingTroops) * 100)
      : 0;
  const defenderPercentage =
    defenderStartingTroops > 0
      ? Math.round((defenderTotalTroops / defenderStartingTroops) * 100)
      : 0;

  const attackerUnits = summarizeSideUnits(attackerList, content);
  const defenderUnits = summarizeSideUnits(defenderList, content);
  const playerIsAttacker = playerSide === 'attacker';

  return {
    winner: state.outcome.winner,
    playerSide,
    isPlayerVictory: state.outcome.winner === playerSide,
    headlineText: formatOutcomeHeadline(state.outcome.winner, playerSide),
    winnerText: formatOutcomeWinner(state.outcome.winner, playerSide),
    reason: state.outcome.reason,
    reasonText: formatOutcomeReason(state.outcome, playerSide),
    playerTotalTroops: playerIsAttacker ? attackerTotalTroops : defenderTotalTroops,
    playerStartingTroops: playerIsAttacker ? attackerStartingTroops : defenderStartingTroops,
    playerPercentage: playerIsAttacker ? attackerPercentage : defenderPercentage,
    enemyTotalTroops: playerIsAttacker ? defenderTotalTroops : attackerTotalTroops,
    enemyStartingTroops: playerIsAttacker ? defenderStartingTroops : attackerStartingTroops,
    enemyPercentage: playerIsAttacker ? defenderPercentage : attackerPercentage,
    playerUnits: playerIsAttacker ? attackerUnits : defenderUnits,
    enemyUnits: playerIsAttacker ? defenderUnits : attackerUnits,
    attackerTotalTroops,
    attackerStartingTroops,
    attackerPercentage,
    defenderTotalTroops,
    defenderStartingTroops,
    defenderPercentage,
    attackerUnits,
    defenderUnits,
  };
}
