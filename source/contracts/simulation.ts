export type SimulationProgress = { finished: number; total: number };

export type SimulationSteps<Result> = Generator<SimulationProgress, Result, void>;

export type PlayStyle = 'eager' | 'patient' | 'massed';

export type CampaignOptions = { style: PlayStyle; gameCount: number };

export type CampaignScale = {
  provinceCount: number;
  factionCount: number;
  officerCount: number;
  unitsPerSide: number;
};

export type CampaignSimulation = {
  style: PlayStyle;
  gameCount: number;
  initialSeed: number;
  scale: CampaignScale;
  victory: { share: number; averageTurn: number };
  elimination: { share: number; averageTurn: number; conquerors: { factionId: string; share: number }[] };
  timeLimit: { share: number; averageProvinceCount: number };
  capture: { share: number; averageTurn: number };
  attacks: { successShare: number; undefendedShare: number; averageRounds: number; averagePerGame: number };
  defenses: { successShare: number; averagePerGame: number; averageLost: number };
  rivals: { averageAttacks: number; averageConquests: number };
  middle: { turn: number; averageRivals: number; averageGold: number };
  averageOfficers: number;
};

export type DungeonRunResult = {
  dungeonId: string;
  level: number;
  familiarity: number;
  clearedShare: number;
  averageHealthShare: number;
  averageActionCount: number;
};

export type DungeonSimulation = {
  partyIds: string[];
  healingItemId: string | null;
  runsPerGroup: number;
  initialSeed: number;
  results: DungeonRunResult[];
};
