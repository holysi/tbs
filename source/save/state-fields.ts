import type { GameContent } from '../contracts/content.ts';
import type { StrategyState } from '../contracts/strategy.ts';
import { boolean, choice, growthAbility, identifier, nonnegativeInteger, positiveInteger, score, text } from '../content/content-fields.ts';
import { arrayOf, record, rule, type Rule } from '../content/validation.ts';

function nullable<Value>(parse: Rule<Value>): Rule<Value | null> {
  return (value, report, field) => value === null ? null : parse(value, report, field);
}

export function stateFields(content: GameContent): Rule<StrategyState> {
  const scenario = content.campaign!.scenario;
  const factionIds = new Set(content.factions.map(faction => faction.id));
  const starting = new Set(scenario.startingFactions.map(faction => faction.factionId));
  const provinces = new Set(scenario.provinces.map(province => province.id));
  const troops = new Set(content.troopTypes.map(troop => troop.id));
  const factionId = rule((value): value is string =>
    typeof value === 'string' && factionIds.has(value) && starting.has(value), '勢力不存在');
  const provinceId = rule((value): value is string =>
    typeof value === 'string' && provinces.has(value), '領國不存在');
  const optionalFaction: Rule<string> = (value, report, field) => value === '' ? '' : factionId(value, report, field);

  return record<StrategyState>({
    scenarioId: choice(scenario.id),
    turn: positiveInteger,
    phase: choice('player-actions', 'choosing-defenders', 'battle', 'finished'),
    actionPoints: nonnegativeInteger,
    randomState: rule((value): value is number => Number.isSafeInteger(value), '亂數狀態必須是整數'),
    factions: arrayOf(record({
      factionId, power: nonnegativeInteger, gold: nonnegativeInteger, isDefeated: boolean,
    })),
    provinces: arrayOf(record({ provinceId, factionId })),
    officers: arrayOf(record({
      officerId: identifier, name: text, isAnonymous: boolean, factionId: optionalFaction,
      originalFactionId: optionalFaction, status: choice('serving', 'captive', 'absent'),
      troopTypeId: rule((value): value is string => typeof value === 'string' && troops.has(value), '兵種不存在'),
      abilities: record({ attack: score, defense: score, intellect: score, speed: score }),
      strategy: record({ exploration: score, negotiation: score, construction: score }),
      growthAbilities: arrayOf(growthAbility),
      level: positiveInteger, experience: nonnegativeInteger, troops: nonnegativeInteger,
      troopLimit: nonnegativeInteger, hasActed: boolean, availableFromTurn: nonnegativeInteger,
    })),
    finishedEventIds: arrayOf(identifier),
    waitingEnemyFactionIds: arrayOf(factionId),
    pendingBattle: nullable(record({
      provinceId, attackerFactionId: factionId, defenderFactionId: factionId,
      attackerIds: arrayOf(identifier), defenderIds: arrayOf(identifier), playerSide: choice('attacker', 'defender'),
    })),
    outcome: nullable(record({
      result: choice('victory','defeat'), reason: choice('unified','no-provinces','time-limit'),
    })),
  });
}
