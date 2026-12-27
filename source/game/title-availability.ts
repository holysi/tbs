import type { ContentProblem, GameContent } from '../contracts/content.ts';
import type { SaveStore } from '../contracts/save.ts';

export type TitleAvailability = {
  canContinue: boolean;
  canStartNewCampaign: boolean;
  canLoadSave: boolean;
  canPracticeBattle: boolean;
  continueHint: string | null;
  campaignDisabledReason: string | null;
};

function summarizeCampaignProblem(problems: ContentProblem[]): string {
  const strategyFiles = new Set(['strategy-settings.json', 'scenario.json', 'story-events.json']);
  const relevant = problems.filter((problem) => strategyFiles.has(problem.file));
  if (relevant.length === 0) {
    return '戰略內容未載入，目前僅可進行練習合戰。';
  }
  const first = relevant[0]!;
  return `戰略內容載入失敗（${first.file}：${first.message}），目前僅可進行練習合戰。`;
}

export function buildTitleAvailability(
  content: GameContent,
  saveStore: SaveStore,
  problems: ContentProblem[],
): TitleAvailability {
  if (content.campaign === null) {
    return {
      canContinue: false,
      canStartNewCampaign: false,
      canLoadSave: false,
      canPracticeBattle: true,
      continueHint: '戰略模式無法使用',
      campaignDisabledReason: summarizeCampaignProblem(problems),
    };
  }

  let automaticHint: string | null = '尚無自動存檔';
  let canContinue = false;
  try {
    const slots = saveStore.listSlots(content);
    const automaticSlot = slots.find((slot) => slot.slotId === 'automatic');
    if (automaticSlot !== undefined) {
      if (automaticSlot.status === 'ready') {
        canContinue = true;
        automaticHint = `第 ${automaticSlot.summary.turn} 回合｜${automaticSlot.summary.provinceCount} 國`;
      } else if (automaticSlot.status === 'damaged') {
        canContinue = false;
        automaticHint = `自動存檔損壞：${automaticSlot.reason}`;
      }
    }
  } catch (error) {
    canContinue = false;
    automaticHint =
      error instanceof Error && error.message.trim() !== ''
        ? `無法讀取自動存檔：${error.message}`
        : '無法讀取自動存檔';
  }

  return {
    canContinue,
    canStartNewCampaign: true,
    canLoadSave: true,
    canPracticeBattle: true,
    continueHint: automaticHint,
    campaignDisabledReason: null,
  };
}
