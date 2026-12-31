import type { Collection, CollectionStore } from '../contracts/collection.ts';
import type { GameContent } from '../contracts/content.ts';
import type { SaveStorage, SaveStore } from '../contracts/save.ts';
import type { StrategyState } from '../contracts/strategy.ts';
import { selectScenario } from '../content/select-scenario.ts';
import { isRecord } from '../content/validation.ts';

const formatVersion = 1;

type StoredCollection = {
  collection: Collection;
  text: string | null;
  isDamaged: boolean;
};

function createEmptyCollection(): Collection {
  return { pictureIds: [], officerIds: [] };
}

function combine(first: Collection, second: Collection): Collection {
  return {
    pictureIds: [...new Set([...first.pictureIds, ...second.pictureIds])],
    officerIds: [...new Set([...first.officerIds, ...second.officerIds])],
  };
}

function countEntries({ pictureIds, officerIds }: Collection): number {
  return pictureIds.length + officerIds.length;
}

function isTextList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string');
}

function parseCollection(text: string): Collection | null {
  try {
    const value: unknown = JSON.parse(text);
    if (!isRecord(value) || value['formatVersion'] !== formatVersion) return null;
    const { pictureIds, officerIds } = value;
    if (!isTextList(pictureIds) || !isTextList(officerIds)) return null;
    return { pictureIds, officerIds };
  } catch {
    return null;
  }
}

function findCollected(state: StrategyState, content: GameContent): Collection {
  const playerFactionId = selectScenario(content, state.scenarioId)?.campaign?.scenario.playerFactionId;
  if (playerFactionId === undefined) return createEmptyCollection();
  const officers = state.officers.filter(
    (officer) =>
      !officer.isAnonymous &&
      (officer.originalFactionId === playerFactionId ||
        (officer.status === 'serving' && officer.factionId === playerFactionId)),
  );
  return {
    pictureIds: state.unlockedPictureIds,
    officerIds: officers.map((officer) => officer.officerId),
  };
}

function describeStorageProblem(error: unknown): string {
  const reason = error instanceof Error && error.message !== '' ? `（${error.message}）` : '';
  return `圖鑑紀錄無法讀寫${reason}，關閉遊戲後可能會遺失新收錄的內容。`;
}

export function createCollectionStore(storage: SaveStorage): CollectionStore {
  const remembered = new Map<string, Collection>();
  let storageProblem: string | null = null;
  let damageNotice: string | null = null;

  function open(name: string): StoredCollection {
    const text = storage.read(name);
    const current = text === null ? null : parseCollection(text);
    if (current !== null) return { collection: current, text, isDamaged: false };
    const backupText = storage.read(`${name}-backup`);
    const backup = backupText === null ? null : parseCollection(backupText);
    return {
      collection: backup ?? createEmptyCollection(),
      text: null,
      isDamaged: text !== null || backupText !== null,
    };
  }

  function record(found: Collection, content: GameContent): void {
    const known = combine(remembered.get(content.id) ?? createEmptyCollection(), found);
    remembered.set(content.id, known);
    try {
      const stored = open(content.id);
      const complete = combine(stored.collection, known);
      if (stored.isDamaged) damageNotice = '圖鑑紀錄曾經損壞，已用備份和現有存檔重新整理。';
      if (stored.isDamaged || countEntries(complete) > countEntries(stored.collection)) {
        if (stored.text !== null) storage.write(`${content.id}-backup`, stored.text);
        storage.write(content.id, JSON.stringify({ formatVersion, ...complete }));
      }
      storageProblem = null;
    } catch (error) {
      storageProblem = describeStorageProblem(error);
    }
  }

  return {
    read(content) {
      const known = remembered.get(content.id) ?? createEmptyCollection();
      try {
        return {
          collection: combine(open(content.id).collection, known),
          problem: storageProblem ?? damageNotice,
        };
      } catch (error) {
        return { collection: known, problem: describeStorageProblem(error) };
      }
    },

    recordState(state, content) {
      record(findCollected(state, content), content);
    },

    recordSaves(saveStore: SaveStore, content: GameContent) {
      if (content.campaign === null) return;
      try {
        for (const slot of saveStore.listSlots(content)) {
          if (slot.status !== 'ready') continue;
          const result = saveStore.load(slot.slotId, content);
          if (result.isLoaded) record(findCollected(result.state, content), content);
        }
      } catch (error) {
        storageProblem = describeStorageProblem(error);
      }
    },
  };
}
