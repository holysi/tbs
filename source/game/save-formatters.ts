import type { SaveSlot, SaveSlotId } from '../contracts/save.ts';
import { formatWording, type Wording } from '../content/wording.ts';

export type SaveSlotDisplay = {
  slotId: SaveSlotId;
  title: string;
  status: SaveSlot['status'];
  statusLabel: string;
  detailText: string;
  noteText: string;
  isAutomatic: boolean;
};

export function formatSavedTime(savedAt: string): string {
  const time = new Date(savedAt);
  if (Number.isNaN(time.getTime())) return savedAt;
  const pair = (value: number) => String(value).padStart(2, '0');
  const date = `${time.getFullYear()}-${pair(time.getMonth() + 1)}-${pair(time.getDate())}`;
  return `${date} ${pair(time.getHours())}:${pair(time.getMinutes())}`;
}

export function formatSaveSlotTitle(slotId: SaveSlotId): string {
  if (slotId === 'automatic') return '自動存檔';
  if (slotId === 'quick') return '快速存檔';
  const numberPart = slotId.replace('manual-', '');
  return `欄位 ${numberPart}`;
}

export function formatSaveSlotDisplay(slot: SaveSlot, content: Wording): SaveSlotDisplay {
  const title = formatSaveSlotTitle(slot.slotId);
  const isAutomatic = slot.slotId === 'automatic';

  if (slot.status === 'empty') {
    return {
      slotId: slot.slotId,
      title,
      status: 'empty',
      statusLabel: '空白',
      detailText: '尚無存檔資料',
      noteText: '',
      isAutomatic,
    };
  }

  if (slot.status === 'damaged') {
    return {
      slotId: slot.slotId,
      title,
      status: 'damaged',
      statusLabel: '損壞',
      detailText: `存檔損壞：${slot.reason}`,
      noteText: '',
      isAutomatic,
    };
  }

  const { summary } = slot;
  return {
    slotId: slot.slotId,
    title,
    status: 'ready',
    statusLabel: '可讀取',
    detailText: (summary.scenarioName === undefined ? '' : `${summary.scenarioName}｜`) + formatWording(content, 'save-slot-summary', {
      turn: String(summary.turn),
      count: String(summary.provinceCount),
      time: formatSavedTime(summary.savedAt),
    }),
    noteText: summary.note,
    isAutomatic,
  };
}

export function buildExportFileName(slotId: SaveSlotId): string {
  return `tbs-save-${slotId}.json`;
}
