import type { ContentProblem } from '../contracts/content.ts';
import { normalEnemyDelayMilliseconds } from './action-playback.ts';

export type ViewPreferences = {
  problems: ContentProblem[];
  areProblemsExpanded: boolean;
  enemyDelayMilliseconds: number;
};

export function createViewPreferences(problems: ContentProblem[]): ViewPreferences {
  return {
    problems,
    areProblemsExpanded: false,
    enemyDelayMilliseconds: normalEnemyDelayMilliseconds,
  };
}
