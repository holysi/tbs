import type { ContentProblem, GameContent } from '../contracts/content.ts';
import type { SaveStore } from '../contracts/save.ts';
import { formatWording } from '../content/wording.ts';

export type TitleAvailability = {
  canContinue: boolean;
  canStartNewCampaign: boolean;
  canLoadSave: boolean;
  canPracticeBattle: boolean;
  continueHint: string | null;
  campaignDisabledReason: string | null;
};

function summarizeCampaignProblem(problems: ContentProblem[], content: GameContent): string {
  const strategyFiles = new Set(['strategy-settings.json', 'scenario.json', 'story-events.json']);
  const relevant = problems.filter((problem) => strategyFiles.has(problem.file.split('/').at(-1)!));
  if (relevant.length === 0) {
    return formatWording(content, 'title-campaign-missing');
  }
  const first = relevant[0]!;
  return formatWording(content, 'title-campaign-load-failed', {
    file: first.file,
    message: first.message,
  });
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
      campaignDisabledReason: summarizeCampaignProblem(problems, content),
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
        const { scenarioName } = automaticSlot.summary;
        automaticHint = (scenarioName === undefined ? '' : `${scenarioName}｜`) + formatWording(content, 'title-continue-summary', {
          turn: String(automaticSlot.summary.turn),
          count: String(automaticSlot.summary.provinceCount),
        });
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
