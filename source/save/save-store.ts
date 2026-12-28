import type { GameContent } from '../contracts/content.ts';
import type { SaveResult, SaveSlotId, SaveStorage, SaveStore, SaveSummary } from '../contracts/save.ts';
import { decode, encode } from './save-format.ts';

const slots: SaveSlotId[] = ['automatic', 'quick'];
for (let number = 1; number <= 10; number++) slots.push(`manual-${number}`);

function inspect(slotId: SaveSlotId, text: string, content: GameContent) {
  const decoded = decode(text, content);
  if (!decoded.state) return { reason: decoded.reason };
  const { state, savedAt, note } = decoded;
  const player = content.campaign!.scenario.playerFactionId;
  const summary: SaveSummary = {
    slotId, savedAt, note, turn: state.turn,
    provinceCount: state.provinces.filter(province => province.factionId === player).length,
  };
  return { state, summary, text };
}

export function createSaveStore(storage: SaveStorage, readTime: () => string): SaveStore {
  function read(slotId: SaveSlotId, name: string, content: GameContent) {
    try {
      const text = storage.read(name);
      if (text === null) return { empty: true, reason: '欄位沒有存檔' };
      return inspect(slotId, text, content);
    } catch {
      return { reason: '無法讀取存檔，請檢查儲存空間權限' };
    }
  }

  function find(slotId: SaveSlotId, content: GameContent) {
    if (!slots.includes(slotId)) return { reason: '存檔欄位不存在' };
    if (!content.campaign) return { reason: '缺少戰略內容，無法讀檔' };
    const current = read(slotId, slotId, content);
    if ('state' in current && current.state) return { ...current, isBackup: false };
    const backup = read(slotId, slotId + '-backup', content);
    if ('state' in backup && backup.state) return { ...backup, isBackup: true };
    return { reason: current.reason, empty: 'empty' in current && 'empty' in backup };
  }

  function write(slotId: SaveSlotId, getText: () => string, content: GameContent): SaveResult {
    if (!slots.includes(slotId)) return { isSaved: false, reason: '存檔欄位不存在' };
    if (!content.campaign) return { isSaved: false, reason: '缺少戰略內容，無法存檔' };
    const temporary = slotId + '-temporary';
    let step = '準備存檔';
    try {
      const text = getText();
      const checked = inspect(slotId, text, content);
      if (!checked.state) return { isSaved: false, reason: checked.reason };
      step = '寫入暫存檔';
      storage.write(temporary, text);
      step = '讀回暫存檔';
      if (storage.read(temporary) !== text) return { isSaved: false, reason: '暫存檔與原文不符' };
      step = '讀取原存檔';
      const current = storage.read(slotId);
      if (current !== null && decode(current, content).state) {
        step = '備份原存檔';
        storage.write(slotId + '-backup', current);
      }
      step = '寫入正式存檔';
      storage.write(slotId, text);
      step = '移除暫存檔';
      storage.remove(temporary);
      return { isSaved: true, summary: checked.summary };
    } catch (error) {
      return { isSaved: false, reason: step + '失敗，' + (error instanceof Error ? error.message : '請檢查儲存空間') };
    }
  }

  return {
    listSlots(content) {
      return slots.map(slotId => {
        const result = find(slotId, content);
        if ('state' in result) return { slotId, status: 'ready', summary: result.summary };
        if (result.empty) return { slotId, status: 'empty' };
        return { slotId, status: 'damaged', reason: result.reason };
      });
    },
    save(slotId, state, note, content) {
      return write(slotId, () => encode(state, note, readTime(), content), content);
    },
    load(slotId, content) {
      const result = find(slotId, content);
      if (!('state' in result)) return { isLoaded: false, reason: result.reason };
      return { isLoaded: true, state: result.state, summary: result.summary, isBackup: result.isBackup };
    },
    remove(slotId) {
      if (!slots.includes(slotId)) throw new Error('存檔欄位不存在');
      try {
        storage.remove(slotId + '-temporary');
        storage.remove(slotId + '-backup');
        storage.remove(slotId);
      } catch (cause) {
        throw new Error('無法刪除存檔', { cause });
      }
    },
    exportText(slotId, content) {
      const result = find(slotId, content);
      return 'text' in result ? result.text : null;
    },
    importText(slotId, text, content) {
      return write(slotId, () => text, content);
    },
  };
}
