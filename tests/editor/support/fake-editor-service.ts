import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ContentProblem } from '../../../source/contracts/content.ts';
import type {
  ContentChange,
  ContentCheck,
  ContentFile,
  ContentPack,
  ContentSaveResult,
  EditorService,
  ReadableFile,
  SimulationResult,
} from '../../../source/contracts/editor.ts';

const projectRoot = fileURLToPath(new URL('../../..', import.meta.url));
const sengokuFolder = join(projectRoot, 'content', 'sengoku');

const readableFiles: ReadableFile[] = [
  'characters.json',
  'factions.json',
  'troop-types.json',
  'battle-settings.json',
  'strategy-settings.json',
  'adventure-settings.json',
  'items.json',
  'personal-skills.json',
  'duel-enemies.json',
  'scenario.json',
  'story-events.json',
  'dungeons.json',
  'discoveries.json',
  'pictures.json',
];

const defaultImagePaths = [
  'characters/oda-nobunaga/portrait-normal.png',
  'characters/kinoshita-hideyoshi/portrait-normal.png',
  'characters/maeda-toshiie/portrait-normal.png',
  'characters/akechi-mitsuhide/portrait-normal.png',
  'characters/matsudaira-motoyasu/portrait-normal.png',
  'characters/taigen-sessai/portrait-normal.png',
  'characters/azai-nagamasa/portrait-normal.png',
  'characters/saika-magoichi/portrait-normal.png',
];

export function createSampleContentPack(overrides?: {
  name?: string;
  problems?: ContentProblem[];
  imagePaths?: string[];
  fileOverrides?: Partial<Record<ReadableFile, Partial<ContentFile>>>;
}): ContentPack {
  const files: ContentFile[] = readableFiles.map((file) => {
    const raw = JSON.parse(readFileSync(join(sengokuFolder, file), 'utf8')) as unknown;
    const base: ContentFile = {
      file,
      data: raw,
      revision: `rev-${file}-1`,
      isReadable: true,
    };
    const override = overrides?.fileOverrides?.[file];
    return override === undefined ? base : { ...base, ...override };
  });

  return {
    name: overrides?.name ?? '戰國架空戰略遊戲',
    files,
    imagePaths: overrides?.imagePaths ?? [...defaultImagePaths],
    problems: overrides?.problems ?? [],
  };
}

export type FakeEditorServiceController = {
  service: EditorService;
  readCount: () => number;
  checkCalls: ContentChange[][];
  saveCalls: ContentChange[][];
  simulateCalls: ContentChange[][];
  setNextCheckResult: (result: ContentCheck) => void;
  setNextSaveResult: (result: ContentSaveResult) => void;
  setNextSimulationResult: (result: SimulationResult) => void;
  setPack: (pack: ContentPack) => void;
};

export function createFakeEditorService(initialPack?: ContentPack): FakeEditorServiceController {
  let currentPack = structuredClone(initialPack ?? createSampleContentPack());
  let reads = 0;
  const checkCalls: ContentChange[][] = [];
  const saveCalls: ContentChange[][] = [];
  const simulateCalls: ContentChange[][] = [];
  let nextCheckResult: ContentCheck | null = null;
  let nextSaveResult: ContentSaveResult | null = null;
  let nextSimulationResult: SimulationResult | null = null;
  let saveCounter = 1;

  const service: EditorService = {
    async readPack(): Promise<ContentPack> {
      reads += 1;
      return structuredClone(currentPack);
    },
    async checkChanges(changes: ContentChange[]): Promise<ContentCheck> {
      checkCalls.push(structuredClone(changes));
      if (nextCheckResult !== null) {
        const result = nextCheckResult;
        nextCheckResult = null;
        return structuredClone(result);
      }
      return { newProblems: [], existingProblems: structuredClone(currentPack.problems) };
    },
    async saveChanges(changes: ContentChange[]): Promise<ContentSaveResult> {
      saveCalls.push(structuredClone(changes));
      if (nextSaveResult !== null) {
        const result = nextSaveResult;
        nextSaveResult = null;
        return structuredClone(result);
      }
      saveCounter += 1;
      const updatedFiles = currentPack.files.map((entry) => {
        const change = changes.find((item) => item.file === entry.file);
        if (change === undefined) return structuredClone(entry);
        return {
          ...entry,
          data: structuredClone(change.data),
          revision: `rev-${entry.file}-${saveCounter}`,
        };
      });
      currentPack = { ...currentPack, files: updatedFiles };
      return { isSaved: true, pack: structuredClone(currentPack) };
    },
    async simulateBattles(changes: ContentChange[]): Promise<SimulationResult> {
      simulateCalls.push(structuredClone(changes));
      if (nextSimulationResult !== null) {
        const result = nextSimulationResult;
        nextSimulationResult = null;
        return structuredClone(result);
      }
      return {
        isFinished: true,
        before: {
          battleCount: 1000,
          attackerWinShare: 0.48,
          averageRemainingShare: 0.42,
          averageActionCount: 18.5,
          matchups: [
            {
              attackerTroopTypeId: 'ashigaru',
              defenderTroopTypeId: 'onmyoji',
              attackerWinShare: 0.68,
              averageRemainingShare: 0.45,
            },
            {
              attackerTroopTypeId: 'cavalry',
              defenderTroopTypeId: 'ashigaru',
              attackerWinShare: 0.7,
              averageRemainingShare: 0.47,
            },
          ],
        },
        after: {
          battleCount: 1000,
          attackerWinShare: 0.54,
          averageRemainingShare: 0.46,
          averageActionCount: 17.8,
          matchups: [
            {
              attackerTroopTypeId: 'ashigaru',
              defenderTroopTypeId: 'onmyoji',
              attackerWinShare: 0.76,
              averageRemainingShare: 0.51,
            },
            {
              attackerTroopTypeId: 'cavalry',
              defenderTroopTypeId: 'ashigaru',
              attackerWinShare: 0.72,
              averageRemainingShare: 0.48,
            },
          ],
        },
      };
    },
  };

  return {
    service,
    readCount: () => reads,
    checkCalls,
    saveCalls,
    simulateCalls,
    setNextCheckResult: (result) => {
      nextCheckResult = result;
    },
    setNextSaveResult: (result) => {
      nextSaveResult = result;
    },
    setNextSimulationResult: (result) => {
      nextSimulationResult = result;
    },
    setPack: (pack) => {
      currentPack = structuredClone(pack);
    },
  };
}
