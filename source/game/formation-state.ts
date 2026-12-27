import type { BattlePosition, BattleSetup, BattleUnitSetup } from '../contracts/battle.ts';
import type { Character, GameContent } from '../contracts/content.ts';

export type FormationUnit = {
  unitId: string;
  characterId: string;
  troops: number;
  position: BattlePosition;
};

export type FormationState = {
  attacker: FormationUnit[];
  defender: FormationUnit[];
  selectedUnitId: string | null;
};

export function positionsEqual(left: BattlePosition, right: BattlePosition): boolean {
  return left.row === right.row && left.column === right.column;
}

export function findUnitAtPosition(
  units: FormationUnit[],
  position: BattlePosition,
): FormationUnit | undefined {
  return units.find((unit) => positionsEqual(unit.position, position));
}

export function cloneFormationState(formation: FormationState): FormationState {
  return {
    attacker: formation.attacker.map((unit) => ({
      ...unit,
      position: { ...unit.position },
    })),
    defender: formation.defender.map((unit) => ({
      ...unit,
      position: { ...unit.position },
    })),
    selectedUnitId: null,
  };
}

export function clickFormationSlot(
  formation: FormationState,
  targetPosition: BattlePosition,
): FormationState {
  const unitAtTarget = findUnitAtPosition(formation.attacker, targetPosition);

  if (formation.selectedUnitId === null) {
    if (unitAtTarget === undefined) return formation;
    return {
      ...formation,
      selectedUnitId: unitAtTarget.unitId,
    };
  }

  if (unitAtTarget !== undefined && unitAtTarget.unitId === formation.selectedUnitId) {
    return {
      ...formation,
      selectedUnitId: null,
    };
  }

  const selectedUnit = formation.attacker.find((unit) => unit.unitId === formation.selectedUnitId);
  if (selectedUnit === undefined) {
    return {
      ...formation,
      selectedUnitId: unitAtTarget === undefined ? null : unitAtTarget.unitId,
    };
  }

  const updatedAttacker = formation.attacker.map((unit) => {
    if (unit.unitId === selectedUnit.unitId) {
      return {
        ...unit,
        position: { ...targetPosition },
      };
    }
    if (unitAtTarget !== undefined && unit.unitId === unitAtTarget.unitId) {
      return {
        ...unit,
        position: { ...selectedUnit.position },
      };
    }
    return unit;
  });

  return {
    ...formation,
    attacker: updatedAttacker,
    selectedUnitId: null,
  };
}

function toBattleUnitSetup(
  unit: FormationUnit,
  charactersById: Map<string, Character>,
): BattleUnitSetup {
  const character = charactersById.get(unit.characterId);
  if (character === undefined) {
    throw new Error(`找不到布陣武將：${unit.characterId}`);
  }
  return {
    unitId: unit.unitId,
    characterId: character.id,
    name: character.name,
    troopTypeId: character.troopTypeId,
    abilities: { ...character.abilities },
    troops: unit.troops,
    position: { ...unit.position },
  };
}

export function buildBattleSetup(
  formation: FormationState,
  content: GameContent,
  seed: number,
): BattleSetup {
  const charactersById = new Map<string, Character>();
  for (const character of content.characters) {
    charactersById.set(character.id, character);
  }
  return {
    seed,
    attacker: formation.attacker.map((unit) => toBattleUnitSetup(unit, charactersById)),
    defender: formation.defender.map((unit) => toBattleUnitSetup(unit, charactersById)),
  };
}
