import { effectKinds } from './effect-kinds.ts';
import type { AdventureSettings, Discovery, DungeonRoom, Item, ItemEffect, PersonalSkill } from '../contracts/adventure.ts';
import type { AbilityScores } from '../contracts/content.ts';
import { boolean, choice, growthAbility, identifier, imagePath, multiplier, nonnegativeInteger, positiveInteger, score, share, text } from './content-fields.ts';
import { arrayOf, isRecord, record, rule, type Rule } from './validation.ts';
import type { Message } from './wording.ts';

export const adventureSettings = record<AdventureSettings>({
  explorationBaseChance: share, explorationChancePerAbility: share,
  explorationFailureGold: nonnegativeInteger, explorationExhaustedGold: nonnegativeInteger,
  dungeonStrengthPerExperience: positiveInteger,
  dungeonFamiliarity: nonnegativeInteger, delegationRetreatHealthShare: share,
  interactionFamiliarity: nonnegativeInteger, victoryFamiliarity: nonnegativeInteger, maximumFamiliarity: positiveInteger,
  acquaintanceFamiliarity: positiveInteger, trustFamiliarity: positiveInteger, bondFamiliarity: positiveInteger,
  permitMinimumTroops: nonnegativeInteger, permitEnemyLossShare: share, permitOwnLossShare: share,
  permitExperience: nonnegativeInteger, duelBaseHealth: positiveInteger, duelHealthPerLevel: nonnegativeInteger,
  duelBaseAttack: positiveInteger, duelAttackPerLevel: nonnegativeInteger, duelAttackPerAbility: nonnegativeInteger,
  duelBaseDefense: nonnegativeInteger, duelBaseWait: positiveInteger, duelWaitPerSpeed: nonnegativeInteger,
  duelDefenseWeight: multiplier, duelRandomMinimum: multiplier, duelRandomMaximum: multiplier,
  duelDefendShare: share, duelMissChance: share, duelCriticalChance: share, duelCriticalMultiplier: multiplier,
});

export function reference(entries: { id: string }[], message: Message) {
  return rule((value): value is string => entries.some(entry => entry.id === value), message);
}

export function bounded<Value>(parse: Rule<Value>, maximum = Infinity): Rule<Value[]> {
  return (value, report, field) => {
    const entries = arrayOf(parse)(value, report, field);
    if (!entries || entries.length && entries.length <= maximum) return entries;
    report(field, maximum === Infinity ? '至少需要一筆' : '需要一至' + maximum + '筆');
    return undefined;
  };
}

const abilities: Rule<Partial<AbilityScores>> = (value, report, field) => {
  if (!isRecord(value) || !Object.keys(value).length) {
    report(field, '請指定加成能力');
    return undefined;
  }
  const result: Partial<AbilityScores> = {};
  for (const [name, amount] of Object.entries(value)) {
    const ability = growthAbility(name, report, field);
    const increase = positiveInteger(amount, report, field + '.' + name);
    if (!ability || !increase) return undefined;
    result[ability] = increase;
  }
  return result;
};

const price: Rule<number | null> = (value, report, field) => value === null ? null : positiveInteger(value, report, field);

export function itemFields(troops: Set<string>): Rule<Item> {
  const categories = {
    currency: 'special', 'heal-in-duel': 'consumable', 'fill-troops': 'consumable',
    'raise-ability': 'consumable', 'raise-all-familiarity': 'consumable', 'equip-abilities': 'equipment',
    'army-bonus': 'army-equipment', 'battle-permit': 'permit',
  } as const;
  const effect: Rule<ItemEffect> = (value, report, field) => {
    const kind = isRecord(value) && value.kind;
    switch (kind) {
      case 'currency':
      case 'fill-troops': return record({ kind: choice(kind) })(value, report, field);
      case 'heal-in-duel': return record({ kind: choice(kind), share })(value, report, field);
      case 'raise-ability': return record({ kind: choice(kind), amount: positiveInteger, usesPerOfficer: positiveInteger })(value, report, field);
      case 'raise-all-familiarity': return record({ kind: choice(kind), amount: positiveInteger })(value, report, field);
      case 'equip-abilities': return record({ kind: choice(kind), abilities, isPermanent: boolean })(value, report, field);
      case 'army-bonus': return record({ kind: choice(kind), bonus: choice('experience','income'), share })(value, report, field);
      case 'battle-permit': return record({ kind: choice(kind), troopTypeId: rule((entry): entry is string =>
        typeof entry === 'string' && troops.has(entry), '兵種不存在') })(value, report, field);
      default: report(field, '道具效果不存在');
    }
  };
  const parse = record<Item>({ id: identifier, name: text, description: text, icon: imagePath, effect,
    category: choice(...Object.values(categories)), goldPrice: price, spiritStonePrice: price });
  return (value, report, field) => {
    const item = parse(value, report, field);
    if (!item || item.category === categories[item.effect.kind]) return item;
    report('category', '道具類別與效果不符');
    return undefined;
  };
}

export const personalSkill: Rule<PersonalSkill> = (value, report, field) => record<PersonalSkill>({
  id: identifier, name: text, description: text, kind: choice('strike-one','strike-all','heal-one','protect-all'),
  power: isRecord(value) && (value.kind === 'heal-one' || value.kind === 'protect-all') ? share : multiplier,
  cooldown: nonnegativeInteger,
  effect: choice(...effectKinds),
})(value, report, field);

export const picture = record({ id: identifier, name: text, description: text, image: imagePath });

export function enemyFields(personalSkillId: Rule<string>) {
  return record({ id: identifier, name: text, portrait: imagePath, personalSkillId,
    health: positiveInteger, attack: positiveInteger, defense: nonnegativeInteger, speed: score });
}

export function dungeonFields(provinceId: Rule<string>, enemyId: Rule<string>, itemId: Rule<string>) {
  const loot = arrayOf(record({ itemId, count: positiveInteger, chance: share }));
  const room: Rule<DungeonRoom> = (value, report, field) => {
    const kind = isRecord(value) && value.kind;
    switch (kind) {
      case 'duel':
      case 'boss': return record({ kind: choice(kind), name: text, enemyIds: bounded(enemyId), loot })(value, report, field);
      case 'treasure': return record({ kind: choice(kind), name: text, loot })(value, report, field);
      case 'rest': return record({ kind: choice(kind), name: text, healShare: share })(value, report, field);
      default: report(field, '房間類型不存在');
    }
  };
  return record({ id: identifier, name: text, description: text, provinceId, background: imagePath,
    floors: bounded(record({ rooms: bounded(room, 3) })) });
}

export function discoveryFields(provinceId: Rule<string>, dungeonId: Rule<string>, itemId: Rule<string>) {
  const discovery: Rule<Discovery> = (value, report, field) => {
    const kind = isRecord(value) && value.kind;
    switch (kind) {
      case 'dungeon': return record({ kind: choice(kind), dungeonId })(value, report, field);
      case 'item': return record({ kind: choice(kind), itemId, count: positiveInteger })(value, report, field);
      case 'gold': return record({ kind: choice(kind), amount: positiveInteger })(value, report, field);
      default: report(field, '發現類型不存在');
    }
  };
  return record({ provinceId, discoveries: arrayOf(discovery, true) });
}
