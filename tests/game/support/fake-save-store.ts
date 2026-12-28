import type { GameContent } from '../../../source/contracts/content.ts';
import type {
  LoadResult,
  SaveResult,
  SaveSlot,
  SaveSlotId,
  SaveStore,
  SaveSummary,
} from '../../../source/contracts/save.ts';
import type { StrategyState } from '../../../source/contracts/strategy.ts';

type StoredEntry =
  | { kind: 'ready'; state: StrategyState; summary: SaveSummary; isBackup: boolean }
  | { kind: 'damaged'; reason: string };

const allSlotIds: SaveSlotId[] = [
  'automatic',
  'quick',
  'manual-1',
  'manual-2',
  'manual-3',
  'manual-4',
  'manual-5',
  'manual-6',
  'manual-7',
  'manual-8',
  'manual-9',
  'manual-10',
];

export type FakeSaveStoreOptions = {
  failAutomaticSaveReason?: string;
  readTime?: () => string;
};

export type FakeSaveStoreController = {
  store: SaveStore;
  setDamaged(slotId: SaveSlotId, reason: string): void;
  setBackupFlag(slotId: SaveSlotId, isBackup: boolean): void;
  getSaveCallCount(slotId?: SaveSlotId): number;
};

export function createFakeSaveStore(options: FakeSaveStoreOptions = {}): FakeSaveStoreController {
  const entries = new Map<SaveSlotId, StoredEntry>();
  const saveCounts = new Map<SaveSlotId, number>();
  const readTime = options.readTime ?? (() => '2026-12-28 10:00');

  const store: SaveStore = {
    listSlots(): SaveSlot[] {
      return allSlotIds.map((slotId) => {
        const entry = entries.get(slotId);
        if (entry === undefined) {
          return { slotId, status: 'empty' };
        }
        if (entry.kind === 'damaged') {
          return { slotId, status: 'damaged', reason: entry.reason };
        }
        return { slotId, status: 'ready', summary: { ...entry.summary } };
      });
    },

    save(slotId: SaveSlotId, state: StrategyState, note: string, content: GameContent): SaveResult {
      saveCounts.set(slotId, (saveCounts.get(slotId) ?? 0) + 1);
      if (content.campaign === null) {
        return { isSaved: false, reason: '戰略內容未載入，無法存檔' };
      }
      if (slotId === 'automatic' && options.failAutomaticSaveReason !== undefined) {
        return { isSaved: false, reason: options.failAutomaticSaveReason };
      }
      const provinceCount = state.provinces.filter(
        (entry) => entry.factionId === content.campaign?.scenario.playerFactionId,
      ).length;
      const summary: SaveSummary = {
        slotId,
        savedAt: readTime(),
        note: note.trim().slice(0, 60),
        turn: state.turn,
        provinceCount,
      };
      entries.set(slotId, {
        kind: 'ready',
        state: structuredClone(state),
        summary,
        isBackup: false,
      });
      return { isSaved: true, summary: { ...summary } };
    },

    load(slotId: SaveSlotId, content: GameContent): LoadResult {
      if (content.campaign === null) {
        return { isLoaded: false, reason: '戰略內容未載入，無法讀檔' };
      }
      const entry = entries.get(slotId);
      if (entry === undefined) {
        return { isLoaded: false, reason: '找不到此欄位的存檔' };
      }
      if (entry.kind === 'damaged') {
        return { isLoaded: false, reason: entry.reason };
      }
      return {
        isLoaded: true,
        state: structuredClone(entry.state),
        summary: { ...entry.summary },
        isBackup: entry.isBackup,
      };
    },

    remove(slotId: SaveSlotId): void {
      entries.delete(slotId);
    },

    exportText(slotId: SaveSlotId, content: GameContent): string | null {
      if (content.campaign === null) return null;
      const entry = entries.get(slotId);
      if (entry === undefined || entry.kind !== 'ready') return null;
      return JSON.stringify({
        summary: entry.summary,
        state: entry.state,
      });
    },

    importText(slotId: SaveSlotId, text: string, content: GameContent): SaveResult {
      if (content.campaign === null) {
        return { isSaved: false, reason: '戰略內容未載入，無法匯入存檔' };
      }
      try {
        const parsed = JSON.parse(text) as { summary?: SaveSummary; state?: StrategyState };
        if (parsed.summary === undefined || parsed.state === undefined) {
          return { isSaved: false, reason: '匯入的存檔格式不正確' };
        }
        const summary: SaveSummary = {
          ...parsed.summary,
          slotId,
        };
        entries.set(slotId, {
          kind: 'ready',
          state: structuredClone(parsed.state),
          summary,
          isBackup: false,
        });
        return { isSaved: true, summary };
      } catch {
        return { isSaved: false, reason: '匯入的檔案不是有效的 JSON 存檔' };
      }
    },
  };

  return {
    store,
    setDamaged(slotId: SaveSlotId, reason: string): void {
      entries.set(slotId, { kind: 'damaged', reason });
    },
    setBackupFlag(slotId: SaveSlotId, isBackup: boolean): void {
      const entry = entries.get(slotId);
      if (entry !== undefined && entry.kind === 'ready') {
        entry.isBackup = isBackup;
      }
    },
    getSaveCallCount(slotId?: SaveSlotId): number {
      if (slotId !== undefined) return saveCounts.get(slotId) ?? 0;
      let total = 0;
      for (const count of saveCounts.values()) {
        total += count;
      }
      return total;
    },
  };
}
