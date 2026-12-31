import { effectKinds } from './effect-kinds.ts';
import type { BattleSettings, Character, Faction, GameContent, TroopType } from '../contracts/content.ts';
import { arrayOf, record, rule } from './validation.ts';
import { contentFormatVersion } from './format-version.ts';
import { worded } from './wording.ts';

const identifier = rule((value): value is string => typeof value === 'string' && /^[a-z0-9-]+$/.test(value),
  '代號只能使用小寫英文、數字和連字號');
const text = rule((value): value is string => typeof value === 'string' && value.trim().length > 0, '必須是非空白文字');
const boolean = rule((value): value is boolean => typeof value === 'boolean', '必須是布林值');
const positiveInteger = rule((value): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0,
  '必須是正整數');
const nonnegativeInteger = rule((value): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0,
  '必須是零以上的整數');
const score = rule((value): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 9,
  '能力必須是 0 到 9 的整數');
const share = rule((value): value is number => typeof value === 'number' && value >= 0 && value <= 1,
  '比例必須介於 0 和 1 之間');
export const multiplier = rule((value): value is number => typeof value === 'number' && value > 0 && value <= 10,
  '倍率必須大於 0 且不超過 10');

function choice<const Value extends string>(...values: Value[]) {
  return rule((value): value is Value => values.some(option => option === value), `必須是以下其中一種：${values.join('、')}`);
}

export const manifest = record<Pick<GameContent, 'id' | 'name' | 'formatVersion' | 'revision'> & { usesAdventure: boolean; scenarios: string[] }>({
  id: identifier,
  name: text,
  formatVersion: rule((value): value is number => value === contentFormatVersion,
    `只支援格式版本 ${contentFormatVersion}`),
  revision: (value, report, field) => value === undefined ? 1 : positiveInteger(value, report, field),
  usesAdventure: (value, report, field) => value === undefined ? true : boolean(value, report, field),
  scenarios: (value, report, field) => value === undefined ? [] : arrayOf(identifier, true)(value, report, field) ?? [],
});

export const settings = record<BattleSettings>({
  abilityBonusPerPoint: share,
  damageScale: multiplier,
  defenseWeight: multiplier,
  randomMinimum: multiplier,
  randomMaximum: multiplier,
  advantageMultiplier: multiplier,
  counterMultiplier: multiplier,
  missChance: share,
  criticalChance: share,
  criticalMultiplier: multiplier,
  waitReductionPerSpeed: nonnegativeInteger,
  actionsPerUnit: positiveInteger,
  maximumUnitsPerSide: positiveInteger,
  columnsPerRow: positiveInteger,
});

const hexColor = rule((value): value is string => typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value),
  '顏色必須是六碼十六進位色碼，例如 #b8860b');

export const faction = record<Faction>({ id: identifier, name: text, color: hexColor });

export const troopType = record<TroopType>({
  id: identifier,
  name: text,
  attack: positiveInteger,
  defense: nonnegativeInteger,
  baseWait: positiveInteger,
  attackReach: choice('front', 'all'),
  attackAbility: choice('attack', 'intellect'),
  attackEffect: choice(...effectKinds),
  ignoredDefenseShare: share,
  canCounter: boolean,
  provokesCounter: boolean,
  strongAgainst: rule((value): value is string => typeof value === 'string', '必須是兵種代號，沒有相剋對象時留空'),
  trait: record({
    kind: choice('guard-ally', 'charge', 'volley', 'shield-ally'),
    name: text,
    description: text,
    cooldown: nonnegativeInteger,
    damageMultiplier: multiplier,
    effect: choice(...effectKinds),
  }),
});

const growthAbility = choice('attack', 'defense', 'intellect', 'speed');

export const imagePath = rule((value): value is string => typeof value === 'string' && value.trim().length > 0 &&
    !value.startsWith('/') && !value.includes('..') && !value.includes('\\') && !value.includes(':'),
    '圖片必須是相對路徑，不可包含連續兩個點、反斜線或冒號');

export const character = record<Character>({
  id: identifier,
  name: text,
  factionId: identifier,
  troopTypeId: identifier,
  abilities: record({ attack: score, defense: score, intellect: score, speed: score }),
  strategy: record({ exploration: score, negotiation: score, construction: score }),
  growthAbilities: (value, report, field) => {
    if (!Array.isArray(value) || value.length === 0) {
      report(field, '必須是至少有一項能力的陣列');
      return undefined;
    }
    const abilities = value.map((entry, index) => growthAbility(entry, report, `${field}.${index + 1}`));
    return abilities.every(entry => entry !== undefined) ? abilities : undefined;
  },
  personalSkills(value, report, field) {
    const parse = record({ personalSkillId: identifier, familiarity: nonnegativeInteger });
    if (Array.isArray(value) && value.length > 3) {
      report(field, '最多三個個人技能，已略過多餘技能');
      value = value.slice(0, 3);
    }
    return arrayOf(parse, true)(value, report, field) ?? [];
  },
  leadership: rule((value): value is number => typeof value === 'number' && Number.isInteger(value) &&
    value >= 1 && value <= 10, worded('check-leadership-range')),
  portrait: imagePath,
});

export { identifier, text, boolean, positiveInteger, nonnegativeInteger, score, share, choice, growthAbility };
