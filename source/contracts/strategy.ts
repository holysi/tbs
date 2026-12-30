import type {
  DungeonRunSetup,
  DungeonRunState,
  EquipmentSlot,
  ItemStack,
  OfficerEquipment,
  PersonalSkill,
} from './adventure.ts';
import type { BattlePosition, BattleSetup, BattleSide, BattleState } from './battle.ts';
import type { AbilityName, AbilityScores, GameContent, StrategyScores } from './content.ts';

export type Province = {
  id: string;
  name: string;
  description: string;
  neighborIds: string[];
  mapPosition: { horizontal: number; vertical: number };
};

export type AnonymousOfficer = {
  id: string;
  name: string;
  factionId: string;
  troopTypeId: string;
  abilities: AbilityScores;
  troopLimit: number;
};

export type StartingFaction = {
  factionId: string;
  provinceIds: string[];
  characterIds: string[];
  power: number;
  gold: number;
};

export type TalentPools = {
  settled: { provinceId: string; characterIds: string[] }[];
  roamingCharacterIds: string[];
};

export type ScenarioGoals = {
  provinceIds: string[];
  protectedOfficerIds: string[];
};

export type Scenario = {
  id: string;
  name: string;
  introduction: string;
  playerFactionId: string;
  mapImage: string;
  battleBackground: string;
  provinces: Province[];
  startingFactions: StartingFaction[];
  anonymousOfficers: AnonymousOfficer[];
  talentPools: TalentPools;
  goals?: ScenarioGoals;
};

export type StrategySettings = {
  baseActionPoints: number;
  powerPerActionPoint: number;
  maximumActionPoints: number;
  finalTurn: number;
  goldPerPower: number;
  powerPerProvince: number;
  costAbilityDivisor: number;
  costTroopDivisor: number;
  incomeLossPerExcessCost: number;
  minimumIncomeShare: number;
  replenishTroopsPerPurchase: number;
  replenishGoldPerPurchase: number;
  reserveGoldPerPurchase: number;
  baseOfficerSeats: number;
  officerSeatsPerPath: number;
  maximumOfficerSeats: number;
  capitalOfficerSeats: number;
  baseReserveLimit: number;
  reserveLimitPerPath: number;
  startingReserveShare: number;
  reserveGrowthPerPower: number;
  excessReserveLossShare: number;
  fleeingReserveShare: number;
  garrisonTroopTypeId: string;
  garrisonAbility: number;
  garrisonMaximumTroops: number;
  maximumSiegeTeams: number;
  siegesPerTurn: number;
  provincesPerExtraSiege: number;
  emergencyReplenishPriceMultiplier: number;
  constructionGold: number;
  constructionBasePower: number;
  constructionAbilityDivisor: number;
  persuasionGold: number;
  persuasionDiscountPerNegotiation: number;
  recruitTroopShare: number;
  talentBaseChance: number;
  talentChancePerNegotiation: number;
  roamingMoveChance: number;
  scoutingGold: number;
  scoutingTurns: number;
  captureChance: number;
  restTurns: number;
  sortieExperience: number;
  victoryExperience: number;
  civilExperience: number;
  trainingGold: number;
  trainingExperience: number;
  experiencePerLevel: number;
  maximumLevel: number;
  baseTroopLimit: number;
  troopLimitPerLeadership: number;
  troopLimitPerLevel: number;
  enemyTroopBonusShare: number;
  enemyAttackStrengthShare: number;
  enemyFirstAttackTurn: number;
  enemyAttackIntervalTurns: number;
  enemyMaximumOfficers: number;
  enemyGoldReserveShare: number;
  enemyMarchTroopShare: number;
  enemyPowerTargetShare: number;
  enemyWithdrawStrengthShare: number;
  cityDefenseShare: number;
  garrisonDefenseShare: number;
  baseMilitia: number;
  militiaPerPath: number;
};

export type EventCondition =
  | { kind: 'turn-at-least'; turn: number }
  | { kind: 'province-count-at-least'; count: number }
  | { kind: 'province-owned'; provinceId: string }
  | { kind: 'character-in-service'; characterId: string }
  | { kind: 'event-finished'; eventId: string }
  | { kind: 'familiarity-at-least'; characterId: string; familiarity: number }
  | { kind: 'choice-made'; eventId: string; choiceId: string };

export type DialogueLine = {
  characterId: string;
  speakerName: string;
  text: string;
};

export type StoryChoice = {
  id: string;
  text: string;
  lines: DialogueLine[];
};

export type EventResult =
  | { kind: 'show-dialogue'; lines: DialogueLine[]; background: string }
  | { kind: 'offer-choice'; prompt: string; choices: StoryChoice[] }
  | { kind: 'character-joins'; characterId: string }
  | { kind: 'gain-gold'; amount: number }
  | { kind: 'gain-item'; itemId: string; count: number }
  | { kind: 'unlock-picture'; pictureId: string }
  | { kind: 'raise-ability'; characterId: string; ability: AbilityName; amount: number }
  | { kind: 'raise-troop-limit'; characterId: string; amount: number }
  | { kind: 'learn-skill'; characterId: string; personalSkillId: string };

export type StoryEvent = {
  id: string;
  name: string;
  conditions: EventCondition[];
  results: EventResult[];
};

export type StrategyContent = {
  settings: StrategySettings;
  scenario: Scenario;
  events: StoryEvent[];
};

export type OfficerStatus = 'serving' | 'captive' | 'absent' | 'free';

export type OfficerState = {
  officerId: string;
  name: string;
  isAnonymous: boolean;
  factionId: string;
  originalFactionId: string;
  status: OfficerStatus;
  locationProvinceId: string;
  destinationProvinceId: string;
  isRoaming: boolean;
  troopTypeId: string;
  abilities: AbilityScores;
  strategy: StrategyScores;
  growthAbilities: AbilityName[];
  level: number;
  experience: number;
  troops: number;
  troopLimit: number;
  hasActed: boolean;
  availableFromTurn: number;
  learnedSkillIds: string[];
  familiarity: number;
  lastInteractionTurn: number;
  abilityItemUses: number;
  equipment: OfficerEquipment;
};

export type FactionState = {
  factionId: string;
  power: number;
  gold: number;
  isDefeated: boolean;
  capitalProvinceId: string;
};

export type ProvinceState = {
  provinceId: string;
  factionId: string;
  reserves: number;
};

export type ScoutedProvince = {
  provinceId: string;
  untilTurn: number;
};

export type Remnant = { officerId: string; troops: number };

export type SiegeTeam = { officerIds: string[]; isDefeated: boolean };

export type PendingBattle = {
  provinceId: string;
  attackerFactionId: string;
  defenderFactionId: string;
  attackerIds: string[];
  defenderIds: string[];
  playerSide: BattleSide;
  attackerTeams: SiegeTeam[];
  defenderTeams: SiegeTeam[];
  remnants: Remnant[];
  round: number;
  militia: number;
};

export type PendingRetreat = {
  provinceId: string;
  officerIds: string[];
  remnants: Remnant[];
};

export type PendingDungeon = {
  dungeonId: string;
  officerIds: string[];
};

export type StoryChoiceRecord = { eventId: string; choiceId: string };

export type DiscoveryProgress = { provinceId: string; foundCount: number };

export type CampaignOutcome = {
  result: 'victory' | 'defeat';
  reason: 'unified' | 'goal-reached' | 'no-provinces' | 'time-limit' | 'officer-captured';
};

export type StrategyPhase =
  | 'player-actions'
  | 'choosing-defenders'
  | 'choosing-team'
  | 'battle'
  | 'choosing-retreat'
  | 'dungeon'
  | 'finished';

export type StrategyState = {
  scenarioId: string;
  turn: number;
  phase: StrategyPhase;
  actionPoints: number;
  randomState: number;
  factions: FactionState[];
  provinces: ProvinceState[];
  scoutedProvinces: ScoutedProvince[];
  officers: OfficerState[];
  finishedEventIds: string[];
  waitingEnemyFactionIds: string[];
  siegesThisTurn: number;
  pendingBattle: PendingBattle | null;
  pendingRetreat: PendingRetreat | null;
  pendingDungeon: PendingDungeon | null;
  inventory: ItemStack[];
  discoveryProgress: DiscoveryProgress[];
  knownDungeonIds: string[];
  clearedDungeonIds: string[];
  storyChoices: StoryChoiceRecord[];
  unlockedPictureIds: string[];
  outcome: CampaignOutcome | null;
};

export type RetreatChoice = { officerId: string; provinceId: string };

export type StrategyCommand =
  | { kind: 'attack'; provinceId: string; teams: string[][] }
  | { kind: 'station'; provinceId: string; officerIds: string[] }
  | { kind: 'send-team'; teamIndex: number; isDelegated: boolean }
  | { kind: 'withdraw' }
  | { kind: 'abandon-province' }
  | { kind: 'retreat'; choices: RetreatChoice[] }
  | { kind: 'construct'; officerId: string }
  | { kind: 'train'; officerId: string }
  | { kind: 'persuade'; officerId: string; captiveId: string }
  | { kind: 'replenish'; officerId: string; troops: number }
  | { kind: 'choose-defenders'; teams: string[][] }
  | { kind: 'explore'; provinceId: string; officerId: string }
  | { kind: 'search-talent'; provinceId: string; officerId: string }
  | { kind: 'enter-dungeon'; dungeonId: string; officerIds: string[] }
  | { kind: 'interact'; officerId: string }
  | { kind: 'use-item'; itemId: string; officerId: string | null; ability: AbilityName | null }
  | { kind: 'equip'; itemId: string; officerId: string }
  | { kind: 'unequip'; slot: EquipmentSlot; officerId: string }
  | { kind: 'set-permit-enabled'; officerId: string; isEnabled: boolean }
  | { kind: 'buy-item'; itemId: string; currency: 'gold' | 'spirit-stone' }
  | { kind: 'record-choice'; eventId: string; choiceId: string }
  | { kind: 'scout'; provinceId: string }
  | { kind: 'end-turn' };

export type StrategyEvent =
  | { kind: 'turn-started'; turn: number }
  | { kind: 'income-received'; gold: number; isReduced: boolean }
  | { kind: 'attack-declared'; provinceId: string; attackerFactionId: string; defenderFactionId: string }
  | {
      kind: 'battle-resolved';
      provinceId: string;
      attackerFactionId: string;
      defenderFactionId: string;
      winnerFactionId: string;
      isAutomatic: boolean;
      round: number;
    }
  | { kind: 'province-held'; provinceId: string; factionId: string; attackerFactionId: string; isWithdrawal: boolean }
  | { kind: 'officers-stationed'; officerIds: string[]; provinceId: string }
  | { kind: 'officer-arrived'; officerId: string; provinceId: string }
  | { kind: 'officer-retreated'; officerId: string; factionId: string; provinceId: string; troops: number }
  | { kind: 'reserves-fled'; factionId: string; fromProvinceId: string; provinceId: string; troops: number }
  | { kind: 'reserves-dismissed'; troops: number }
  | { kind: 'capital-moved'; factionId: string; provinceId: string }
  | {
      kind: 'province-taken';
      provinceId: string;
      previousFactionId: string;
      factionId: string;
      isUndefended: boolean;
    }
  | { kind: 'power-increased'; factionId: string; officerId: string | null; amount: number }
  | { kind: 'troops-replenished'; factionId: string; officerId: string | null; troops: number; reserveTroops: number; gold: number; isEmergency: boolean }
  | { kind: 'officer-resting'; officerId: string; availableFromTurn: number }
  | { kind: 'officer-captured'; officerId: string }
  | { kind: 'officer-joined'; officerId: string; factionId: string }
  | { kind: 'officer-returned'; officerId: string; factionId: string }
  | { kind: 'talent-recruited'; provinceId: string; searcherId: string; officerId: string; isRoaming: boolean }
  | { kind: 'talent-not-recruited'; provinceId: string; searcherId: string }
  | { kind: 'province-scouted'; provinceId: string; untilTurn: number; gold: number }
  | { kind: 'officer-trained'; officerId: string; gold: number }
  | { kind: 'experience-gained'; officerId: string; amount: number }
  | { kind: 'level-gained'; officerId: string; level: number; ability: AbilityName | null }
  | { kind: 'faction-defeated'; factionId: string }
  | { kind: 'story-started'; eventId: string; name: string }
  | { kind: 'dialogue-shown'; eventId: string; lines: DialogueLine[]; background: string }
  | { kind: 'choice-offered'; eventId: string; prompt: string; choices: StoryChoice[] }
  | { kind: 'picture-unlocked'; pictureId: string }
  | { kind: 'ability-raised'; officerId: string; ability: AbilityName; amount: number }
  | { kind: 'troop-limit-raised'; officerId: string; amount: number }
  | { kind: 'skill-learned'; officerId: string; personalSkillId: string }
  | { kind: 'skill-unlocked'; officerId: string; personalSkillId: string }
  | { kind: 'exploration-failed'; provinceId: string; officerId: string; gold: number }
  | { kind: 'dungeon-discovered'; provinceId: string; dungeonId: string }
  | { kind: 'items-gained'; items: ItemStack[] }
  | { kind: 'item-used'; itemId: string; officerId: string | null }
  | { kind: 'item-equipped'; itemId: string; officerId: string }
  | { kind: 'item-unequipped'; itemId: string; officerId: string }
  | { kind: 'item-bought'; itemId: string; currency: 'gold' | 'spirit-stone'; price: number }
  | { kind: 'familiarity-raised'; officerId: string; amount: number }
  | {
      kind: 'permit-triggered';
      officerId: string;
      targetOfficerId: string;
      targetTroopsLost: number;
      ownTroopsLost: number;
    }
  | { kind: 'dungeon-finished'; dungeonId: string; result: 'cleared' | 'left' | 'defeated'; isFirstClear: boolean }
  | { kind: 'gold-gained'; amount: number }
  | { kind: 'campaign-ended'; outcome: CampaignOutcome };

export type StrategyStep = {
  state: StrategyState;
  events: StrategyEvent[];
};

export type StrategyCheck = { isAllowed: true } | { isAllowed: false; reason: string };

export type OfficerPlacement = {
  officerId: string;
  position: BattlePosition;
};

export type FactionSummary = {
  factionId: string;
  power: number;
  gold: number;
  totalCost: number;
  expectedIncome: number;
  isCostExceeded: boolean;
  excessCost: number;
  incomeShare: number;
  provinceIds: string[];
  strength: number;
};

export type DefenderChoice = { officerId: string; needsTroops: boolean };

export type ProvinceSummary = {
  provinceId: string;
  factionId: string;
  pathCount: number;
  isCapital: boolean;
  officerIds: string[];
  arrivingOfficerIds: string[];
  officerSeats: number;
  freeSeats: number;
  reserves: number;
  reserveLimit: number;
  reserveGrowth: number;
  militia: number;
  garrisonTroops: number;
};

export type SiegeTeamView = {
  officerIds: string[];
  isDefeated: boolean;
  isGarrison: boolean;
  isNext: boolean;
  troops: number | null;
};

export type SiegeView = {
  provinceId: string;
  playerSide: BattleSide;
  enemyFactionId: string;
  round: number;
  ownTeams: SiegeTeamView[];
  enemyTeams: SiegeTeamView[];
};

export type BattleOfficer = {
  officerId: string;
  name: string;
  troopTypeId: string;
  abilities: AbilityScores;
  factionId: string;
  troops: number;
};

export type OfficerSkill = {
  skill: PersonalSkill;
  requiredFamiliarity: number;
  isUnlocked: boolean;
};

export type TalentCount = { settled: number; roaming: number };

export type ScoutedOfficer = {
  officerId: string;
  name: string;
  troopTypeId: string;
  level: number;
  troops: number;
  isReady: boolean;
};

export type ProvinceIntelligence = {
  provinceId: string;
  factionId: string;
  untilTurn: number;
  power: number;
  strength: number;
  reserves: number;
  officers: ScoutedOfficer[];
  talentIds: string[];
};

export type ReplenishmentQuote = { troops: number; reserveTroops: number; gold: number };

export type ReplenishmentItem = ReplenishmentQuote & { officerId: string };

export type ReplenishmentPlan = {
  items: ReplenishmentItem[];
  totalTroops: number;
  totalReserveTroops: number;
  totalGold: number;
  missingTotalTroops: number;
  isPartial: boolean;
};

export type ActionPointAllowance = {
  points: number;
  nextPower: number | null;
};

export type StrategyEngine = {
  createCampaign(content: GameContent, seed: number): StrategyStep;
  checkCommand(state: StrategyState, command: StrategyCommand, content: GameContent): StrategyCheck;
  applyCommand(state: StrategyState, command: StrategyCommand, content: GameContent): StrategyStep;
  calculateSiegeLimit(state: StrategyState, content: GameContent): number;
  listAttackableProvinceIds(state: StrategyState, content: GameContent): string[];
  listAvailableOfficerIds(state: StrategyState, factionId: string): string[];
  listAttackerIds(state: StrategyState, provinceId: string, content: GameContent): string[];
  listStationableProvinceIds(state: StrategyState, officerIds: string[], content: GameContent): string[];
  listDefenderChoices(state: StrategyState, content: GameContent): DefenderChoice[];
  listRetreatProvinceIds(state: StrategyState, content: GameContent): string[];
  suggestRetreat(state: StrategyState, content: GameContent): RetreatChoice[];
  suggestTeams(state: StrategyState, officerIds: string[], content: GameContent): string[][];
  summarizeProvince(state: StrategyState, provinceId: string, content: GameContent): ProvinceSummary;
  viewSiege(state: StrategyState, content: GameContent): SiegeView;
  listBattleOfficers(state: StrategyState, content: GameContent): BattleOfficer[];
  countTalents(state: StrategyState, provinceId: string): TalentCount;
  calculateTalentChance(officer: OfficerState, content: GameContent): number;
  suggestPlacements(state: StrategyState, side: BattleSide, content: GameContent): OfficerPlacement[];
  createBattleSetup(
    state: StrategyState,
    playerPlacements: OfficerPlacement[],
    content: GameContent,
  ): BattleSetup;
  listPersonalSkills(officer: OfficerState, content: GameContent): OfficerSkill[];
  listDelegableDungeonIds(state: StrategyState, content: GameContent): string[];
  createDungeonSetup(state: StrategyState, content: GameContent): DungeonRunSetup;
  finishDungeon(state: StrategyState, run: DungeonRunState, content: GameContent): StrategyStep;
  calculateAbilities(officer: OfficerState, content: GameContent): AbilityScores;
  calculateExplorationChance(officer: OfficerState, content: GameContent): number;
  finishBattle(state: StrategyState, battle: BattleState, content: GameContent): StrategyStep;
  summarizeFaction(state: StrategyState, factionId: string, content: GameContent): FactionSummary;
  calculateOfficerStrength(officer: OfficerState, content: GameContent): number;
  calculateConstructionPower(officer: OfficerState, content: GameContent): number;
  planReplenishment(state: StrategyState, content: GameContent, officerIds?: string[]): ReplenishmentPlan;
  listPermitObstacles(state: StrategyState, officerId: string, content: GameContent): string[];
  calculateOfficerCost(officer: OfficerState, content: GameContent): number;
  calculatePersuasionGold(officer: OfficerState, content: GameContent): number;
  calculateTroopLimit(leadership: number, level: number, content: GameContent): number;
  calculateActionPoints(power: number, content: GameContent): ActionPointAllowance;
  inspectProvince(state: StrategyState, provinceId: string, content: GameContent): ProvinceIntelligence | null;
  quoteReplenishment(state: StrategyState, officerId: string, troops: number, content: GameContent): ReplenishmentQuote;
};
