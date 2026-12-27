import type { ContentProblem } from './content.ts';

export type EditableFile =
  | 'characters.json'
  | 'factions.json'
  | 'troop-types.json'
  | 'battle-settings.json'
  | 'strategy-settings.json'
  | 'adventure-settings.json'
  | 'items.json'
  | 'personal-skills.json'
  | 'duel-enemies.json';

export type ReadableFile = EditableFile | 'scenario.json' | 'story-events.json' | 'dungeons.json' | 'discoveries.json' | 'pictures.json';

export type ContentFile = {
  file: ReadableFile;
  data: unknown;
  revision: string;
  isReadable: boolean;
};

export type ContentPack = {
  name: string;
  files: ContentFile[];
  imagePaths: string[];
  problems: ContentProblem[];
};

export type ContentChange = {
  file: EditableFile;
  data: unknown;
  revision: string;
};

export type ContentCheck = {
  newProblems: ContentProblem[];
  existingProblems: ContentProblem[];
};

export type ContentSaveResult =
  | { isSaved: true; pack: ContentPack }
  | { isSaved: false; reason: string; problems: ContentProblem[] };

export type MatchupResult = {
  attackerTroopTypeId: string;
  defenderTroopTypeId: string;
  attackerWinShare: number;
  averageRemainingShare: number;
};

export type BattleSimulation = {
  battleCount: number;
  attackerWinShare: number;
  averageRemainingShare: number;
  averageActionCount: number;
  matchups: MatchupResult[];
};

export type SimulationResult =
  | { isFinished: true; before: BattleSimulation; after: BattleSimulation }
  | { isFinished: false; reason: string; problems: ContentProblem[] };

export interface EditorService {
  readPack(): Promise<ContentPack>;
  checkChanges(changes: ContentChange[]): Promise<ContentCheck>;
  saveChanges(changes: ContentChange[]): Promise<ContentSaveResult>;
  simulateBattles(changes: ContentChange[]): Promise<SimulationResult>;
}
