import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import type { GameContent } from '../../source/contracts/content.ts';
import {
  buildOfficerGroups,
  buildOfficerProfile,
  buildPictureEntries,
  countGallery,
} from '../../source/game/gallery-entries.ts';
import { createTitleFlow } from '../../source/game/title-flow.ts';
import { battleEngine } from '../../source/rules/battle/battle-engine.ts';
import { createStrategyEngine } from '../../source/rules/strategy/strategy-engine.ts';
import { createCollectionStore } from '../../source/save/collection-store.ts';
import { FakeEvent, installFakeDom, type FakeElement } from '../editor/support/fake-dom.ts';
import { createFakeSaveStore } from './support/fake-save-store.ts';
import { createMemoryStorage } from './support/memory-storage.ts';
import { loadSampleContent } from './support/sample-content.ts';

const address = '/content/sengoku';

test('未解鎖的圖片和武將不洩漏名稱，已解鎖的顯示完整資訊', () => {
  const content = loadSampleContent();
  const collection = { pictureIds: ['nobunaga-market'], officerIds: ['oda-nobunaga'] };

  const pictures = buildPictureEntries(collection, content, address);
  assert.equal(pictures.length, content.adventure!.pictures.length);
  assert.equal(pictures.find((entry) => entry.isUnlocked)?.displayName, '市集的微服私訪');
  const lockedPicture = pictures.find((entry) => entry.pictureId === 'nobunaga-rain')!;
  assert.equal(lockedPicture.displayName, '尚未解鎖');
  assert.equal(lockedPicture.description, '');
  assert.equal(lockedPicture.imageAddress, null);

  const officers = buildOfficerGroups(collection, content, address).flatMap((group) => group.officers);
  assert.equal(officers.length, content.characters.length);
  assert.equal(officers.find((entry) => entry.isUnlocked)?.displayName, '織田信長');
  const lockedOfficer = officers.find((entry) => entry.officerId === 'kinoshita-hideyoshi')!;
  assert.equal(lockedOfficer.displayName, '尚未收錄');
  assert.equal(lockedOfficer.portraitAddress, null);
  assert.equal(buildOfficerProfile('kinoshita-hideyoshi', collection, content, address), null);
  assert.equal(buildOfficerProfile('oda-nobunaga', collection, content, address)?.skills.length! > 0, true);
});

test('內容包新增的武將和圖片會自動出現在圖鑑，不認得的紀錄不計入數量', () => {
  const content = loadSampleContent();
  const before = countGallery({ pictureIds: [], officerIds: [] }, content);
  const extended: GameContent = {
    ...content,
    characters: [...content.characters, { ...content.characters[0]!, id: 'new-officer', name: '新武將' }],
    adventure: {
      ...content.adventure!,
      pictures: [
        ...content.adventure!.pictures,
        { id: 'new-picture', name: '新圖', description: '', image: 'pictures/new.png' },
      ],
    },
  };
  const counts = countGallery(
    { pictureIds: ['new-picture', 'removed-picture'], officerIds: ['new-officer', 'removed-officer'] },
    extended,
  );
  assert.equal(counts.totalPictures, before.totalPictures + 1);
  assert.equal(counts.totalOfficers, before.totalOfficers + 1);
  assert.equal(counts.unlockedPictures, 1);
  assert.equal(counts.unlockedOfficers, 1);
});

function openTitle(context: TestContext) {
  const dom = installFakeDom();
  context.after(dom.restore);
  const content = loadSampleContent();
  const { store: saveStore } = createFakeSaveStore();
  const state = createStrategyEngine(battleEngine).createCampaign(content, 11).state;
  saveStore.save('manual-1', { ...state, unlockedPictureIds: ['nobunaga-market'] }, '', content);
  const flow = createTitleFlow({
    gameArea: dom.root as unknown as HTMLElement,
    content,
    contentAddress: address,
    saveStore,
    collectionStore: createCollectionStore(createMemoryStorage().storage),
    problems: [],
    onStartNewCampaign() {},
    onEnterLoadedCampaign() {},
    onEnterPracticeBattle() {},
  });
  flow.showTitle();
  const find = (focusKey: string): FakeElement | null =>
    dom.root.querySelector(`[data-focus-key="${focusKey}"]`);
  return {
    find,
    getFocusKey: () => dom.document.activeElement?.dataset['focusKey'],
    click(focusKey: string) {
      const element = find(focusKey);
      assert.ok(element !== null, `找不到 ${focusKey}`);
      element.focus();
      element.click();
    },
    pressEscape: () =>
      flow.handleKeyDown(new FakeEvent('keydown', { key: 'Escape' }) as unknown as KeyboardEvent),
  };
}

test('標題畫面可看到舊存檔帶入的圖片和武將，Escape 逐層返回並還原焦點', (context) => {
  const { find, click, pressEscape, getFocusKey } = openTitle(context);
  click('title-gallery');
  assert.equal(getFocusKey(), 'gallery-dialog-close');
  click('gallery-pictures-nobunaga-market');
  assert.equal(getFocusKey(), 'gallery-preview-back');
  pressEscape();
  assert.equal(getFocusKey(), 'gallery-pictures-nobunaga-market');

  click('gallery-tab-officers');
  click('gallery-officers-oda-nobunaga');
  assert.ok(find('gallery-preview-back') !== null);
  pressEscape();
  assert.ok(find('gallery-officers-oda-nobunaga') !== null);
  pressEscape();
  assert.equal(find('gallery-dialog-close'), null);
  assert.equal(getFocusKey(), 'title-gallery');
});
