export type MatchupResult = {
  attackerTroopTypeId: string;
  defenderTroopTypeId: string;
  attackerWinShare: number;
  averageRemainingShare: number;
};

export type BattleSimulation = {
  battleCount: number;
  attackerWinShare: number;
  averageRemainingShare: number;
  averageActionCount: number;
  matchups: MatchupResult[];
};
