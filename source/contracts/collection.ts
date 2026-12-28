import type { GameContent } from './content.ts';
import type { SaveStore } from './save.ts';
import type { StrategyState } from './strategy.ts';

export type Collection = {
  pictureIds: string[];
  officerIds: string[];
};

export type CollectionReading = {
  collection: Collection;
  problem: string | null;
};

export type CollectionStore = {
  read(content: GameContent): CollectionReading;
  recordState(state: StrategyState, content: GameContent): void;
  recordSaves(saveStore: SaveStore, content: GameContent): void;
};
