import type { Scenario, ScenarioGoals, StrategySettings } from '../contracts/strategy.ts';
import { identifier, text, positiveInteger, nonnegativeInteger, score, share, imagePath } from './content-fields.ts';
import { arrayOf, record, rule } from './validation.ts';

const nonnegativeNumber = rule((value): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0, '必須是大於或等於 0 的數字');

const defenseShare = rule((value): value is number => Number.isFinite(value) && (value as number) >= 0 && (value as number) < 1, '必須大於或等於 0 且小於 1');

export const strategySettings = record<StrategySettings>({
  baseActionPoints: positiveInteger,
  powerPerActionPoint: positiveInteger,
  maximumActionPoints: positiveInteger,
  scoutingTurns: positiveInteger,
  scoutingGold: nonnegativeInteger,
  baseTroopLimit: positiveInteger,
  troopLimitPerLeadership: nonnegativeInteger,
  finalTurn: positiveInteger,
  goldPerPower: positiveInteger,
  powerPerProvince: nonnegativeInteger,
  costAbilityDivisor: positiveInteger,
  costTroopDivisor: positiveInteger,
  incomeLossPerExcessCost: share,
  minimumIncomeShare: share,
  talentBaseChance: share,
  talentChancePerNegotiation: share,
  roamingMoveChance: share,
  replenishTroopsPerPurchase: positiveInteger,
  replenishGoldPerPurchase: nonnegativeInteger,
  reserveGoldPerPurchase: nonnegativeInteger,
  baseOfficerSeats: positiveInteger,
  officerSeatsPerPath: nonnegativeInteger,
  maximumOfficerSeats: positiveInteger,
  capitalOfficerSeats: positiveInteger,
  baseReserveLimit: nonnegativeInteger,
  reserveLimitPerPath: nonnegativeInteger,
  startingReserveShare: share,
  reserveGrowthPerPower: nonnegativeNumber,
  excessReserveLossShare: share,
  fleeingReserveShare: share,
  garrisonTroopTypeId: identifier,
  garrisonAbility: score,
  garrisonMaximumTroops: nonnegativeInteger,
  maximumSiegeTeams: positiveInteger,
  siegesPerTurn: positiveInteger,
  provincesPerExtraSiege: positiveInteger,
  emergencyReplenishPriceMultiplier: rule((value): value is number =>
    typeof value === 'number' && Number.isFinite(value) && value >= 1, '必須是大於或等於 1 的數字'),
  constructionGold: nonnegativeInteger,
  constructionBasePower: nonnegativeInteger,
  constructionAbilityDivisor: positiveInteger,
  persuasionGold: nonnegativeInteger,
  persuasionDiscountPerNegotiation: nonnegativeInteger,
  recruitTroopShare: share,
  captureChance: share,
  restTurns: nonnegativeInteger,
  sortieExperience: nonnegativeInteger,
  civilExperience: nonnegativeInteger, trainingGold: nonnegativeInteger, trainingExperience: nonnegativeInteger,
  victoryExperience: nonnegativeInteger,
  experiencePerLevel: positiveInteger,
  maximumLevel: positiveInteger,
  troopLimitPerLevel: nonnegativeInteger,
  enemyTroopBonusShare: nonnegativeNumber,
  enemyAttackStrengthShare: rule((value): value is number =>
    typeof value === 'number' && Number.isFinite(value) && value > 0, '必須是大於零的數字'),
  enemyFirstAttackTurn: positiveInteger,
  enemyAttackIntervalTurns: positiveInteger,
  enemyMaximumOfficers: positiveInteger,
  enemyGoldReserveShare: nonnegativeNumber,
  enemyMarchTroopShare: share,
  enemyPowerTargetShare: nonnegativeNumber,
  enemyWithdrawStrengthShare: nonnegativeNumber,
  cityDefenseShare: defenseShare,
  garrisonDefenseShare: defenseShare,
  baseMilitia: nonnegativeInteger,
  militiaPerPath: nonnegativeInteger,
});

const coordinate = rule((value): value is number => typeof value === 'number' && value >= 0 && value <= 100,
  '座標必須介於 0 和 100 之間');

const goals = record<ScenarioGoals>({ provinceIds: arrayOf(identifier), protectedOfficerIds: arrayOf(identifier) });

export const scenarioFields = record<Scenario>({
  id: identifier,
  name: text,
  introduction: text,
  playerFactionId: identifier,
  mapImage: imagePath,
  battleBackground: imagePath,
  provinces: arrayOf(record({
    id: identifier, name: text, description: text, neighborIds: arrayOf(identifier),
    mapPosition: record({ horizontal: coordinate, vertical: coordinate }),
  })),
  startingFactions: arrayOf(record({
    factionId: identifier, provinceIds: arrayOf(identifier), characterIds: arrayOf(identifier, true),
    power: nonnegativeInteger, gold: nonnegativeInteger,
  })),
  talentPools: record({
    settled: arrayOf(record({ provinceId: identifier, characterIds: arrayOf(identifier, true) }), true),
    roamingCharacterIds: arrayOf(identifier, true),
  }),
  anonymousOfficers: arrayOf(record({
    id: identifier, name: text, factionId: identifier, troopTypeId: identifier,
    abilities: record({ attack: score, defense: score, intellect: score, speed: score }),
    troopLimit: nonnegativeInteger,
  }), true),
  goals: (value, report, field) => value === undefined ? { provinceIds: [], protectedOfficerIds: [] } : goals(value, report, field),
});
