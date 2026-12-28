import type { SaveStorage } from '../../../source/contracts/save.ts';

export type MemoryStorage = {
  storage: SaveStorage;
  files: Map<string, string>;
  setFailing(isFailing: boolean): void;
};

export function createMemoryStorage(): MemoryStorage {
  const files = new Map<string, string>();
  let failing = false;

  function check(): void {
    if (failing) throw new Error('儲存空間不足');
  }

  return {
    files,
    setFailing(isFailing) {
      failing = isFailing;
    },
    storage: {
      read(name) {
        check();
        return files.get(name) ?? null;
      },
      write(name, text) {
        check();
        files.set(name, text);
      },
      remove(name) {
        check();
        files.delete(name);
      },
    },
  };
}
