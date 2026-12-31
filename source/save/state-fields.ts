import { garrisonId } from '../rules/strategy/garrison.ts';
import type { GameContent } from '../contracts/content.ts';
import type { StrategyState } from '../contracts/strategy.ts';
import { boolean, choice, growthAbility, identifier, nonnegativeInteger, positiveInteger, score, text } from '../content/content-fields.ts';
import { arrayOf, record, rule, type Rule } from '../content/validation.ts';
import { worded, type Message } from '../content/wording.ts';

function nullable<Value>(parse: Rule<Value>): Rule<Value | null> {
  return (value, report, field) => value === null ? null : parse(value, report, field);
}

function reference(entries: { id: string }[], describe: (id: string) => Message): Rule<string> {
  const identifiers = new Set(entries.map(entry => entry.id));
  return (value, report, field) => {
    if (typeof value === 'string' && identifiers.has(value)) return value;
    report(field, describe(String(value)));
    return undefined;
  };
}

export function stateFields(content: GameContent): Rule<StrategyState> {
  const scenario = content.campaign!.scenario;
  const starting = new Set(scenario.startingFactions.map(faction => faction.factionId));
  const factionId = reference(content.factions.filter(faction => starting.has(faction.id)), id => `勢力「${id}」不存在`);
  const provinceId = reference(scenario.provinces, id => worded('save-missing-land', { id }));
  const optionalProvince: Rule<string> = (value, report, field) => value === '' ? '' : provinceId(value, report, field);
  const optionalFaction: Rule<string> = (value, report, field) => value === '' ? '' : factionId(value, report, field);

  const adventure = content.adventure;
  const items = adventure?.items ?? [];
  const dungeonId = reference(adventure?.dungeons ?? [], id => worded('save-missing-dungeon', { id }));
  const pictureId = reference(adventure?.pictures ?? [], id => `圖片「${id}」不存在`);
  const skillId = reference(adventure?.personalSkills ?? [], id => `個人技能「${id}」不存在`);
  const single = reference(items.filter(item => item.category === 'equipment'), id => `單體裝備「${id}」不存在`);
  const special = reference(items.filter(item => item.category === 'army-equipment' || item.category === 'permit'), id => `特殊裝備「${id}」不存在`);
  const remnants = arrayOf(record({ officerId: identifier, troops: positiveInteger }));
  const teams = arrayOf(record({ officerIds: arrayOf(identifier), isDefeated: boolean }));
  const parse = record<StrategyState>({
    inventory: arrayOf(record({ itemId: reference(items, id => `道具「${id}」不存在`), count: positiveInteger })),
    discoveryProgress: arrayOf(record({ provinceId, foundCount: nonnegativeInteger })),
    knownDungeonIds: arrayOf(dungeonId), clearedDungeonIds: arrayOf(dungeonId),
    pendingDungeon: nullable(record({ dungeonId, officerIds: arrayOf(identifier) })),
    unlockedPictureIds: arrayOf(pictureId),
    storyChoices: arrayOf(record({ eventId: identifier, choiceId: identifier })),
    scenarioId: choice(scenario.id),
    turn: positiveInteger,
    phase: choice('player-actions', 'choosing-defenders', 'choosing-team', 'battle', 'choosing-retreat', 'dungeon', 'finished'),
    actionPoints: nonnegativeInteger,
    randomState: rule((value): value is number => Number.isSafeInteger(value), '亂數狀態必須是整數'),
    factions: arrayOf(record({
      factionId, power: nonnegativeInteger, gold: nonnegativeInteger, isDefeated: boolean,
      capitalProvinceId: optionalProvince,
    })),
    scoutedProvinces: arrayOf(record({ provinceId, untilTurn: positiveInteger })),
    provinces: arrayOf(record({ provinceId, factionId, reserves: nonnegativeInteger })),
    officers: arrayOf(record({
      familiarity: nonnegativeInteger, lastInteractionTurn: nonnegativeInteger, abilityItemUses: nonnegativeInteger,
      learnedSkillIds: arrayOf(skillId),
      equipment: record({ singleItemId: nullable(single), specialItemId: nullable(special), isPermitEnabled: boolean }),
      officerId: identifier, name: text, isAnonymous: boolean, factionId: optionalFaction,
      originalFactionId: optionalFaction, status: choice('serving', 'captive', 'absent', 'free'),
      locationProvinceId: optionalProvince, destinationProvinceId: optionalProvince,
      isRoaming: boolean,
      troopTypeId: reference(content.troopTypes, id => `兵種「${id}」不存在`),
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
      attackerTeams: teams, defenderTeams: teams, remnants, round: positiveInteger, militia: nonnegativeInteger,
    })),
    siegesThisTurn: nonnegativeInteger,
    pendingRetreat: nullable(record({ provinceId, officerIds: arrayOf(identifier), remnants })),
    outcome: nullable(record({
      result: choice('victory','defeat'), reason: choice('unified', 'goal-reached', 'no-provinces', 'time-limit', 'officer-captured'),
    })),
  });
  return (value, report, field) => {
    const state = parse(value, report, field);
    if (!state) return undefined;
    const problem = invalidAdventureField(state, content) ?? invalidSiegeField(state, content);
    if (!problem) return state;
    report(field + '.' + problem, '數值、引用或重複項目不合法');
    return undefined;
  };
}

function invalidAdventureField(state: StrategyState, content: GameContent) {
  const adventure = content.adventure;
  const items = adventure?.items ?? [];
  const maximumUses = Math.max(0, ...items.map(item => item.effect.kind === 'raise-ability' ? item.effect.usesPerOfficer : 0));
  for (const entry of state.officers) {
    if (entry.status === 'free') {
      if (!entry.locationProvinceId || entry.factionId || entry.originalFactionId) return 'officers.locationProvinceId';
    } else if (entry.isRoaming || entry.status !== 'serving' && entry.locationProvinceId) return 'officers.locationProvinceId';
    if (entry.destinationProvinceId && entry.status !== 'serving') return 'officers.destinationProvinceId';
    if (entry.familiarity > (adventure?.settings.maximumFamiliarity ?? 0)) return 'officers.familiarity';
    if (entry.lastInteractionTurn > state.turn) return 'officers.lastInteractionTurn';
    if (entry.abilityItemUses > maximumUses) return 'officers.abilityItemUses';
    if ((entry.isAnonymous && entry.learnedSkillIds.length) ||
        new Set(entry.learnedSkillIds).size !== entry.learnedSkillIds.length) return 'officers.learnedSkillIds';
    const effect = items.find(item => item.id === entry.equipment.specialItemId)?.effect;
    if (effect?.kind === 'battle-permit' && effect.troopTypeId !== entry.troopTypeId) return 'officers.equipment';
  }
  const repeated = (values: string[]) => values.length !== new Set(values).size;
  if (repeated(state.scoutedProvinces.map(entry => entry.provinceId))) return 'scoutedProvinces';
  if (repeated(state.inventory.map(entry => entry.itemId))) return 'inventory';
  if (repeated(state.knownDungeonIds)) return 'knownDungeonIds';
  if (repeated(state.clearedDungeonIds) || state.clearedDungeonIds.some(id => !state.knownDungeonIds.includes(id))) return 'clearedDungeonIds';
  if (repeated(state.unlockedPictureIds)) return 'unlockedPictureIds';
  if (repeated(state.discoveryProgress.map(entry => entry.provinceId))) return 'discoveryProgress';
  for (const progress of state.discoveryProgress) {
    const group = adventure?.discoveries.find(entry => entry.provinceId === progress.provinceId);
    if (!group || progress.foundCount > group.discoveries.length) return 'discoveryProgress';
  }
  if (repeated(state.storyChoices.map(entry => entry.eventId))) return 'storyChoices';
  for (const choice of state.storyChoices) {
    const event = content.campaign!.events.find(entry => entry.id === choice.eventId);
    if (!event || !state.finishedEventIds.includes(event.id) || !event.results.some(result =>
      result.kind === 'offer-choice' && result.choices.some(option => option.id === choice.choiceId))) return 'storyChoices';
  }
  const pending = state.pendingDungeon;
  if ((state.phase === 'dungeon') !== Boolean(pending)) return 'pendingDungeon';
  if (pending) {
    const player = content.campaign!.scenario.playerFactionId;
    const dungeon = adventure?.dungeons.find(entry => entry.id === pending.dungeonId);
    if (!state.knownDungeonIds.includes(pending.dungeonId) ||
        !state.provinces.some(entry => entry.provinceId === dungeon?.provinceId && entry.factionId === player) ||
        !pending.officerIds.length || pending.officerIds.length > 3 || repeated(pending.officerIds) ||
        pending.officerIds.some(id => !state.officers.some(entry => entry.officerId === id &&
          entry.factionId === player && entry.status === 'serving'))) return 'pendingDungeon';
  }
}

function invalidSiegeField(state: StrategyState, content: GameContent) {
  const { pendingBattle, pendingRetreat, phase, officers } = state;
  const isFighting = phase === 'choosing-defenders' || phase === 'choosing-team' || phase === 'battle';
  if (isFighting !== Boolean(pendingBattle)) return 'pendingBattle';
  if ((phase === 'choosing-retreat') !== Boolean(pendingRetreat)) return 'pendingRetreat';
  const isKnown = (id: string) => officers.some(entry => entry.officerId === id);
  if (pendingRetreat && ![...pendingRetreat.officerIds, ...pendingRetreat.remnants.map(entry => entry.officerId)].every(isKnown)) return 'pendingRetreat';
  if (!pendingBattle) return undefined;
  const { attackerTeams, defenderTeams, attackerIds, defenderIds, remnants } = pendingBattle;
  const isTeamInvalid = ({ officerIds }: { officerIds: string[] }) =>
    !officerIds.length || officerIds.length > content.battleSettings.maximumUnitsPerSide;
  const members = [...attackerTeams, ...defenderTeams].flatMap(team => team.officerIds);
  if ([...attackerTeams, ...defenderTeams].some(isTeamInvalid) || new Set(members).size !== members.length) return 'pendingBattle';
  if (!attackerTeams.length || phase !== 'choosing-defenders' && !defenderTeams.length) return 'pendingBattle';
  if (phase === 'battle' && (!attackerIds.length || !defenderIds.length)) return 'pendingBattle';
  if ([...attackerIds, ...defenderIds].some(id => !members.includes(id))) return 'pendingBattle';
  if (![...members, ...remnants.map(entry => entry.officerId)].every(id => id === garrisonId || isKnown(id))) return 'pendingBattle';
  return undefined;
}
