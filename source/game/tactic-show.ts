import type { BattleCommand, BattleSide, BattleState } from '../contracts/battle.ts';
import type { GameContent } from '../contracts/content.ts';

export const normalTacticShowMilliseconds = 1500;
export const fastTacticShowMilliseconds = 1000;

export type TacticShow = {
  id: number;
  unitName: string;
  tacticName: string;
  portrait: string | null;
  side: BattleSide;
  durationMilliseconds: number;
};

export function describeTacticShow(
  state: BattleState,
  command: BattleCommand,
  content: GameContent,
): Omit<TacticShow, 'id' | 'durationMilliseconds'> | null {
  if (command.kind !== 'trait') return null;
  const unit = state.units.find((entry) => entry.unitId === state.activeUnitId);
  const troopType = content.troopTypes.find((entry) => entry.id === unit?.troopTypeId);
  if (unit === undefined || troopType === undefined) return null;
  const character = content.characters.find((entry) => entry.id === unit.characterId);
  return {
    unitName: unit.name,
    tacticName: troopType.trait.name,
    portrait: character?.portrait ?? null,
    side: unit.side,
  };
}
