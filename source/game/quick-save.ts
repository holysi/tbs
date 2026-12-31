import type { GameContent } from '../contracts/content.ts';
import type { SaveStore } from '../contracts/save.ts';
import type { StrategyState } from '../contracts/strategy.ts';
import { formatWording } from '../content/wording.ts';

export type QuickSaveResult = { isSaved: boolean; message: string };

function formatResumeNote(phase: StrategyState['phase'], content: GameContent): string {
  if (phase === 'battle') return formatWording(content, 'save-resume-battle');
  if (phase === 'dungeon') return '讀檔後從迷宮入口開始。';
  if (phase === 'choosing-defenders') return formatWording(content, 'save-resume-defenders');
  if (phase === 'choosing-team') return '讀檔後從選擇上場隊伍開始。';
  if (phase === 'choosing-retreat') return '讀檔後從選擇撤退地點開始。';
  return '';
}

export function saveQuickly(saveStore: SaveStore, state: StrategyState, content: GameContent): QuickSaveResult {
  if (state.phase === 'finished') return { isSaved: false, message: '戰役已經結束，無法快速存檔。' };
  const result = saveStore.save('quick', state, '快速存檔', content);
  if (!result.isSaved) return { isSaved: false, message: `快速存檔失敗：${result.reason}` };
  return { isSaved: true, message: `已快速存檔（第 ${state.turn} 回合）。${formatResumeNote(state.phase, content)}` };
}
