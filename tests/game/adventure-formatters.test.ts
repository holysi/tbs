import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildGalleryEntries,
  buildShopOffers,
  countSpiritStones,
  describeFamiliarityStage,
  evaluatePermitStatus,
  formatAbilityDifferences,
  formatItemCategory,
  isAdventureAvailable,
  listDungeonEligibleOfficers,
  summarizeEquipmentForOfficer,
  summarizeItemUseForOfficer,
} from '../../source/game/adventure-formatters.ts';
import { buildTopBarDisplay } from '../../source/game/strategy-formatters.ts';
import { loadSampleContent } from './support/sample-content.ts';
import { createStrategyEngine } from '../../source/rules/strategy/strategy-engine.ts';
import { battleEngine } from '../../source/rules/battle/battle-engine.ts';

test('熟悉度階段依 25 相識、60 信賴、100 羈絆計算並指出下一個門檻', () => {
  const { settings } = loadSampleContent().adventure!;
  const initial = describeFamiliarityStage(10, settings);
  assert.equal(initial.stageLabel, '尚未相識');
  assert.equal(initial.nextStageLabel, '相識');
  assert.equal(initial.nextThreshold, 25);
  assert.equal(initial.remainingToNext, 15);
  assert.equal(initial.isMaximum, false);

  const acquaintance = describeFamiliarityStage(25, settings);
  assert.equal(acquaintance.stageLabel, '相識');
  assert.equal(acquaintance.nextStageLabel, '信賴');
  assert.equal(acquaintance.nextThreshold, 60);
  assert.equal(acquaintance.remainingToNext, 35);

  const trust = describeFamiliarityStage(60, settings);
  assert.equal(trust.stageLabel, '信賴');
  assert.equal(trust.nextStageLabel, '羈絆');
  assert.equal(trust.nextThreshold, 100);
  assert.equal(trust.remainingToNext, 40);

  const bond = describeFamiliarityStage(100, settings);
  assert.equal(bond.stageLabel, '羈絆');
  assert.equal(bond.nextStageLabel, null);
  assert.equal(bond.nextThreshold, null);
  assert.equal(bond.remainingToNext, 0);
  assert.equal(bond.isMaximum, true);
});

test('五種道具類別各有對應文字標籤與淡底色樣式類別', () => {
  assert.deepEqual(formatItemCategory('special'), {
    category: 'special',
    label: '特殊',
    colorClass: 'item-category-special',
  });
  assert.deepEqual(formatItemCategory('consumable'), {
    category: 'consumable',
    label: '消耗',
    colorClass: 'item-category-consumable',
  });
  assert.deepEqual(formatItemCategory('equipment'), {
    category: 'equipment',
    label: '單體裝備',
    colorClass: 'item-category-equipment',
  });
  assert.deepEqual(formatItemCategory('army-equipment'), {
    category: 'army-equipment',
    label: '全體裝備',
    colorClass: 'item-category-army-equipment',
  });
  assert.deepEqual(formatItemCategory('permit'), {
    category: 'permit',
    label: '作戰許可證',
    colorClass: 'item-category-permit',
  });
});

test('裝備與消耗品預覽顯示使用前後能力差異與上限 9，並標記不可卸除確認', () => {
  const differences = formatAbilityDifferences(
    { attack: 7, defense: 3, intellect: 6, speed: 6 },
    { attack: 9, defense: 3, intellect: 6, speed: 5 },
  );
  assert.deepEqual(differences, ['攻 7 → 9（+2）', '速 6 → 5（-1）']);

  const content = loadSampleContent();
  const engine = createStrategyEngine(battleEngine);
  const baseState = engine.createCampaign(content, 11).state;
  const state = {
    ...baseState,
    inventory: [
      { itemId: 'ogre-mask', count: 1 },
      { itemId: 'strategy-book', count: 1 },
      { itemId: 'ration-pills', count: 1 },
    ],
    officers: baseState.officers.map((officer) =>
      officer.officerId === 'oda-nobunaga'
        ? { ...officer, troops: 650, abilities: { ...officer.abilities, attack: 8 } }
        : officer,
    ),
  };

  const nobunaga = state.officers.find((entry) => entry.officerId === 'oda-nobunaga')!;
  const ogreMask = content.adventure!.items.find((entry) => entry.id === 'ogre-mask')!;
  const equipPreview = summarizeEquipmentForOfficer(state, ogreMask, nobunaga, content, engine);
  assert.equal(equipPreview.requiresPermanentConfirmation, true);
  assert.equal(equipPreview.check.isAllowed, true);
  assert.ok(equipPreview.differenceLines.some((line) => line.includes('攻 8 → 9')));

  const book = content.adventure!.items.find((entry) => entry.id === 'strategy-book')!;
  const bookPreview = summarizeItemUseForOfficer(state, book, nobunaga, 'intellect', content, engine);
  assert.equal(bookPreview.check.isAllowed, true);
  assert.ok(bookPreview.differenceLines.some((line) => line.includes('知 6 → 7')));

  const ration = content.adventure!.items.find((entry) => entry.id === 'ration-pills')!;
  const rationPreview = summarizeItemUseForOfficer(state, ration, nobunaga, null, content, engine);
  assert.equal(rationPreview.check.isAllowed, true);
  assert.ok(rationPreview.differenceLines.some((line) => line.includes('650') && line.includes('1,000')));
});

test('作戰許可證狀態說明可觸發與各種不能觸發的原因', () => {
  const content = loadSampleContent();
  const engine = createStrategyEngine(battleEngine);
  const baseState = engine.createCampaign(content, 11).state;

  const readyState = {
    ...baseState,
    officers: baseState.officers.map((officer) =>
      officer.officerId === 'oda-nobunaga'
        ? {
            ...officer,
            troops: 1100,
            troopLimit: 1100,
            equipment: {
              singleItemId: null,
              specialItemId: 'gunner-permit',
              isPermitEnabled: true,
            },
          }
        : officer,
    ),
  };
  const readyOfficer = readyState.officers.find((entry) => entry.officerId === 'oda-nobunaga')!;
  const readyStatus = evaluatePermitStatus(readyState, readyOfficer, content, engine);
  assert.equal(readyStatus.hasPermit, true);
  assert.equal(readyStatus.canTrigger, true);
  assert.equal(readyStatus.reasons.length, 0);

  const blockedState = {
    ...readyState,
    officers: readyState.officers.map((officer) =>
      officer.officerId === 'oda-nobunaga'
        ? {
            ...officer,
            troops: 1000,
            hasActed: true,
            equipment: {
              singleItemId: null,
              specialItemId: 'gunner-permit',
              isPermitEnabled: false,
            },
          }
        : officer,
    ),
  };
  const blockedOfficer = blockedState.officers.find((entry) => entry.officerId === 'oda-nobunaga')!;
  const blockedStatus = evaluatePermitStatus(blockedState, blockedOfficer, content, engine);
  assert.equal(blockedStatus.canTrigger, false);
  assert.ok(blockedStatus.reasons.some((reason) => reason.includes('停用')));
  assert.ok(blockedStatus.reasons.some((reason) => reason.includes('已行動')));
  assert.ok(blockedStatus.reasons.some((reason) => reason.includes('1,000')));
});

test('商店顯示價格與買不起時的金錢或靈石差額', () => {
  const content = loadSampleContent();
  const engine = createStrategyEngine(battleEngine);
  const baseState = engine.createCampaign(content, 11).state;
  const poorState = {
    ...baseState,
    factions: baseState.factions.map((faction) =>
      faction.factionId === 'oda' ? { ...faction, gold: 120 } : faction,
    ),
    inventory: [{ itemId: 'spirit-stone', count: 1 }],
  };

  const offers = buildShopOffers(poorState, content, engine);
  const salve = offers.find((entry) => entry.item.id === 'healing-salve');
  assert.ok(salve?.goldOffer !== null && salve?.goldOffer !== undefined);
  assert.equal(salve.goldOffer.canAfford, true);
  assert.equal(salve.goldOffer.shortfall, 0);

  const book = offers.find((entry) => entry.item.id === 'strategy-book');
  assert.ok(book?.goldOffer !== null && book?.goldOffer !== undefined);
  assert.equal(book.goldOffer.canAfford, false);
  assert.equal(book.goldOffer.shortfall, 380);
  assert.match(book.goldOffer.shortfallText ?? '', /還差.*380.*金/);

  const sword = offers.find((entry) => entry.item.id === 'fine-sword');
  assert.ok(sword?.spiritStoneOffer !== null && sword?.spiritStoneOffer !== undefined);
  assert.equal(sword.spiritStoneOffer.canAfford, false);
  assert.equal(sword.spiritStoneOffer.shortfall, 1);
  assert.match(sword.spiritStoneOffer.shortfallText ?? '', /還差.*1.*靈石/);
});

test('鑑賞清單對未解鎖圖片只顯示尚未解鎖且不洩漏名稱，已解鎖顯示完整資訊', () => {
  const content = loadSampleContent();
  const engine = createStrategyEngine(battleEngine);
  const baseState = engine.createCampaign(content, 11).state;
  const state = { ...baseState, unlockedPictureIds: ['nobunaga-market'] };

  const entries = buildGalleryEntries(state, content, '/content/sengoku');
  assert.equal(entries.length, 3);
  const unlocked = entries.find((entry) => entry.pictureId === 'nobunaga-market')!;
  assert.equal(unlocked.isUnlocked, true);
  assert.equal(unlocked.displayName, '市集的微服私訪');
  assert.ok(unlocked.imageAddress !== null);

  const locked = entries.find((entry) => entry.pictureId === 'nobunaga-rain')!;
  assert.equal(locked.isUnlocked, false);
  assert.equal(locked.displayName, '尚未解鎖');
  assert.equal(locked.description, '');
  assert.equal(locked.imageAddress, null);
});

test('迷宮可派兵力為 0 但未休息未行動的武將參加', () => {
  const content = loadSampleContent();
  const engine = createStrategyEngine(battleEngine);
  const baseState = engine.createCampaign(content, 11).state;
  const state = {
    ...baseState,
    officers: baseState.officers.map((officer) => {
      if (officer.officerId === 'oda-nobunaga') return { ...officer, troops: 0 };
      if (officer.officerId === 'kinoshita-hideyoshi') return { ...officer, availableFromTurn: 3 };
      if (officer.officerId === 'maeda-toshiie') return { ...officer, hasActed: true };
      return officer;
    }),
  };

  const eligible = listDungeonEligibleOfficers(state, content);
  assert.deepEqual(
    eligible.map((entry) => entry.officerId),
    ['oda-nobunaga'],
  );
});

test('冒險內容為 null 時隱藏靈石與所有冒險功能，其餘戰略顯示照常', () => {
  const baseContent = loadSampleContent();
  const noAdventureContent = { ...baseContent, adventure: null };
  const engine = createStrategyEngine(battleEngine);
  const state = engine.createCampaign(noAdventureContent, 11).state;

  assert.equal(isAdventureAvailable(noAdventureContent), false);
  assert.equal(countSpiritStones(state, noAdventureContent), null);
  assert.deepEqual(buildShopOffers(state, noAdventureContent, engine), []);
  assert.deepEqual(buildGalleryEntries(state, noAdventureContent, '/content/sengoku'), []);

  const topBar = buildTopBarDisplay(state, noAdventureContent, engine);
  assert.equal(topBar.spiritStoneText, null);
  assert.equal(topBar.turnText, '第 1 / 30 回合');
  assert.equal(topBar.actionPointsText, '行動點 4');
});
