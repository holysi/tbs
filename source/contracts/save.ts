import type { GameContent } from './content.ts';
import type { StrategyState } from './strategy.ts';

export type SaveSlotId = 'automatic' | 'quick' | `manual-${number}`;

export type SaveSummary = {
  slotId: SaveSlotId;
  savedAt: string;
  note: string;
  turn: number;
  provinceCount: number;
  scenarioName?: string;
};

export type SaveSlot =
  | { slotId: SaveSlotId; status: 'empty' }
  | { slotId: SaveSlotId; status: 'ready'; summary: SaveSummary }
  | { slotId: SaveSlotId; status: 'damaged'; reason: string };

export type SaveResult = { isSaved: true; summary: SaveSummary } | { isSaved: false; reason: string };

export type LoadResult =
  | { isLoaded: true; state: StrategyState; summary: SaveSummary; isBackup: boolean }
  | { isLoaded: false; reason: string };

export type SaveStorage = {
  read(name: string): string | null;
  write(name: string, text: string): void;
  remove(name: string): void;
};

export type SaveStore = {
  listSlots(content: GameContent): SaveSlot[];
  save(slotId: SaveSlotId, state: StrategyState, note: string, content: GameContent): SaveResult;
  load(slotId: SaveSlotId, content: GameContent): LoadResult;
  remove(slotId: SaveSlotId, content: GameContent): void;
  exportText(slotId: SaveSlotId, content: GameContent): string | null;
  importText(slotId: SaveSlotId, text: string, content: GameContent): SaveResult;
};
