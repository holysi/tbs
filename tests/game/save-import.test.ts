import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSaveDialogOverlay } from '../../source/game/render-save-dialog.ts';
import { createTitleFlow } from '../../source/game/title-flow.ts';
import { createCollectionStore } from '../../source/save/collection-store.ts';
import { FakeEvent, installFakeDom, type FakeElement } from '../support/fake-dom.ts';
import { createFakeSaveStore } from './support/fake-save-store.ts';
import { createMemoryStorage } from './support/memory-storage.ts';
import { loadSampleContent } from './support/sample-content.ts';

const largestSize = 1024 * 1024;

function openImport() {
  const errors: string[] = [];
  const imported: string[] = [];
  const ignore = () => {};
  const overlay = createSaveDialogOverlay({
    content: loadSampleContent(),
    mode: 'load',
    canSave: true,
    slots: [{ slotId: 'manual-1', status: 'empty' }],
    noteInput: '',
    feedbackMessage: null,
    isErrorFeedback: false,
    pendingConfirmation: null,
    onChangeMode: ignore,
    onChangeNote: ignore,
    onRequestSave: ignore,
    onRequestLoad: ignore,
    onExportSlot: ignore,
    onImportTextSelected: (_slotId, text) => imported.push(text),
    onImportError: message => errors.push(message),
    onConfirmPending: ignore,
    onCancelPending: ignore,
    onClose: ignore,
  }) as unknown as FakeElement;
  const input = overlay.querySelectorAll('input').find(element => element.type === 'file')!;
  async function select(size: number) {
    let readCount = 0;
    const file = { size, text: async () => { readCount++; return '存檔內容'; } };
    Object.assign(input, { files: [file] });
    input.dispatchEvent(new FakeEvent('change'));
    await Promise.resolve();
    await Promise.resolve();
    return readCount;
  }
  return { errors, imported, select };
}

test('匯入超過 1 MB 的檔案時不讀取內容並說明原因', async context => {
  context.after(installFakeDom().restore);
  const { errors, imported, select } = openImport();
  assert.equal(await select(largestSize + 1), 0);
  assert.deepEqual(imported, []);
  assert.match(errors[0] ?? '', /不可超過 1 MB/);
});

test('剛好 1 MB 的檔案可以匯入', async context => {
  context.after(installFakeDom().restore);
  const { errors, imported, select } = openImport();
  assert.equal(await select(largestSize), 1);
  assert.deepEqual(imported, ['存檔內容']);
  assert.deepEqual(errors, []);
});

test('在標題畫面匯入過大的檔案時顯示錯誤', context => {
  const dom = installFakeDom();
  context.after(dom.restore);
  const flow = createTitleFlow({
    gameArea: dom.root as unknown as HTMLElement,
    content: loadSampleContent(),
    contentAddress: '/content/sample',
    saveStore: createFakeSaveStore().store,
    collectionStore: createCollectionStore(createMemoryStorage().storage),
    problems: [],
    onStartNewCampaign() {},
    onEnterLoadedCampaign() {},
    onEnterPracticeBattle() {},
  });
  flow.showTitle();
  dom.root.querySelector('[data-focus-key="title-load-save"]')!.click();
  const input = dom.root.querySelectorAll('input').find(element => element.type === 'file')!;
  Object.assign(input, { files: [{ size: largestSize + 1 }] });
  input.dispatchEvent(new FakeEvent('change'));
  assert.match(dom.root.querySelector('[role="alert"]')?.textContent ?? '', /不可超過 1 MB/);
});
