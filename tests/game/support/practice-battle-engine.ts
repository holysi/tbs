import type {
  BattleCommand,
  BattleEngine,
  BattleEvent,
  BattleOutcome,
  BattleSetup,
  BattleSide,
  BattleState,
  BattleStep,
  BattleUnit,
  BattleUnitSetup,
  DamageEstimate,
} from '../../../source/contracts/battle.ts';
import type { GameContent, TroopType } from '../../../source/contracts/content.ts';

function findTroopType(troopTypeId: string, content: GameContent): TroopType {
  const troopType = content.troopTypes.find((entry) => entry.id === troopTypeId);
  if (troopType === undefined) {
    throw new Error(`找不到兵種：${troopTypeId}`);
  }
  return troopType;
}

function calculateWait(unit: BattleUnitSetup, content: GameContent): number {
  const troopType = findTroopType(unit.troopTypeId, content);
  return Math.max(
    1,
    troopType.baseWait - unit.abilities.speed * content.battleSettings.waitReductionPerSpeed,
  );
}

function createUnitsForSide(
  entries: BattleUnitSetup[],
  side: BattleSide,
  content: GameContent,
): BattleUnit[] {
  return entries.map((entry) => {
    const wait = calculateWait(entry, content);
    return {
      ...entry,
      abilities: { ...entry.abilities },
      position: { ...entry.position },
      side,
      startingTroops: entry.troops,
      nextActionAt: wait,
      actionsLeft: content.battleSettings.actionsPerUnit,
      cooldownLeft: 0,
      guardedByUnitId: null,
      isShielded: false,
    };
  });
}

function cloneUnits(units: BattleUnit[]): BattleUnit[] {
  return units.map((unit) => ({
    ...unit,
    abilities: { ...unit.abilities },
    position: { ...unit.position },
  }));
}

function findNextActiveUnitId(units: BattleUnit[]): string | null {
  let chosen: BattleUnit | null = null;
  for (const unit of units) {
    if (unit.troops <= 0 || unit.actionsLeft <= 0) continue;
    if (chosen === null) {
      chosen = unit;
      continue;
    }
    if (unit.nextActionAt < chosen.nextActionAt) {
      chosen = unit;
      continue;
    }
    if (
      unit.nextActionAt === chosen.nextActionAt &&
      unit.side === 'defender' &&
      chosen.side === 'attacker'
    ) {
      chosen = unit;
    }
  }
  return chosen === null ? null : chosen.unitId;
}

function calculateBaseDamage(
  attacker: BattleUnit,
  defender: BattleUnit,
  multiplier: number,
  content: GameContent,
): { minimum: number; maximum: number; hasAdvantage: boolean } {
  const attackerTroop = findTroopType(attacker.troopTypeId, content);
  const defenderTroop = findTroopType(defender.troopTypeId, content);
  const settings = content.battleSettings;
  const attackAbility =
    attackerTroop.attackAbility === 'intellect'
      ? attacker.abilities.intellect
      : attacker.abilities.attack;
  const effectiveAttack = attackerTroop.attack * (1 + attackAbility * settings.abilityBonusPerPoint);
  const effectiveDefense =
    defenderTroop.defense * (1 + defender.abilities.defense * settings.abilityBonusPerPoint);
  const adjustedDefense = effectiveDefense * (1 - attackerTroop.ignoredDefenseShare);
  const hasAdvantage = attackerTroop.strongAgainst === defenderTroop.id;
  const advantageFactor = hasAdvantage ? settings.advantageMultiplier : 1;
  const rawDamage =
    attacker.troops *
    (effectiveAttack / 100) *
    settings.damageScale *
    (100 / (100 + settings.defenseWeight * adjustedDefense)) *
    multiplier *
    advantageFactor;
  const minimum = Math.min(defender.troops, Math.max(1, Math.round(rawDamage * settings.randomMinimum)));
  const maximum = Math.min(defender.troops, Math.max(1, Math.round(rawDamage * settings.randomMaximum)));
  return { minimum, maximum, hasAdvantage };
}

function listAttackableEnemies(
  activeUnit: BattleUnit,
  units: BattleUnit[],
  reach: 'front' | 'all',
): BattleUnit[] {
  const livingEnemies = units.filter((unit) => unit.side !== activeUnit.side && unit.troops > 0);
  if (reach === 'all') return livingEnemies;
  const frontColumns = livingEnemies
    .filter((unit) => unit.position.row === 'front')
    .map((unit) => unit.position.column);
  return livingEnemies.filter(
    (unit) => unit.position.row === 'front' || !frontColumns.includes(unit.position.column),
  );
}

function computeOutcome(units: BattleUnit[]): BattleOutcome | null {
  const attackersAlive = units.some((unit) => unit.side === 'attacker' && unit.troops > 0);
  const defendersAlive = units.some((unit) => unit.side === 'defender' && unit.troops > 0);
  if (!attackersAlive) return { winner: 'defender', reason: 'all-routed' };
  if (!defendersAlive) return { winner: 'attacker', reason: 'all-routed' };
  if (findNextActiveUnitId(units) !== null) return null;

  const attackerRemaining = units
    .filter((unit) => unit.side === 'attacker')
    .reduce((sum, unit) => sum + unit.troops, 0);
  const attackerStarting = units
    .filter((unit) => unit.side === 'attacker')
    .reduce((sum, unit) => sum + unit.startingTroops, 0);
  const defenderRemaining = units
    .filter((unit) => unit.side === 'defender')
    .reduce((sum, unit) => sum + unit.troops, 0);
  const defenderStarting = units
    .filter((unit) => unit.side === 'defender')
    .reduce((sum, unit) => sum + unit.startingTroops, 0);

  const attackerRatio = attackerStarting > 0 ? attackerRemaining / attackerStarting : 0;
  const defenderRatio = defenderStarting > 0 ? defenderRemaining / defenderStarting : 0;
  return {
    winner: attackerRatio > defenderRatio ? 'attacker' : 'defender',
    reason: 'remaining-troops',
  };
}

function commandsEqual(left: BattleCommand, right: BattleCommand): boolean {
  if (left.kind !== right.kind) return false;
  if (left.kind === 'attack' && right.kind === 'attack') return left.targetUnitId === right.targetUnitId;
  if (left.kind === 'trait' && right.kind === 'trait') return left.targetUnitId === right.targetUnitId;
  return true;
}

export function createPracticeBattleEngine(): BattleEngine {
  const engine: BattleEngine = {
    createBattle(setup: BattleSetup, content: GameContent): BattleState {
      if (setup.attacker.length === 0 || setup.defender.length === 0) {
        throw new Error('雙方都必須至少配置一支部隊');
      }
      const units = [
        ...createUnitsForSide(setup.attacker, 'attacker', content),
        ...createUnitsForSide(setup.defender, 'defender', content),
      ];
      return {
        units,
        activeUnitId: findNextActiveUnitId(units),
        randomState: setup.seed,
        outcome: null,
      };
    },

    listCommands(state: BattleState, content: GameContent): BattleCommand[] {
      if (state.outcome !== null || state.activeUnitId === null) return [];
      const activeUnit = state.units.find((unit) => unit.unitId === state.activeUnitId);
      if (activeUnit === undefined || activeUnit.troops <= 0 || activeUnit.actionsLeft <= 0) {
        return [];
      }
      const troopType = findTroopType(activeUnit.troopTypeId, content);
      const commands: BattleCommand[] = [];
      for (const enemy of listAttackableEnemies(activeUnit, state.units, troopType.attackReach)) {
        commands.push({ kind: 'attack', targetUnitId: enemy.unitId });
      }
      if (activeUnit.cooldownLeft === 0) {
        if (troopType.trait.kind === 'charge' || troopType.trait.kind === 'volley') {
          for (const enemy of listAttackableEnemies(activeUnit, state.units, 'all')) {
            commands.push({ kind: 'trait', targetUnitId: enemy.unitId });
          }
        } else if (troopType.trait.kind === 'guard-ally') {
          for (const ally of state.units) {
            if (
              ally.side === activeUnit.side &&
              ally.unitId !== activeUnit.unitId &&
              ally.troops > 0 &&
              ally.guardedByUnitId === null
            ) {
              commands.push({ kind: 'trait', targetUnitId: ally.unitId });
            }
          }
        } else if (troopType.trait.kind === 'shield-ally') {
          for (const ally of state.units) {
            if (
              ally.side === activeUnit.side &&
              ally.unitId !== activeUnit.unitId &&
              ally.troops > 0 &&
              !ally.isShielded
            ) {
              commands.push({ kind: 'trait', targetUnitId: ally.unitId });
            }
          }
        }
      }
      commands.push({ kind: 'wait' });
      if (activeUnit.side === 'attacker') {
        commands.push({ kind: 'retreat' });
      }
      return commands;
    },

    applyCommand(state: BattleState, command: BattleCommand, content: GameContent): BattleStep {
      if (state.outcome !== null) {
        throw new Error('合戰已經結束');
      }
      const legalCommands = engine.listCommands(state, content);
      if (!legalCommands.some((legal) => commandsEqual(legal, command))) {
        throw new Error('目前無法執行此指令');
      }
      const units = cloneUnits(state.units);
      const activeUnit = units.find((unit) => unit.unitId === state.activeUnitId);
      if (activeUnit === undefined) {
        throw new Error('找不到目前行動部隊');
      }
      const events: BattleEvent[] = [];
      if (command.kind === 'retreat') {
        const outcome: BattleOutcome = { winner: 'defender', reason: 'retreat' };
        events.push({ kind: 'battle-ended', outcome });
        return {
          state: {
            units,
            activeUnitId: null,
            randomState: state.randomState,
            outcome,
          },
          events,
        };
      }

      const activeTroop = findTroopType(activeUnit.troopTypeId, content);
      const usedTrait = command.kind === 'trait';

      if (command.kind === 'wait') {
        events.push({ kind: 'waited', sourceUnitId: activeUnit.unitId });
      } else if (command.kind === 'trait' && activeTroop.trait.kind === 'guard-ally') {
        const ally = units.find((unit) => unit.unitId === command.targetUnitId);
        if (ally !== undefined) {
          ally.guardedByUnitId = activeUnit.unitId;
          events.push({
            kind: 'guard-prepared',
            sourceUnitId: activeUnit.unitId,
            targetUnitId: ally.unitId,
          });
        }
      } else if (command.kind === 'trait' && activeTroop.trait.kind === 'shield-ally') {
        const ally = units.find((unit) => unit.unitId === command.targetUnitId);
        if (ally !== undefined) {
          ally.isShielded = true;
          events.push({
            kind: 'shield-prepared',
            sourceUnitId: activeUnit.unitId,
            targetUnitId: ally.unitId,
          });
        }
      } else {
        const originalTarget = units.find((unit) => unit.unitId === command.targetUnitId);
        if (originalTarget === undefined) {
          throw new Error('找不到目標部隊');
        }
        let receiver = originalTarget;
        if (originalTarget.guardedByUnitId !== null) {
          const guardian = units.find(
            (unit) => unit.unitId === originalTarget.guardedByUnitId && unit.troops > 0,
          );
          originalTarget.guardedByUnitId = null;
          if (guardian !== undefined) {
            receiver = guardian;
            events.push({
              kind: 'guard-triggered',
              sourceUnitId: guardian.unitId,
              targetUnitId: originalTarget.unitId,
            });
          }
        }
        if (receiver.isShielded) {
          receiver.isShielded = false;
          events.push({ kind: 'shield-triggered', targetUnitId: receiver.unitId });
        } else {
          const multiplier = usedTrait ? activeTroop.trait.damageMultiplier : 1;
          const damageInfo = calculateBaseDamage(activeUnit, receiver, multiplier, content);
          const damageAmount = Math.round((damageInfo.minimum + damageInfo.maximum) / 2);
          receiver.troops = Math.max(0, receiver.troops - damageAmount);
          events.push({
            kind: 'damage',
            sourceUnitId: activeUnit.unitId,
            targetUnitId: receiver.unitId,
            amount: damageAmount,
            isCounter: false,
            isTrait: usedTrait,
            hasAdvantage: damageInfo.hasAdvantage,
            isCritical: false,
          });
          if (receiver.troops === 0) {
            events.push({ kind: 'routed', targetUnitId: receiver.unitId });
            for (const other of units) {
              if (other.guardedByUnitId === receiver.unitId) {
                other.guardedByUnitId = null;
              }
            }
          } else {
            const receiverTroop = findTroopType(receiver.troopTypeId, content);
            if (activeTroop.provokesCounter && receiverTroop.canCounter) {
              const counterInfo = calculateBaseDamage(
                receiver,
                activeUnit,
                content.battleSettings.counterMultiplier,
                content,
              );
              const counterAmount = Math.round((counterInfo.minimum + counterInfo.maximum) / 2);
              activeUnit.troops = Math.max(0, activeUnit.troops - counterAmount);
              events.push({
                kind: 'damage',
                sourceUnitId: receiver.unitId,
                targetUnitId: activeUnit.unitId,
                amount: counterAmount,
                isCounter: true,
                isTrait: false,
                hasAdvantage: counterInfo.hasAdvantage,
                isCritical: false,
              });
              if (activeUnit.troops === 0) {
                events.push({ kind: 'routed', targetUnitId: activeUnit.unitId });
                for (const other of units) {
                  if (other.guardedByUnitId === activeUnit.unitId) {
                    other.guardedByUnitId = null;
                  }
                }
              }
            }
          }
        }
      }

      activeUnit.actionsLeft -= 1;
      activeUnit.nextActionAt += calculateWait(activeUnit, content);
      if (usedTrait) {
        activeUnit.cooldownLeft = activeTroop.trait.cooldown;
      } else if (activeUnit.cooldownLeft > 0) {
        activeUnit.cooldownLeft -= 1;
      }

      const outcome = computeOutcome(units);
      if (outcome !== null) {
        events.push({ kind: 'battle-ended', outcome });
      }
      return {
        state: {
          units,
          activeUnitId: outcome === null ? findNextActiveUnitId(units) : null,
          randomState: state.randomState + 1,
          outcome,
        },
        events,
      };
    },

    chooseCommand(state: BattleState, content: GameContent): BattleCommand {
      const commands = engine.listCommands(state, content).filter((command) => command.kind !== 'retreat');
      let bestCommand = commands[0];
      let bestDamage = -1;
      for (const command of commands) {
        const estimate = engine.estimateDamage(state, command, content);
        if (estimate !== null) {
          const average = (estimate.minimum + estimate.maximum) / 2;
          if (average > bestDamage) {
            bestDamage = average;
            bestCommand = command;
          }
        }
      }
      if (bestCommand === undefined) {
        throw new Error('沒有可選擇的指令');
      }
      return bestCommand;
    },

    previewTurnOrder(state: BattleState, content: GameContent, count: number): string[] {
      if (state.outcome !== null || count <= 0) return [];
      const simulatedUnits = cloneUnits(state.units);
      const order: string[] = [];
      while (order.length < count) {
        const nextId = findNextActiveUnitId(simulatedUnits);
        if (nextId === null) break;
        order.push(nextId);
        const unit = simulatedUnits.find((entry) => entry.unitId === nextId);
        if (unit === undefined) break;
        unit.actionsLeft -= 1;
        unit.nextActionAt += calculateWait(unit, content);
      }
      return order;
    },

    estimateDamage(
      state: BattleState,
      command: BattleCommand,
      content: GameContent,
    ): DamageEstimate | null {
      if (command.kind === 'wait' || command.kind === 'retreat') return null;
      const activeUnit = state.units.find((unit) => unit.unitId === state.activeUnitId);
      const targetUnit = state.units.find((unit) => unit.unitId === command.targetUnitId);
      if (activeUnit === undefined || targetUnit === undefined || targetUnit.troops <= 0) {
        return null;
      }
      const activeTroop = findTroopType(activeUnit.troopTypeId, content);
      if (
        command.kind === 'trait' &&
        (activeTroop.trait.kind === 'guard-ally' || activeTroop.trait.kind === 'shield-ally')
      ) {
        return null;
      }
      const multiplier = command.kind === 'trait' ? activeTroop.trait.damageMultiplier : 1;
      return calculateBaseDamage(activeUnit, targetUnit, multiplier, content);
    },
  };

  return engine;
}
