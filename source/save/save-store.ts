import type { GameContent } from '../contracts/content.ts';
import type { SaveResult, SaveSlotId, SaveStorage, SaveStore, SaveSummary } from '../contracts/save.ts';
import { hasScenarioChoice } from '../content/select-scenario.ts';
import { belongsTo, decode, encode, isIntact } from './save-format.ts';

const slots: SaveSlotId[] = ['automatic', 'quick'];
for (let number = 1; number <= 10; number++) slots.push(`manual-${number}`);

function ownName(slotId: SaveSlotId, content: GameContent) {
  return content.id + ':' + slotId;
}

function inspect(slotId: SaveSlotId, text: string, work: GameContent) {
  const decoded = decode(text, work);
  if (!decoded.state) return { reason: decoded.reason };
  const { state, savedAt, note, content } = decoded;
  const { name, playerFactionId: player } = content.campaign!.scenario;
  const summary: SaveSummary = {
    slotId, savedAt, note, turn: state.turn,
    provinceCount: state.provinces.filter(province => province.factionId === player).length,
    ...(hasScenarioChoice(work) ? { scenarioName: name } : {}),
  };
  return { state, summary, text };
}

export function createSaveStore(storage: SaveStorage, readTime: () => string): SaveStore {
  function read(slotId: SaveSlotId, name: string, content: GameContent, isShared = false) {
    try {
      const text = storage.read(name);
      if (text === null || isShared && !belongsTo(text, content.id)) return { empty: true, reason: '欄位沒有存檔' };
      return inspect(slotId, text, content);
    } catch {
      return { reason: '無法讀取存檔，請檢查儲存空間權限' };
    }
  }

  function find(slotId: SaveSlotId, content: GameContent) {
    if (!slots.includes(slotId)) return { reason: '存檔欄位不存在' };
    if (!content.campaign) return { reason: '缺少戰略內容，無法讀檔' };
    const name = ownName(slotId, content);
    const attempts = [];
    for (const [source, isShared] of [[name, false], [name + '-backup', false], [slotId, true], [slotId + '-backup', true]] as const) {
      const result = read(slotId, source, content, isShared);
      if ('state' in result && result.state) return { ...result, isBackup: attempts.some(entry => !('empty' in entry)) };
      attempts.push(result);
    }
    const failed = attempts.find(entry => !('empty' in entry));
    return { reason: (failed ?? attempts[0]!).reason, empty: !failed };
  }

  function write(slotId: SaveSlotId, getText: () => string, content: GameContent): SaveResult {
    if (!slots.includes(slotId)) return { isSaved: false, reason: '存檔欄位不存在' };
    if (!content.campaign) return { isSaved: false, reason: '缺少戰略內容，無法存檔' };
    const name = ownName(slotId, content);
    const temporary = name + '-temporary';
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
      const current = storage.read(name);
      if (current !== null && decode(current, content).state) {
        step = '備份原存檔';
        storage.write(name + '-backup', current);
      } else if (current !== null && isIntact(current)) {
        step = '保留不相容的存檔';
        storage.write(name + '-incompatible', current);
      }
      step = '寫入正式存檔';
      storage.write(name, text);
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
    remove(slotId, content) {
      if (!slots.includes(slotId)) throw new Error('存檔欄位不存在');
      try {
        const name = ownName(slotId, content);
        for (const shared of [slotId + '-backup', slotId]) {
          const text = storage.read(shared);
          if (text !== null && belongsTo(text, content.id)) storage.remove(shared);
        }
        for (const suffix of ['-temporary', '-backup', '']) storage.remove(name + suffix);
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
