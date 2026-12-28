import type { ItemCategory, ItemEffect, PersonalSkill } from '../contracts/adventure.ts';
import type { AbilityName, AttackReach, TraitKind } from '../contracts/content.ts';
import type { EditableFile, ReadableFile } from '../contracts/editor.ts';

export type EditorTab = 'characters' | 'values';

export type ValueSectionDefinition = {
  file: EditableFile;
  label: string;
  description: string;
  isCollection: boolean;
};

export type SettingFieldKind = 'integer' | 'decimal' | 'percent';

export type SettingFieldDefinition = {
  path: string;
  label: string;
  unit: string;
  description: string;
  rangeText: string;
  kind: SettingFieldKind;
  minimum: number;
  maximum?: number;
  step: number;
};

export const editableFiles: readonly EditableFile[] = [
  'characters.json',
  'factions.json',
  'troop-types.json',
  'battle-settings.json',
  'strategy-settings.json',
  'adventure-settings.json',
  'items.json',
  'personal-skills.json',
  'duel-enemies.json',
];

export const collectionFiles: ReadonlySet<EditableFile> = new Set([
  'characters.json',
  'factions.json',
  'troop-types.json',
  'items.json',
  'personal-skills.json',
  'duel-enemies.json',
]);

export const valueSections: readonly ValueSectionDefinition[] = [
  {
    file: 'troop-types.json',
    label: '兵種與相剋',
    description: '管理各兵種的基礎數值、相剋循環與特性規則。',
    isCollection: true,
  },
  {
    file: 'battle-settings.json',
    label: '合戰',
    description: '調整合戰傷害公式、命中與爆擊機率、行動與編隊規則。',
    isCollection: false,
  },
  {
    file: 'strategy-settings.json',
    label: '戰略與經濟',
    description: '調整行動點、國力收入、養兵負擔、尋才、補兵建設費用、俘虜與升級設定。',
    isCollection: false,
  },
  {
    file: 'adventure-settings.json',
    label: '個人戰與探索',
    description: '調整探索成功率、熟悉度、作戰許可證與個人戰公式。',
    isCollection: false,
  },
  {
    file: 'items.json',
    label: '道具',
    description: '管理消耗品、裝備、全軍加成、作戰許可證與商店價格。',
    isCollection: true,
  },
  {
    file: 'personal-skills.json',
    label: '個人技能',
    description: '設定個人戰中武將與敵人使用的技能類型、威力與冷卻。',
    isCollection: true,
  },
  {
    file: 'duel-enemies.json',
    label: '迷宮敵人',
    description: '設定迷宮中登場敵人的體力、攻防速度、技能與立繪。',
    isCollection: true,
  },
  {
    file: 'factions.json',
    label: '勢力',
    description: '設定各勢力的名稱與代表色。',
    isCollection: true,
  },
];

export const fileLabels: Record<ReadableFile, string> = {
  'characters.json': '武將',
  'factions.json': '勢力',
  'troop-types.json': '兵種與相剋',
  'battle-settings.json': '合戰數值',
  'strategy-settings.json': '戰略與經濟數值',
  'adventure-settings.json': '個人戰與探索數值',
  'items.json': '道具',
  'personal-skills.json': '個人技能',
  'duel-enemies.json': '迷宮敵人',
  'scenario.json': '勢力配置',
  'story-events.json': '劇情事件',
  'dungeons.json': '迷宮',
  'discoveries.json': '領國探索',
  'pictures.json': '獎勵圖片',
};

export const abilityOrder: readonly AbilityName[] = ['attack', 'defense', 'intellect', 'speed'];

export const abilityLabels: Record<AbilityName, string> = {
  attack: '攻擊',
  defense: '防禦',
  intellect: '知力',
  speed: '速度',
};

export const strategyLabels: Record<'exploration' | 'negotiation' | 'construction', string> = {
  exploration: '探索',
  negotiation: '交涉',
  construction: '建設',
};

export const attackReachLabels: Record<AttackReach, string> = {
  front: '前排',
  all: '全部',
};

export const attackAbilityLabels: Record<'attack' | 'intellect', string> = {
  attack: '攻擊',
  intellect: '知力',
};

export const traitKindLabels: Record<TraitKind, string> = {
  'guard-ally': '護衛友軍',
  charge: '突擊全場',
  volley: '齊射攻擊',
  'shield-ally': '式神護盾',
};

export const personalSkillKindLabels: Record<PersonalSkill['kind'], string> = {
  'strike-one': '單體攻擊',
  'strike-all': '全體攻擊',
  'heal-one': '單體治療',
  'protect-all': '全體護盾',
};

export const itemCategoryMetadata: Record<
  ItemCategory,
  { label: string; colorClass: string }
> = {
  special: { label: '特殊', colorClass: 'item-category-special' },
  consumable: { label: '消耗', colorClass: 'item-category-consumable' },
  equipment: { label: '單體裝備', colorClass: 'item-category-equipment' },
  'army-equipment': { label: '全體裝備', colorClass: 'item-category-army-equipment' },
  permit: { label: '作戰許可證', colorClass: 'item-category-permit' },
};

export const itemEffectKindLabels: Record<ItemEffect['kind'], string> = {
  currency: '特殊貨幣',
  'heal-in-duel': '個人戰恢復體力',
  'fill-troops': '補滿武將兵力',
  'raise-ability': '提升單項能力',
  'raise-all-familiarity': '提升全員熟悉度',
  'equip-abilities': '單體能力裝備',
  'army-bonus': '全軍加成裝備',
  'battle-permit': '作戰許可證',
};

export const itemEffectCategoryMap: Record<ItemEffect['kind'], ItemCategory> = {
  currency: 'special',
  'heal-in-duel': 'consumable',
  'fill-troops': 'consumable',
  'raise-ability': 'consumable',
  'raise-all-familiarity': 'consumable',
  'equip-abilities': 'equipment',
  'army-bonus': 'army-equipment',
  'battle-permit': 'permit',
};

export const armyBonusLabels: Record<'experience' | 'income', string> = {
  experience: '獲得經驗',
  income: '每回合收入',
};

export const battleSettingFields: readonly SettingFieldDefinition[] = [
  {
    path: 'abilityBonusPerPoint',
    label: '每點能力加成比例',
    unit: '%',
    description: '武將每 1 點對應能力對兵種基礎攻防的加成幅度。',
    rangeText: '0% 至 100%',
    kind: 'percent',
    minimum: 0,
    maximum: 100,
    step: 1,
  },
  {
    path: 'damageScale',
    label: '基礎傷害係數',
    unit: '倍',
    description: '合戰傷害公式中的整體縮放倍數。',
    rangeText: '大於 0 至 10',
    kind: 'decimal',
    minimum: 0.01,
    maximum: 10,
    step: 0.05,
  },
  {
    path: 'defenseWeight',
    label: '防禦減傷權重',
    unit: '倍',
    description: '防禦值在減傷公式中的加權倍數，越大防禦越有效。',
    rangeText: '大於 0 至 10',
    kind: 'decimal',
    minimum: 0.05,
    maximum: 10,
    step: 0.1,
  },
  {
    path: 'randomMinimum',
    label: '傷害亂數下限',
    unit: '倍',
    description: '每次合戰攻擊亂數波動的最低倍率。',
    rangeText: '大於 0 至 10（不可大於上限）',
    kind: 'decimal',
    minimum: 0.05,
    maximum: 10,
    step: 0.05,
  },
  {
    path: 'randomMaximum',
    label: '傷害亂數上限',
    unit: '倍',
    description: '每次合戰攻擊亂數波動的最高倍率。',
    rangeText: '大於 0 至 10（不可小於下限）',
    kind: 'decimal',
    minimum: 0.05,
    maximum: 10,
    step: 0.05,
  },
  {
    path: 'advantageMultiplier',
    label: '兵種相剋倍率',
    unit: '倍',
    description: '攻擊被自己剋制的兵種時套用的傷害倍率。',
    rangeText: '大於 0 至 10',
    kind: 'decimal',
    minimum: 0.05,
    maximum: 10,
    step: 0.05,
  },
  {
    path: 'counterMultiplier',
    label: '反擊傷害倍率',
    unit: '倍',
    description: '存活部隊反擊近戰攻擊時造成的傷害倍率。',
    rangeText: '大於 0 至 10',
    kind: 'decimal',
    minimum: 0.05,
    maximum: 10,
    step: 0.05,
  },
  {
    path: 'missChance',
    label: '落空機率',
    unit: '%',
    description: '合戰攻擊與反擊完全落空而不造成傷害的機率。',
    rangeText: '0% 至 100%（與爆擊相加不超過 100%）',
    kind: 'percent',
    minimum: 0,
    maximum: 100,
    step: 1,
  },
  {
    path: 'criticalChance',
    label: '爆擊機率',
    unit: '%',
    description: '合戰攻擊與反擊觸發爆擊的機率。',
    rangeText: '0% 至 100%（與落空相加不超過 100%）',
    kind: 'percent',
    minimum: 0,
    maximum: 100,
    step: 1,
  },
  {
    path: 'criticalMultiplier',
    label: '爆擊傷害倍率',
    unit: '倍',
    description: '觸發爆擊時額外乘上的傷害倍率。',
    rangeText: '大於 0 至 10',
    kind: 'decimal',
    minimum: 0.05,
    maximum: 10,
    step: 0.1,
  },
  {
    path: 'waitReductionPerSpeed',
    label: '每點速度減少待機',
    unit: '刻度',
    description: '武將每 1 點速度可從基本待機扣除的待機刻度。',
    rangeText: '0 以上整數',
    kind: 'integer',
    minimum: 0,
    step: 1,
  },
  {
    path: 'actionsPerUnit',
    label: '每支部隊行動次數',
    unit: '次',
    description: '單場戰鬥中每支部隊最多可執行的行動次數。',
    rangeText: '1 以上整數',
    kind: 'integer',
    minimum: 1,
    step: 1,
  },
  {
    path: 'maximumUnitsPerSide',
    label: '單方最多出戰部隊',
    unit: '隊',
    description: '進攻方或防守方在一場合戰中可派出的部隊上限。',
    rangeText: '1 以上整數',
    kind: 'integer',
    minimum: 1,
    step: 1,
  },
  {
    path: 'columnsPerRow',
    label: '每排格數',
    unit: '格',
    description: '前排與後排各自擁有的部隊部署格數。',
    rangeText: '1 以上整數',
    kind: 'integer',
    minimum: 1,
    step: 1,
  },
];

export const strategySettingFields: readonly SettingFieldDefinition[] = [
  {
    path: 'actionPointsPerTurn',
    label: '每回合行動點數',
    unit: '點',
    description: '玩家每個回合可自由支配的行動次數。',
    rangeText: '1 以上整數',
    kind: 'integer',
    minimum: 1,
    step: 1,
  },
  {
    path: 'finalTurn',
    label: '回合上限',
    unit: '回合',
    description: '超過此回合仍未統一領國時判定戰役失敗。',
    rangeText: '1 以上整數',
    kind: 'integer',
    minimum: 1,
    step: 1,
  },
  {
    path: 'goldPerPower',
    label: '每點國力收入',
    unit: '金',
    description: '回合開始時每 1 點國力產生的基礎金錢收入。',
    rangeText: '1 以上整數',
    kind: 'integer',
    minimum: 1,
    step: 1,
  },
  {
    path: 'powerPerProvince',
    label: '領國增減國力',
    unit: '點',
    description: '佔領或失去一個領國時增減的勢力國力。',
    rangeText: '0 以上整數',
    kind: 'integer',
    minimum: 0,
    step: 1,
  },
  {
    path: 'costAbilityDivisor',
    label: '能力養兵負擔除數',
    unit: '點',
    description: '計算武將養兵負擔時四項能力總和所除的數值。',
    rangeText: '1 以上整數',
    kind: 'integer',
    minimum: 1,
    step: 1,
  },
  {
    path: 'costTroopDivisor',
    label: '兵力養兵負擔除數',
    unit: '人',
    description: '計算武將養兵負擔時兵力上限所除的數值。',
    rangeText: '1 以上整數',
    kind: 'integer',
    minimum: 1,
    step: 50,
  },
  {
    path: 'incomeLossPerExcessCost',
    label: '超額養兵負擔每點減收比例',
    unit: '%',
    description: '養兵負擔超過國力時，每超過 1 點所減少的回合收入比例。',
    rangeText: '0% 至 100%',
    kind: 'percent',
    minimum: 0,
    maximum: 100,
    step: 1,
  },
  {
    path: 'minimumIncomeShare',
    label: '養兵負擔超額最低收入比例',
    unit: '%',
    description: '養兵負擔大幅超過國力時，回合收入仍會保留的最低比例。',
    rangeText: '0% 至 100%',
    kind: 'percent',
    minimum: 0,
    maximum: 100,
    step: 5,
  },
  {
    path: 'replenishTroopsPerPurchase',
    label: '每次補兵人數',
    unit: '人',
    description: '執行一次基本單位補兵所補充的士兵人數。',
    rangeText: '1 以上整數',
    kind: 'integer',
    minimum: 1,
    step: 5,
  },
  {
    path: 'replenishGoldPerPurchase',
    label: '每次補兵費用',
    unit: '金',
    description: '每補充一個基本單位士兵所需的金錢。',
    rangeText: '0 以上整數',
    kind: 'integer',
    minimum: 0,
    step: 1,
  },
  {
    path: 'constructionGold',
    label: '建設費用',
    unit: '金',
    description: '執行一次內政建設所需花費的金錢。',
    rangeText: '0 以上整數',
    kind: 'integer',
    minimum: 0,
    step: 10,
  },
  {
    path: 'constructionBasePower',
    label: '建設基礎國力',
    unit: '點',
    description: '每次建設固定提升的基礎國力數值。',
    rangeText: '0 以上整數',
    kind: 'integer',
    minimum: 0,
    step: 1,
  },
  {
    path: 'constructionAbilityDivisor',
    label: '建設能力除數',
    unit: '點',
    description: '建設能力除以本數值後無條件捨去作為額外國力。',
    rangeText: '1 以上整數',
    kind: 'integer',
    minimum: 1,
    step: 1,
  },
  {
    path: 'persuasionGold',
    label: '勸誘基礎費用',
    unit: '金',
    description: '勸誘俘虜加入勢力時的基礎花費金額。',
    rangeText: '0 以上整數',
    kind: 'integer',
    minimum: 0,
    step: 10,
  },
  {
    path: 'persuasionDiscountPerNegotiation',
    label: '每點交涉勸誘減免',
    unit: '金',
    description: '指派武將每 1 點交涉能力可減少的勸誘金錢。',
    rangeText: '0 以上整數',
    kind: 'integer',
    minimum: 0,
    step: 1,
  },
  {
    path: 'recruitTroopShare',
    label: '加入起始兵力比例',
    unit: '%',
    description: '俘虜被勸誘或尋才登用加入時初始攜帶兵力佔兵力上限的比例。',
    rangeText: '0% 至 100%',
    kind: 'percent',
    minimum: 0,
    maximum: 100,
    step: 5,
  },
  {
    path: 'talentBaseChance',
    label: '尋才基礎登用機率',
    unit: '%',
    description: '未計入武將交涉能力前的尋才基礎登用成功機率。',
    rangeText: '0% 至 100%',
    kind: 'percent',
    minimum: 0,
    maximum: 100,
    step: 1,
  },
  {
    path: 'talentChancePerNegotiation',
    label: '每點交涉尋才機率加成',
    unit: '%',
    description: '執行尋才的武將每 1 點交涉能力額外增加的登用機率。',
    rangeText: '0% 至 100%',
    kind: 'percent',
    minimum: 0,
    maximum: 100,
    step: 1,
  },
  {
    path: 'roamingMoveChance',
    label: '流動人才每回合移動機率',
    unit: '%',
    description: '每次進入新回合時，每名流動人才移動到隨機相鄰領國的機率。',
    rangeText: '0% 至 100%',
    kind: 'percent',
    minimum: 0,
    maximum: 100,
    step: 5,
  },
  {
    path: 'captureChance',
    label: '擊潰俘虜機率',
    unit: '%',
    description: '合戰獲勝後將被擊潰的具名敵將收為俘虜的機率。',
    rangeText: '0% 至 100%',
    kind: 'percent',
    minimum: 0,
    maximum: 100,
    step: 5,
  },
  {
    path: 'returnDelayTurns',
    label: '未俘虜歸隊延遲',
    unit: '回合',
    description: '未被俘虜的敵方具名武將返回原勢力所需的回合數。',
    rangeText: '0 以上整數',
    kind: 'integer',
    minimum: 0,
    step: 1,
  },
  {
    path: 'restTurns',
    label: '潰敗休息回合',
    unit: '回合',
    description: '我方武將部隊被擊潰後需要休養的回合數。',
    rangeText: '0 以上整數',
    kind: 'integer',
    minimum: 0,
    step: 1,
  },
  {
    path: 'sortieExperience',
    label: '出戰經驗',
    unit: '經驗',
    description: '武將參加合戰時不論勝負皆可獲得的基礎經驗。',
    rangeText: '0 以上整數',
    kind: 'integer',
    minimum: 0,
    step: 5,
  },
  {
    path: 'victoryExperience',
    label: '獲勝額外經驗',
    unit: '經驗',
    description: '合戰獲勝時參戰武將額外獲得的經驗值。',
    rangeText: '0 以上整數',
    kind: 'integer',
    minimum: 0,
    step: 5,
  },
  {
    path: 'experiencePerLevel',
    label: '每級所需經驗',
    unit: '經驗',
    description: '武將每提升 1 級所需的累積經驗值。',
    rangeText: '1 以上整數',
    kind: 'integer',
    minimum: 1,
    step: 10,
  },
  {
    path: 'maximumLevel',
    label: '武將等級上限',
    unit: '級',
    description: '武將可透過經驗與迷宮成長到的最高等級。',
    rangeText: '1 以上整數',
    kind: 'integer',
    minimum: 1,
    step: 1,
  },
  {
    path: 'troopLimitPerLevel',
    label: '每級兵力上限成長',
    unit: '人',
    description: '武將每升 1 級時永久增加的兵力上限。',
    rangeText: '0 以上整數',
    kind: 'integer',
    minimum: 0,
    step: 10,
  },
  {
    path: 'enemyAttackStrengthShare',
    label: '敵方進攻戰力門檻',
    unit: '%',
    description: '目標守軍戰力低於敵方自身戰力的此比例時發動進攻。',
    rangeText: '大於 0%',
    kind: 'percent',
    minimum: 1,
    step: 5,
  },
  {
    path: 'enemyFirstAttackTurn',
    label: '敵方首次進攻回合',
    unit: '回合',
    description: '敵對勢力開始主動發動進攻的最早回合。',
    rangeText: '1 以上整數',
    kind: 'integer',
    minimum: 1,
    step: 1,
  },
  {
    path: 'enemyConstructionPower',
    label: '敵方建設國力加成',
    unit: '點',
    description: '敵對勢力選擇內政建設時增加的國力。',
    rangeText: '0 以上整數',
    kind: 'integer',
    minimum: 0,
    step: 1,
  },
];

export const adventureSettingFields: readonly SettingFieldDefinition[] = [
  {
    path: 'explorationBaseChance',
    label: '探索基礎成功率',
    unit: '%',
    description: '未計入武將探索能力前的探索基礎成功機率。',
    rangeText: '0% 至 100%',
    kind: 'percent',
    minimum: 0,
    maximum: 100,
    step: 1,
  },
  {
    path: 'explorationChancePerAbility',
    label: '每點探索能力加成',
    unit: '%',
    description: '指派武將每 1 點探索能力額外增加的探索成功率。',
    rangeText: '0% 至 100%',
    kind: 'percent',
    minimum: 0,
    maximum: 100,
    step: 1,
  },
  {
    path: 'explorationFailureGold',
    label: '探索失敗補償金錢',
    unit: '金',
    description: '探索未成功時仍能帶回的金錢補償。',
    rangeText: '0 以上整數',
    kind: 'integer',
    minimum: 0,
    step: 10,
  },
  {
    path: 'explorationExhaustedGold',
    label: '探索完畢獎勵金錢',
    unit: '金',
    description: '該領國所有發現都已找到後，再次探索成功獲得的金錢。',
    rangeText: '0 以上整數',
    kind: 'integer',
    minimum: 0,
    step: 10,
  },
  {
    path: 'interactionFamiliarity',
    label: '互動增加熟悉度',
    unit: '點',
    description: '與武將互動一次時提升的熟悉度數值。',
    rangeText: '0 以上整數',
    kind: 'integer',
    minimum: 0,
    step: 1,
  },
  {
    path: 'victoryFamiliarity',
    label: '合戰獲勝熟悉度',
    unit: '點',
    description: '武將出戰並獲勝時額外提升的熟悉度數值。',
    rangeText: '0 以上整數',
    kind: 'integer',
    minimum: 0,
    step: 1,
  },
  {
    path: 'maximumFamiliarity',
    label: '熟悉度上限',
    unit: '點',
    description: '武將熟悉度可累積的最高數值。',
    rangeText: '1 以上整數',
    kind: 'integer',
    minimum: 1,
    step: 5,
  },
  {
    path: 'permitMinimumTroops',
    label: '許可證最低兵力門檻',
    unit: '人',
    description: '觸發作戰許可證前武將目前兵力必須超過的門檻。',
    rangeText: '0 以上整數',
    kind: 'integer',
    minimum: 0,
    step: 50,
  },
  {
    path: 'permitEnemyLossShare',
    label: '許可證敵軍兵損比例',
    unit: '%',
    description: '作戰許可證觸發時使目標敵軍損失的兵力比例。',
    rangeText: '0% 至 100%',
    kind: 'percent',
    minimum: 0,
    maximum: 100,
    step: 5,
  },
  {
    path: 'permitOwnLossShare',
    label: '許可證我軍兵損比例',
    unit: '%',
    description: '作戰許可證觸發時出擊武將自身消耗的兵力比例。',
    rangeText: '0% 至 100%',
    kind: 'percent',
    minimum: 0,
    maximum: 100,
    step: 1,
  },
  {
    path: 'permitExperience',
    label: '許可證獲得經驗',
    unit: '經驗',
    description: '觸發作戰許可證後出擊武將可獲得的經驗值。',
    rangeText: '0 以上整數',
    kind: 'integer',
    minimum: 0,
    step: 10,
  },
  {
    path: 'duelBaseHealth',
    label: '個人戰基礎體力',
    unit: '點',
    description: '個人戰體力公式中的基礎體力常數。',
    rangeText: '1 以上整數',
    kind: 'integer',
    minimum: 1,
    step: 10,
  },
  {
    path: 'duelHealthPerLevel',
    label: '個人戰每級增加體力',
    unit: '點',
    description: '武將每 1 級在個人戰中增加的體力上限。',
    rangeText: '0 以上整數',
    kind: 'integer',
    minimum: 0,
    step: 5,
  },
  {
    path: 'duelBaseAttack',
    label: '個人戰基礎攻擊',
    unit: '點',
    description: '個人戰攻擊力公式中的基礎常數。',
    rangeText: '1 以上整數',
    kind: 'integer',
    minimum: 1,
    step: 1,
  },
  {
    path: 'duelAttackPerLevel',
    label: '個人戰每級增加攻擊',
    unit: '點',
    description: '武將每 1 級在個人戰中額外增加的攻擊力。',
    rangeText: '0 以上整數',
    kind: 'integer',
    minimum: 0,
    step: 1,
  },
  {
    path: 'duelAttackPerAbility',
    label: '個人戰每點能力攻擊',
    unit: '點',
    description: '武將每 1 點攻擊或知力在個人戰中轉化的攻擊力。',
    rangeText: '0 以上整數',
    kind: 'integer',
    minimum: 0,
    step: 1,
  },
  {
    path: 'duelBaseDefense',
    label: '個人戰基礎防禦',
    unit: '點',
    description: '個人戰防禦力公式中的基礎常數。',
    rangeText: '0 以上整數',
    kind: 'integer',
    minimum: 0,
    step: 1,
  },
  {
    path: 'duelBaseWait',
    label: '個人戰基礎待機',
    unit: '刻度',
    description: '個人戰出手順序的基礎待機值（須大於 9 倍速度減免）。',
    rangeText: '1 以上整數',
    kind: 'integer',
    minimum: 1,
    step: 5,
  },
  {
    path: 'duelWaitPerSpeed',
    label: '個人戰每點速度減待機',
    unit: '刻度',
    description: '每 1 點速度在個人戰中減少的待機刻度。',
    rangeText: '0 以上整數',
    kind: 'integer',
    minimum: 0,
    step: 1,
  },
  {
    path: 'duelDefenseWeight',
    label: '個人戰防禦減傷權重',
    unit: '倍',
    description: '個人戰防禦值在傷害公式中的加權倍數。',
    rangeText: '大於 0 至 10',
    kind: 'decimal',
    minimum: 0.1,
    maximum: 10,
    step: 0.5,
  },
  {
    path: 'duelRandomMinimum',
    label: '個人戰傷害亂數下限',
    unit: '倍',
    description: '個人戰傷害浮動的最低倍率。',
    rangeText: '大於 0 至 10（不可大於上限）',
    kind: 'decimal',
    minimum: 0.05,
    maximum: 10,
    step: 0.05,
  },
  {
    path: 'duelRandomMaximum',
    label: '個人戰傷害亂數上限',
    unit: '倍',
    description: '個人戰傷害浮動的最高倍率。',
    rangeText: '大於 0 至 10（不可小於下限）',
    kind: 'decimal',
    minimum: 0.05,
    maximum: 10,
    step: 0.05,
  },
  {
    path: 'duelDefendShare',
    label: '個人戰防禦減傷比例',
    unit: '%',
    description: '選擇防禦後承受下一次攻擊時的傷害保留比例。',
    rangeText: '0% 至 100%',
    kind: 'percent',
    minimum: 0,
    maximum: 100,
    step: 5,
  },
  {
    path: 'duelMissChance',
    label: '個人戰落空機率',
    unit: '%',
    description: '個人戰普通攻擊與技能完全落空的機率。',
    rangeText: '0% 至 100%（與爆擊相加不超過 100%）',
    kind: 'percent',
    minimum: 0,
    maximum: 100,
    step: 1,
  },
  {
    path: 'duelCriticalChance',
    label: '個人戰爆擊機率',
    unit: '%',
    description: '個人戰觸發爆擊的機率。',
    rangeText: '0% 至 100%（與落空相加不超過 100%）',
    kind: 'percent',
    minimum: 0,
    maximum: 100,
    step: 1,
  },
  {
    path: 'duelCriticalMultiplier',
    label: '個人戰爆擊倍率',
    unit: '倍',
    description: '個人戰觸發爆擊時的傷害倍率。',
    rangeText: '大於 0 至 10',
    kind: 'decimal',
    minimum: 0.05,
    maximum: 10,
    step: 0.1,
  },
];

export function getSettingsDefinitions(file: EditableFile): readonly SettingFieldDefinition[] {
  if (file === 'battle-settings.json') return battleSettingFields;
  if (file === 'strategy-settings.json') return strategySettingFields;
  if (file === 'adventure-settings.json') return adventureSettingFields;
  return [];
}

const commonFieldLabels: Record<string, string> = {
  id: '固定代號',
  name: '名稱',
  description: '說明',
  color: '代表色',
  factionId: '所屬勢力',
  troopTypeId: '兵種',
  abilities: '四項能力',
  'abilities.attack': '攻擊',
  'abilities.defense': '防禦',
  'abilities.intellect': '知力',
  'abilities.speed': '速度',
  strategy: '戰略能力',
  'strategy.exploration': '探索',
  'strategy.negotiation': '交涉',
  'strategy.construction': '建設',
  growthAbilities: '成長能力順序',
  personalSkillId: '個人技能',
  startingTroopLimit: '起始兵力上限',
  portrait: '立繪',
  attack: '攻擊',
  defense: '防禦',
  baseWait: '基本待機',
  attackReach: '普通攻擊範圍',
  attackAbility: '攻擊依據能力',
  ignoredDefenseShare: '無視防禦比例',
  canCounter: '可反擊',
  provokesCounter: '會引發反擊',
  strongAgainst: '剋制兵種',
  trait: '特性',
  'trait.kind': '特性種類',
  'trait.name': '特性名稱',
  'trait.description': '特性說明',
  'trait.cooldown': '特性冷卻',
  'trait.damageMultiplier': '特性傷害倍率',
  category: '道具類別',
  icon: '道具圖示',
  effect: '道具效果',
  'effect.kind': '效果種類',
  'effect.share': '效果比例',
  'effect.amount': '效果數值',
  'effect.usesPerOfficer': '每人最多使用次數',
  'effect.abilities': '能力加成',
  'effect.abilities.attack': '攻擊加成',
  'effect.abilities.defense': '防禦加成',
  'effect.abilities.intellect': '知力加成',
  'effect.abilities.speed': '速度加成',
  'effect.isPermanent': '不可卸除',
  'effect.bonus': '全軍加成項目',
  'effect.troopTypeId': '適用兵種',
  goldPrice: '金錢價格',
  spiritStonePrice: '靈石價格',
  kind: '類型',
  power: '威力',
  cooldown: '冷卻次數',
  health: '體力',
  speed: '速度',
  整筆: '整體資料',
  檔案: '檔案讀取',
  格式: '資料格式',
  清單: '項目清單',
  個人戰: '個人戰規則',
};

export function formatFileLabel(file: string): string {
  if (Object.hasOwn(fileLabels, file)) {
    return fileLabels[file as ReadableFile];
  }
  return '內容資料';
}

export function formatFieldLabel(file: string, fieldPath: string): string {
  const settings = getSettingsDefinitions(file as EditableFile);
  const matchedSetting = settings.find((entry) => entry.path === fieldPath);
  if (matchedSetting !== undefined) return matchedSetting.label;

  if (Object.hasOwn(commonFieldLabels, fieldPath)) {
    return commonFieldLabels[fieldPath]!;
  }

  if (fieldPath.startsWith('growthAbilities.')) {
    const position = fieldPath.slice('growthAbilities.'.length);
    return `成長能力順序（第 ${position} 項）`;
  }

  if (fieldPath.startsWith('effect.abilities.')) {
    const ability = fieldPath.slice('effect.abilities.'.length);
    if (Object.hasOwn(abilityLabels, ability)) {
      return `能力加成（${abilityLabels[ability as AbilityName]}）`;
    }
  }

  if (file === 'characters.json' && fieldPath === 'name') {
    return '姓名';
  }

  if (/^[A-Za-z0-9_.-]+$/.test(fieldPath)) {
    return '指定欄位';
  }

  return fieldPath;
}
