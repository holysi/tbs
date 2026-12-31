import { calculateActionPoints } from '../rules/strategy/economy.ts';
import type { ContentProblem, GameContent } from '../contracts/content.ts';
import type { StrategyEngine, StrategyState } from '../contracts/strategy.ts';
import { hasScenarioChoice } from '../content/select-scenario.ts';
import { formatWording } from '../content/wording.ts';
import { formatInteger } from './battle-formatters.ts';
import { createButton, createElement } from './element-helpers.ts';
import type { GalleryCounts } from './gallery-entries.ts';
import { createProblemsControl } from './render-problems-panel.ts';
import { isAdventureAvailable } from './adventure-formatters.ts';
import { describeCampaignGoals } from './campaign-goals.ts';
import { formatCampaignOutcome } from './strategy-formatters.ts';
import type { StrategyLogEntry } from './strategy-session.ts';
import type { TitleAvailability } from './title-availability.ts';

export type TitleScreenOptions = {
  content: GameContent;
  availability: TitleAvailability;
  galleryCounts: GalleryCounts;
  problems: ContentProblem[];
  problemsExpanded: boolean;
  errorMessage: string | null;
  onToggleProblems: () => void;
  onContinue: () => void;
  onStartNewCampaign: () => void;
  onOpenLoadDialog: () => void;
  onOpenGallery: () => void;
  onStartPracticeBattle: () => void;
};

export type ScenarioIntroOptions = {
  content: GameContent;
  onSelectScenario: (scenarioId: string) => void;
  problems: ContentProblem[];
  problemsExpanded: boolean;
  onToggleProblems: () => void;
  onConfirmStart: () => void;
  onReturnToTitle: () => void;
};

export type EndingScreenOptions = {
  content: GameContent;
  state: StrategyState;
  strategyEngine: StrategyEngine;
  logEntries: StrategyLogEntry[];
  onReturnToTitle: () => void;
};

export function renderTitleScreen(container: HTMLElement, options: TitleScreenOptions): void {
  const {
    content,
    availability,
    galleryCounts,
    problems,
    problemsExpanded,
    errorMessage,
    onToggleProblems,
    onContinue,
    onStartNewCampaign,
    onOpenLoadDialog,
    onOpenGallery,
    onStartPracticeBattle,
  } = options;

  const shell = createElement('div', 'game-shell title-shell');

  const topBar = createElement('header', 'top-bar');
  const headingGroup = createElement('div', 'heading-group');
  headingGroup.append(
    createElement('span', 'emblem-mark'),
    createElement('h1', 'screen-title', content.name),
  );
  topBar.append(headingGroup);

  const topControls = createElement('div', 'top-controls');
  const problemsControl = createProblemsControl(problems, problemsExpanded, onToggleProblems);
  if (problemsControl !== null) {
    topControls.append(problemsControl);
  }
  topBar.append(topControls);
  shell.append(topBar);

  const stage = createElement('section', 'title-stage');
  const card = createElement('div', 'title-card');

  const header = createElement('div', 'title-card-header');
  header.append(
    createElement('div', 'emblem'),
    createElement('h2', 'title-main-heading', content.name),
    createElement(
      'p',
      'title-subtitle',
      hasScenarioChoice(content)
        ? `共 ${content.scenarios!.length} 個劇本`
        : content.campaign?.scenario.name ?? formatWording(content, 'title-practice-subtitle'),
    ),
  );
  card.append(header);

  if (availability.campaignDisabledReason !== null) {
    const notice = createElement('div', 'title-warning-banner');
    notice.setAttribute('role', 'alert');
    notice.append(
      createElement('strong', 'title-warning-heading', '戰略模式暫時無法使用'),
      createElement('p', 'title-warning-text', availability.campaignDisabledReason),
    );
    card.append(notice);
  }

  if (errorMessage !== null) {
    const errorBanner = createElement('div', 'title-error-banner');
    errorBanner.setAttribute('role', 'alert');
    errorBanner.textContent = errorMessage;
    card.append(errorBanner);
  }

  const menu = createElement('div', 'title-menu');

  const continueButton = createButton({
    className: 'title-menu-button primary-button',
    disabled: !availability.canContinue,
    focusKey: 'title-continue',
    onClick: onContinue,
  });
  continueButton.append(
    createElement('span', 'title-button-label', '繼續遊戲'),
    createElement('span', 'title-button-note', availability.continueHint ?? '載入最新自動存檔'),
  );

  const newGameButton = createButton({
    className: 'title-menu-button secondary-button',
    disabled: !availability.canStartNewCampaign,
    focusKey: 'title-new-game',
    onClick: onStartNewCampaign,
  });
  newGameButton.append(
    createElement('span', 'title-button-label', '開始新局'),
    createElement(
      'span',
      'title-button-note',
      content.campaign !== null
        ? hasScenarioChoice(content)
          ? `從 ${content.scenarios!.length} 個劇本中選擇`
          : `遊玩情境「${content.campaign.scenario.name}」`
        : '戰略內容未載入',
    ),
  );

  const loadButton = createButton({
    className: 'title-menu-button secondary-button',
    disabled: !availability.canLoadSave,
    focusKey: 'title-load-save',
    onClick: onOpenLoadDialog,
  });
  loadButton.append(
    createElement('span', 'title-button-label', '讀取存檔'),
    createElement('span', 'title-button-note', '從自動存檔、手動欄位或匯入檔案繼續'),
  );

  const practiceButton = createButton({
    className: 'title-menu-button secondary-button',
    disabled: !availability.canPracticeBattle,
    focusKey: 'title-practice',
    onClick: onStartPracticeBattle,
  });
  practiceButton.append(
    createElement('span', 'title-button-label', formatWording(content, 'title-practice-label')),
    createElement('span', 'title-button-note', formatWording(content, 'title-practice-note')),
  );

  const galleryButton = createButton({
    className: 'title-menu-button secondary-button',
    focusKey: 'title-gallery',
    onClick: onOpenGallery,
  });
  const { unlockedPictures, totalPictures, unlockedOfficers, totalOfficers } = galleryCounts;
  galleryButton.append(
    createElement('span', 'title-button-label', '圖鑑'),
    createElement(
      'span',
      'title-button-note',
      isAdventureAvailable(content)
        ? formatWording(content, 'title-gallery-note', {
            unlockedPictures: String(unlockedPictures),
            totalPictures: String(totalPictures),
            unlockedOfficers: String(unlockedOfficers),
            totalOfficers: String(totalOfficers),
          })
        : formatWording(content, 'title-gallery-officers-note', {
            unlocked: String(unlockedOfficers),
            total: String(totalOfficers),
          }),
    ),
  );

  menu.append(continueButton, newGameButton, loadButton, galleryButton, practiceButton);
  card.append(menu);
  stage.append(card);
  shell.append(stage);

  container.replaceChildren(shell);
}

function describeActionPoints(power: number, content: GameContent): string {
  const { maximumActionPoints, powerPerActionPoint } = content.campaign!.settings;
  const { points } = calculateActionPoints(power, content);
  return formatWording(content, 'title-intro-action-points', {
    points: String(points),
    step: String(powerPerActionPoint),
    maximum: String(maximumActionPoints),
  });
}

export function renderScenarioIntroScreen(
  container: HTMLElement,
  options: ScenarioIntroOptions,
): void {
  const {
    content,
    problems,
    problemsExpanded,
    onToggleProblems,
    onConfirmStart,
    onSelectScenario,
    onReturnToTitle,
  } = options;
  const campaign = content.campaign;
  if (campaign === null) {
    onReturnToTitle();
    return;
  }

  const { scenario, settings } = campaign;
  const playerFaction = content.factions.find((entry) => entry.id === scenario.playerFactionId);
  const startingFaction = scenario.startingFactions.find(
    (entry) => entry.factionId === scenario.playerFactionId,
  );

  const shell = createElement('div', 'game-shell title-shell');
  const topBar = createElement('header', 'top-bar');
  const headingGroup = createElement('div', 'heading-group');
  headingGroup.append(
    createElement('span', 'emblem-mark'),
    createElement('h1', 'screen-title', `${content.name}｜新局介紹`),
  );
  topBar.append(headingGroup);

  const topControls = createElement('div', 'top-controls');
  const problemsControl = createProblemsControl(problems, problemsExpanded, onToggleProblems);
  if (problemsControl !== null) {
    topControls.append(problemsControl);
  }
  topBar.append(topControls);
  shell.append(topBar);

  const stage = createElement('section', 'title-stage');
  const card = createElement('div', 'intro-card');
  if (hasScenarioChoice(content)) {
    const choices = createElement('div', 'scenario-choices');
    choices.setAttribute('role', 'group');
    choices.setAttribute('aria-label', '選擇劇本');
    for (const { campaign: choice } of content.scenarios!) {
      const isSelected = choice.scenario.id === scenario.id;
      const button = createButton({
        className: isSelected ? 'primary-button' : 'secondary-button',
        text: choice.scenario.name,
        focusKey: `intro-scenario-${choice.scenario.id}`,
        onClick: () => onSelectScenario(choice.scenario.id),
      });
      button.setAttribute('aria-pressed', String(isSelected));
      choices.append(button);
    }
    card.append(choices);
  }
  card.append(
    createElement('div', 'emblem'),
    createElement('h2', 'intro-heading', scenario.name),
    createElement('p', 'intro-body', scenario.introduction),
  );

  const goals = describeCampaignGoals(content, null);
  const statsList = createElement('dl', 'intro-stats-grid');
  const entries: Array<[string, string]> = [
    [
      formatWording(content, 'title-intro-faction-label'),
      playerFaction?.name ?? scenario.playerFactionId,
    ],
    [
      formatWording(content, 'title-intro-goal-label'),
      goals.provinceNames.length > 0
        ? `於第 ${settings.finalTurn} 回合前佔領${goals.provinceNames.join('、')}`
        : formatWording(content, 'title-intro-goal-value', {
            turns: String(settings.finalTurn),
            count: String(scenario.provinces.length),
          }),
    ],
    ['每回合行動', describeActionPoints(startingFaction?.power ?? 0, content)],
    [
      '起始局勢',
      startingFaction !== undefined
        ? formatWording(content, 'title-intro-situation', {
            provinces: String(startingFaction.provinceIds.length),
            power: String(startingFaction.power),
            gold: formatInteger(startingFaction.gold),
          })
        : formatWording(content, 'title-intro-provinces-only', {
            count: String(scenario.provinces.length),
          }),
    ],
  ];
  if (goals.protectedNames.length > 0) {
    const separator = goals.protectedNames.length > 1 ? '任何一人' : '';
    entries.push(['失敗條件', `${goals.protectedNames.join('、')}${separator}被俘`]);
  }
  for (const [label, value] of entries) {
    const item = createElement('div', 'intro-stat-item');
    item.append(createElement('dt', 'intro-stat-label', label), createElement('dd', 'intro-stat-value', value));
    statsList.append(item);
  }
  card.append(statsList);

  const actions = createElement('div', 'intro-actions');
  actions.append(
    createButton({
      className: 'primary-button',
      text: formatWording(content, 'title-intro-start-button'),
      focusKey: 'intro-start-campaign',
      onClick: onConfirmStart,
    }),
    createButton({
      className: 'secondary-button',
      text: '返回標題',
      focusKey: 'intro-return-title',
      onClick: onReturnToTitle,
    }),
  );
  card.append(actions);
  stage.append(card);
  shell.append(stage);

  container.replaceChildren(shell);
}

export function renderEndingScreen(container: HTMLElement, options: EndingScreenOptions): void {
  const { content, state, strategyEngine, logEntries, onReturnToTitle } = options;
  const campaign = content.campaign;
  const outcome = state.outcome ?? { result: 'defeat', reason: 'no-provinces' };
  const display = formatCampaignOutcome(outcome, state, content);
  const playerFactionId = campaign?.scenario.playerFactionId ?? '';
  const summary =
    campaign !== null ? strategyEngine.summarizeFaction(state, playerFactionId, content) : null;
  const totalProvinces = campaign?.scenario.provinces.length ?? state.provinces.length;
  const officerCount = state.officers.filter(
    (officer) => officer.factionId === playerFactionId && officer.status === 'serving',
  ).length;

  const shell = createElement('div', 'game-shell title-shell');
  const topBar = createElement('header', 'top-bar');
  const headingGroup = createElement('div', 'heading-group');
  headingGroup.append(
    createElement('span', 'emblem-mark'),
    createElement('h1', 'screen-title', `${content.name}｜結局`),
  );
  topBar.append(headingGroup);
  shell.append(topBar);

  const stage = createElement('section', 'title-stage');
  const card = createElement('div', `ending-card ${display.isVictory ? 'is-victory' : 'is-defeat'}`);
  card.append(
    createElement('h2', 'ending-headline', display.headline),
    createElement('p', 'ending-reason', display.reasonText),
    createElement('p', 'ending-turn-summary', display.turnSummary),
  );

  const statsList = createElement('dl', 'intro-stats-grid');
  const items: Array<[string, string]> = [
    ['經過回合', `第 ${state.turn} 回合`],
    [
      formatWording(content, 'outcome-provinces-label'),
      formatWording(content, 'outcome-provinces-value', {
        owned: String(summary?.provinceIds.length ?? 0),
        total: String(totalProvinces),
      }),
    ],
    [formatWording(content, 'outcome-power-label'), formatInteger(summary?.power ?? 0)],
    ['最終金錢', formatInteger(summary?.gold ?? 0)],
    [
      formatWording(content, 'outcome-officers-label'),
      formatWording(content, 'outcome-officers-value', { count: String(officerCount) }),
    ],
  ];
  for (const [label, value] of items) {
    const item = createElement('div', 'intro-stat-item');
    item.append(createElement('dt', 'intro-stat-label', label), createElement('dd', 'intro-stat-value', value));
    statsList.append(item);
  }
  card.append(statsList);

  if (logEntries.length > 0) {
    const logBox = createElement('div', 'ending-log-box');
    logBox.append(createElement('h3', 'ending-log-title', formatWording(content, 'outcome-log-title')));
    const list = createElement('ol', 'ending-log-list');
    for (const entry of logEntries.slice(0, 6)) {
      list.append(createElement('li', 'ending-log-item', entry.text));
    }
    logBox.append(list);
    card.append(logBox);
  }

  const actions = createElement('div', 'intro-actions');
  actions.append(
    createButton({
      className: 'primary-button',
      text: '回到標題',
      focusKey: 'ending-return-title',
      onClick: onReturnToTitle,
    }),
  );
  card.append(actions);
  stage.append(card);
  shell.append(stage);

  container.replaceChildren(shell);
}
