import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { OfficerState, StrategyEvent } from '../../source/contracts/strategy.ts';
import {
  buildTopBarDisplay,
  formatCampaignOutcome,
  formatOfficerStatusText,
  formatStrategyEvent,
  summarizeConstructionAction,
  summarizePersuasionAction,
  summarizeReplenishAction,
} from '../../source/game/strategy-formatters.ts';
import { forecastSiege } from '../../source/game/siege-summary.ts';
import { loadSampleContent } from './support/sample-content.ts';
import { createStrategyEngine } from '../../source/rules/strategy/strategy-engine.ts';
import { battleEngine } from '../../source/rules/battle/battle-engine.ts';

test('頂部資訊與養兵負擔超過國力時的說明與減收比例文字', () => {
  const content = loadSampleContent();
  const engine = createStrategyEngine(battleEngine);
  const initial = engine.createCampaign(content, 11).state;

  const normalDisplay = buildTopBarDisplay(initial, content, engine);
  assert.equal(normalDisplay.turnText, '第 1 / 30 回合');
  assert.equal(normalDisplay.actionPointsText, '行動點 4');
  assert.match(normalDisplay.goldText, /500/);
  assert.match(normalDisplay.powerText, /25/);
  assert.equal(normalDisplay.costText, '養兵負擔 23／國力 25');
  assert.equal(
    normalDisplay.costTooltipText,
    '武將越多、越強，負擔越高。超過國力時，每超過 1 點，收入就減少 5%。建設和佔領可以提高國力。',
  );
  assert.match(normalDisplay.incomeText, /250/);
  assert.equal(normalDisplay.costWarningText, null);

  const customLossContent = {
    ...content,
    campaign: {
      ...content.campaign!,
      settings: {
        ...content.campaign!.settings,
        incomeLossPerExcessCost: 0.08,
      },
    },
  };
  const customDisplay = buildTopBarDisplay(initial, customLossContent, engine);
  assert.equal(
    customDisplay.costTooltipText,
    '武將越多、越強，負擔越高。超過國力時，每超過 1 點，收入就減少 8%。建設和佔領可以提高國力。',
  );

  const lowPowerState = {
    ...initial,
    factions: initial.factions.map((faction) =>
      faction.factionId === 'oda' ? { ...faction, power: 20 } : faction,
    ),
  };
  const exceededDisplay = buildTopBarDisplay(lowPowerState, content, engine);
  assert.equal(exceededDisplay.costText, '養兵負擔 23／國力 20');
  assert.match(exceededDisplay.incomeText, /170/);
  assert.ok(exceededDisplay.costWarningText !== null);
  assert.match(exceededDisplay.costWarningText, /15%/);
  assert.doesNotMatch(exceededDisplay.costWarningText, /COST/);
});

test('武將狀態文字區分可行動、已行動、第 N 回合恢復與兵力為零', () => {
  const content = loadSampleContent();
  const engine = createStrategyEngine(battleEngine);
  const state = engine.createCampaign(content, 11).state;
  const nobunaga = state.officers.find((entry) => entry.officerId === 'oda-nobunaga');
  assert.ok(nobunaga);

  assert.equal(formatOfficerStatusText(nobunaga, 1, content), '可行動');
  assert.equal(formatOfficerStatusText({ ...nobunaga, hasActed: true }, 1, content), '已行動');
  assert.equal(
    formatOfficerStatusText({ ...nobunaga, troops: 0, availableFromTurn: 4 }, 2, content),
    '第 4 回合恢復',
  );
  assert.equal(
    formatOfficerStatusText({ ...nobunaga, troops: 0, availableFromTurn: 1 }, 2, content),
    '兵力為 0（需補兵）',
  );
});

test('格式化全部 18 種戰略事件文字', () => {
  const content = loadSampleContent();
  const engine = createStrategyEngine(battleEngine);
  const state = engine.createCampaign(content, 11).state;

  const events: StrategyEvent[] = [
    { kind: 'turn-started', turn: 2 },
    { kind: 'income-received', gold: 250, isReduced: false },
    { kind: 'income-received', gold: 100, isReduced: true },
    { kind: 'attack-declared', provinceId: 'mikawa', attackerFactionId: 'oda', defenderFactionId: 'imagawa' },
    {
      kind: 'battle-resolved',
      provinceId: 'mikawa',
      attackerFactionId: 'oda',
      defenderFactionId: 'imagawa',
      winnerFactionId: 'oda',
      isAutomatic: false,
      round: 1,
    },
    {
      kind: 'battle-resolved',
      provinceId: 'mino',
      attackerFactionId: 'imagawa',
      defenderFactionId: 'azai',
      winnerFactionId: 'imagawa',
      isAutomatic: true,
      round: 1,
    },
    {
      kind: 'province-taken',
      provinceId: 'mikawa',
      previousFactionId: 'imagawa',
      factionId: 'oda',
      isUndefended: false,
    },
    {
      kind: 'province-taken',
      provinceId: 'suruga',
      previousFactionId: 'imagawa',
      factionId: 'oda',
      isUndefended: true,
    },
    { kind: 'power-increased', factionId: 'oda', officerId: 'kinoshita-hideyoshi', amount: 4 },
    { kind: 'power-increased', factionId: 'imagawa', officerId: null, amount: 2 },
    { kind: 'troops-replenished', factionId: 'oda', officerId: 'oda-nobunaga', troops: 100, reserveTroops: 0, gold: 30, isEmergency: false },
    { kind: 'troops-replenished', factionId: 'imagawa', officerId: null, troops: 400, reserveTroops: 0, gold: 0, isEmergency: false },
    { kind: 'officer-resting', officerId: 'maeda-toshiie', availableFromTurn: 4 },
    { kind: 'officer-captured', officerId: 'matsudaira-motoyasu' },
    { kind: 'officer-joined', officerId: 'akechi-mitsuhide', factionId: 'oda' },
    { kind: 'officer-returned', officerId: 'taigen-sessai', factionId: 'imagawa' },
    { kind: 'experience-gained', officerId: 'oda-nobunaga', amount: 100 },
    { kind: 'level-gained', officerId: 'oda-nobunaga', level: 2, ability: 'attack' },
    { kind: 'level-gained', officerId: 'oda-nobunaga', level: 3, ability: null },
    { kind: 'faction-defeated', factionId: 'imagawa' },
    { kind: 'story-started', eventId: 'arrival-in-owari', name: '軍師上任' },
    {
      kind: 'dialogue-shown',
      eventId: 'arrival-in-owari',
      lines: [{ characterId: 'oda-nobunaga', speakerName: '織田信長', text: '測試' }],
      background: '',
    },
    { kind: 'gold-gained', amount: 200 },
    { kind: 'campaign-ended', outcome: { result: 'victory', reason: 'unified' } },
    {
      kind: 'choice-offered',
      eventId: 'nobunaga-acquaintance',
      prompt: '你的回答是？',
      choices: [],
    },
    { kind: 'picture-unlocked', pictureId: 'nobunaga-market' },
    { kind: 'ability-raised', officerId: 'oda-nobunaga', ability: 'intellect', amount: 1 },
    { kind: 'troop-limit-raised', officerId: 'oda-nobunaga', amount: 300 },
    { kind: 'skill-learned', officerId: 'oda-nobunaga', personalSkillId: 'demon-king-command' },
    { kind: 'exploration-failed', provinceId: 'owari', officerId: 'kinoshita-hideyoshi', gold: 50 },
    { kind: 'dungeon-discovered', provinceId: 'owari', dungeonId: 'abandoned-mine' },
    { kind: 'items-gained', items: [{ itemId: 'spirit-stone', count: 2 }] },
    { kind: 'item-used', itemId: 'ration-pills', officerId: 'oda-nobunaga' },
    { kind: 'item-equipped', itemId: 'fine-sword', officerId: 'oda-nobunaga' },
    { kind: 'item-unequipped', itemId: 'fine-sword', officerId: 'oda-nobunaga' },
    { kind: 'item-bought', itemId: 'healing-salve', currency: 'gold', price: 60 },
    { kind: 'familiarity-raised', officerId: 'oda-nobunaga', amount: 15 },
    {
      kind: 'permit-triggered',
      officerId: 'oda-nobunaga',
      targetOfficerId: 'matsudaira-motoyasu',
      targetTroopsLost: 500,
      ownTroopsLost: 100,
    },
    { kind: 'dungeon-finished', dungeonId: 'abandoned-mine', result: 'cleared', isFirstClear: true },
    {
      kind: 'talent-recruited',
      provinceId: 'owari',
      searcherId: 'kinoshita-hideyoshi',
      officerId: 'settled-talent',
      isRoaming: false,
    },
    {
      kind: 'talent-recruited',
      provinceId: 'owari',
      searcherId: 'kinoshita-hideyoshi',
      officerId: 'roaming-talent',
      isRoaming: true,
    },
    {
      kind: 'talent-not-recruited',
      provinceId: 'owari',
      searcherId: 'kinoshita-hideyoshi',
    },
  ];

  const texts = events.map((event) => formatStrategyEvent(event, state, content));
  assert.match(texts[0] ?? '', /第 2 回合/);
  assert.match(texts[1] ?? '', /收入.*250/);
  assert.match(texts[2] ?? '', /養兵負擔.*減少|減少.*100/);
  assert.doesNotMatch(texts[2] ?? '', /COST/);
  assert.match(texts[3] ?? '', /織田.*三河/);
  assert.match(texts[4] ?? '', /三河.*織田.*獲勝/);
  assert.match(texts[5] ?? '', /美濃.*自動|美濃.*今川/);
  assert.match(texts[6] ?? '', /織田.*佔領.*三河/);
  assert.match(texts[7] ?? '', /駿河.*無守軍|直接佔領/);
  assert.match(texts[8] ?? '', /木下秀吉.*國力.*\+4/);
  assert.match(texts[9] ?? '', /今川.*內政建設.*國力提升/);
  assert.match(texts[10] ?? '', /織田信長.*100.*30/);
  assert.match(texts[11] ?? '', /今川.*補充.*400/);
  assert.match(texts[12] ?? '', /前田利家.*第 4 回合/);
  assert.match(texts[13] ?? '', /松平元康.*俘虜/);
  assert.match(texts[14] ?? '', /明智光秀.*加入.*織田/);
  assert.match(texts[15] ?? '', /太原雪齋.*返回.*今川/);
  assert.match(texts[16] ?? '', /織田信長.*100.*經驗/);
  assert.match(texts[17] ?? '', /織田信長.*2.*攻/);
  assert.match(texts[18] ?? '', /織田信長.*3/);
  assert.match(texts[19] ?? '', /今川.*滅亡/);
  assert.match(texts[20] ?? '', /軍師上任/);
  assert.match(texts[21] ?? '', /織田信長|對話/);
  assert.match(texts[22] ?? '', /200/);
  assert.match(texts[23] ?? '', /統一/);
  assert.match(texts[24] ?? '', /選項|你的回答是/);
  assert.match(texts[25] ?? '', /市集的微服私訪/);
  assert.match(texts[26] ?? '', /織田信長.*知.*\+1/);
  assert.match(texts[27] ?? '', /織田信長.*300/);
  assert.match(texts[28] ?? '', /織田信長.*第六天魔王/);
  assert.match(texts[29] ?? '', /木下秀吉.*尾張.*50/);
  assert.match(texts[30] ?? '', /尾張.*廢棄礦坑/);
  assert.match(texts[31] ?? '', /靈石.*2/);
  assert.match(texts[32] ?? '', /織田信長.*兵糧丸/);
  assert.match(texts[33] ?? '', /織田信長.*名刀/);
  assert.match(texts[34] ?? '', /織田信長.*卸除.*名刀/);
  assert.match(texts[35] ?? '', /傷藥.*60/);
  assert.match(texts[36] ?? '', /織田信長.*熟悉度.*15/);
  assert.match(texts[37] ?? '', /織田信長.*松平元康.*500/);
  assert.match(texts[38] ?? '', /廢棄礦坑.*通關/);
  assert.match(texts[39] ?? '', /木下秀吉.*尾張.*固定人才.*「固定人才」/);
  assert.doesNotMatch(texts[39] ?? '', /owari|kinoshita-hideyoshi|settled-talent/);
  assert.match(texts[40] ?? '', /木下秀吉.*尾張.*流動人才.*「流動人才」/);
  assert.doesNotMatch(texts[40] ?? '', /owari|kinoshita-hideyoshi|roaming-talent/);
  assert.match(texts[41] ?? '', /木下秀吉.*尾張.*尋才/);
  assert.doesNotMatch(texts[41] ?? '', /owari|kinoshita-hideyoshi/);
});

test('計算進攻、補兵、建設與勸誘花費與效果預覽', () => {
  const content = loadSampleContent();
  const engine = createStrategyEngine(battleEngine);
  const baseState = engine.createCampaign(content, 11).state;
  const state = {
    ...baseState,
    officers: baseState.officers.map((officer) => {
      if (officer.officerId === 'oda-nobunaga') {
        return { ...officer, troops: 750 };
      }
      if (officer.officerId === 'matsudaira-motoyasu') {
        return { ...officer, status: 'captive' as const, factionId: 'oda' };
      }
      return officer;
    }),
  };

  const attackPreview = forecastSiege(
    state,
    'mikawa',
    [['oda-nobunaga', 'kinoshita-hideyoshi']],
    content,
    engine,
  );
  assert.equal(attackPreview.actionPointCost, 1);
  assert.ok(attackPreview.selectedStrength > 0);
  assert.equal(attackPreview.enemyStrength, null);
  assert.equal(attackPreview.check.isAllowed, true);

  const nobunaga = state.officers.find((entry) => entry.officerId === 'oda-nobunaga')!;
  const replenishPreview = summarizeReplenishAction(state, nobunaga, 100, content, engine);
  assert.equal(replenishPreview.troopsToAdd, 100);
  assert.equal(replenishPreview.goldCost, 10);
  assert.equal(replenishPreview.reserveTroops, 100);
  assert.equal(replenishPreview.resultingTroops, 850);
  assert.equal(replenishPreview.check.isAllowed, true);

  const hideyoshi = state.officers.find((entry) => entry.officerId === 'kinoshita-hideyoshi')!;
  const constructionPreview = summarizeConstructionAction(state, hideyoshi, content, engine);
  assert.equal(constructionPreview.goldCost, 200);
  assert.equal(constructionPreview.powerGain, 4);
  assert.equal(constructionPreview.check.isAllowed, true);

  const captive = state.officers.find((entry) => entry.officerId === 'matsudaira-motoyasu')!;
  const persuasionPreview = summarizePersuasionAction(state, hideyoshi, captive, content, engine);
  assert.equal(persuasionPreview.goldCost, 70);
  assert.equal(persuasionPreview.initialTroops, 500);
  assert.equal(persuasionPreview.check.isAllowed, true);
  assert.equal(persuasionPreview.currentTotalCost, 23);
  assert.equal(persuasionPreview.resultingTotalCost, 31);
  assert.equal(persuasionPreview.currentExpectedIncome, 250);
  assert.equal(persuasionPreview.resultingExpectedIncome, 175);
  assert.equal(persuasionPreview.resultingExcessCost, 6);

  assert.ok(engine.calculateOfficerStrength(nobunaga, content) > 0);
});

test('全部補滿在金錢不夠時依名單順序補到用完為止', () => {
  const content = loadSampleContent();
  const engine = createStrategyEngine(battleEngine);
  const baseState = engine.createCampaign(content, 11).state;

  const officers: OfficerState[] = baseState.officers.map((officer) => {
    if (officer.officerId === 'oda-nobunaga') return { ...officer, troops: 800 };
    if (officer.officerId === 'kinoshita-hideyoshi') return { ...officer, troops: 700 };
    if (officer.officerId === 'maeda-toshiie') return { ...officer, troops: 500 };
    return officer;
  });

  const limitedGoldState = {
    ...baseState,
    factions: baseState.factions.map((faction) =>
      faction.factionId === 'oda' ? { ...faction, gold: 100 } : faction,
    ),
    officers,
  };

  const plan = engine.planReplenishment(limitedGoldState, content);
  assert.equal(plan.items.length, 3);
  assert.equal(plan.items[0]?.officerId, 'oda-nobunaga');
  assert.equal(plan.items[0]?.troops, 200);
  assert.equal(plan.items[0]?.gold, 20);
  assert.equal(plan.items[1]?.officerId, 'kinoshita-hideyoshi');
  assert.equal(plan.items[1]?.troops, 300);
  assert.equal(plan.items[1]?.reserveTroops, 300);
  assert.equal(plan.items[1]?.gold, 30);
  assert.equal(plan.items[2]?.troops, 260);
  assert.equal(plan.items[2]?.gold, 48);
  assert.equal(plan.totalTroops, 760);
  assert.equal(plan.totalGold, 98);
  assert.equal(plan.isPartial, true);
});

test('結局文字區分統一勝利、無領國戰敗與回合到期戰敗', () => {
  const content = loadSampleContent();
  const { state } = createStrategyEngine(battleEngine).createCampaign(content, 11);
  const victory = formatCampaignOutcome({ result: 'victory', reason: 'unified' }, { ...state, turn: 14 }, content);
  assert.match(victory.headline, /統一/);
  assert.match(victory.turnSummary, /14/);

  const lostAll = formatCampaignOutcome({ result: 'defeat', reason: 'no-provinces' }, { ...state, turn: 9 }, content);
  assert.match(lostAll.headline, /戰敗/);
  assert.match(lostAll.reasonText, /領國/);

  const timeLimit = formatCampaignOutcome({ result: 'defeat', reason: 'time-limit' }, { ...state, turn: 30 }, content);
  assert.match(timeLimit.headline, /戰敗/);
  assert.match(timeLimit.reasonText, /30 回合結束時仍未完成統一/);
});
