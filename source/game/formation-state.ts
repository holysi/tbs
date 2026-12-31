import type {
  BattlePosition,
  BattleSetup,
  BattleSide,
  BattleUnitSetup,
} from '../contracts/battle.ts';
import type { AbilityScores, Character, GameContent } from '../contracts/content.ts';
import type { BattleOfficer, OfficerPlacement } from '../contracts/strategy.ts';
import { formatWording } from '../content/wording.ts';

export type FormationUnit = {
  unitId: string;
  characterId: string;
  troops: number;
  position: BattlePosition;
  name?: string;
  troopTypeId?: string;
  abilities?: AbilityScores;
  factionId?: string;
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

function cloneFormationUnit(unit: FormationUnit): FormationUnit {
  const cloned: FormationUnit = {
    unitId: unit.unitId,
    characterId: unit.characterId,
    troops: unit.troops,
    position: { ...unit.position },
  };
  if (unit.name !== undefined) cloned.name = unit.name;
  if (unit.troopTypeId !== undefined) cloned.troopTypeId = unit.troopTypeId;
  if (unit.abilities !== undefined) cloned.abilities = { ...unit.abilities };
  if (unit.factionId !== undefined) cloned.factionId = unit.factionId;
  return cloned;
}

export function cloneFormationState(formation: FormationState): FormationState {
  return {
    attacker: formation.attacker.map(cloneFormationUnit),
    defender: formation.defender.map(cloneFormationUnit),
    selectedUnitId: null,
  };
}

export function clickFormationSlot(
  formation: FormationState,
  targetPosition: BattlePosition,
  playerSide: BattleSide = 'attacker',
): FormationState {
  const sideUnits = playerSide === 'attacker' ? formation.attacker : formation.defender;
  const unitAtTarget = findUnitAtPosition(sideUnits, targetPosition);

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

  const selectedUnit = sideUnits.find((unit) => unit.unitId === formation.selectedUnitId);
  if (selectedUnit === undefined) {
    return {
      ...formation,
      selectedUnitId: unitAtTarget === undefined ? null : unitAtTarget.unitId,
    };
  }

  const updatedSide = sideUnits.map((unit) => {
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

  if (playerSide === 'attacker') {
    return {
      ...formation,
      attacker: updatedSide,
      selectedUnitId: null,
    };
  }
  return {
    ...formation,
    defender: updatedSide,
    selectedUnitId: null,
  };
}

function toFormationUnitsFromPlacements(
  placements: OfficerPlacement[],
  officers: BattleOfficer[],
): FormationUnit[] {
  const officersById = new Map<string, BattleOfficer>();
  for (const officer of officers) {
    officersById.set(officer.officerId, officer);
  }
  const units: FormationUnit[] = [];
  for (const placement of placements) {
    const officer = officersById.get(placement.officerId);
    if (officer === undefined) continue;
    units.push({
      unitId: officer.officerId,
      characterId: officer.officerId,
      name: officer.name,
      troopTypeId: officer.troopTypeId,
      abilities: { ...officer.abilities },
      factionId: officer.factionId,
      troops: officer.troops,
      position: { ...placement.position },
    });
  }
  return units;
}

export function createStrategyFormationState(
  attackerPlacements: OfficerPlacement[],
  defenderPlacements: OfficerPlacement[],
  officers: BattleOfficer[],
): FormationState {
  return {
    attacker: toFormationUnitsFromPlacements(attackerPlacements, officers),
    defender: toFormationUnitsFromPlacements(defenderPlacements, officers),
    selectedUnitId: null,
  };
}

export function extractPlayerPlacements(
  formation: FormationState,
  playerSide: BattleSide,
): OfficerPlacement[] {
  const units = playerSide === 'attacker' ? formation.attacker : formation.defender;
  return units.map((unit) => ({
    officerId: unit.unitId,
    position: { ...unit.position },
  }));
}

function toBattleUnitSetup(
  unit: FormationUnit,
  charactersById: Map<string, Character>,
  content: Pick<GameContent, 'wording'>,
): BattleUnitSetup {
  const character = charactersById.get(unit.characterId);
  if (character === undefined) {
    if (unit.name === undefined || unit.troopTypeId === undefined || unit.abilities === undefined) {
      throw new Error(
        formatWording(content, 'formation-missing-unit', { character: unit.characterId }),
      );
    }
    return {
      unitId: unit.unitId,
      characterId: unit.characterId,
      name: unit.name,
      troopTypeId: unit.troopTypeId,
      abilities: { ...unit.abilities },
      troops: unit.troops,
      position: { ...unit.position },
    };
  }
  return {
    unitId: unit.unitId,
    characterId: character.id,
    name: unit.name ?? character.name,
    troopTypeId: unit.troopTypeId ?? character.troopTypeId,
    abilities: unit.abilities !== undefined ? { ...unit.abilities } : { ...character.abilities },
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
    attacker: formation.attacker.map((unit) => toBattleUnitSetup(unit, charactersById, content)),
    defender: formation.defender.map((unit) => toBattleUnitSetup(unit, charactersById, content)),
  };
}
