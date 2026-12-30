import type { GameContent } from '../contracts/content.ts';
import { formatWording } from '../content/wording.ts';
import { getSurnameInitial, resolvePortraitAddress } from './battle-formatters.ts';
import { createButton, createElement, createPortraitBox } from './element-helpers.ts';
import type { ActiveStoryView } from './story-queue.ts';

export type StoryOverlayOptions = {
  content: GameContent;
  contentAddress: string;
  view: ActiveStoryView;
  onAdvance: () => void;
  onSkipDialogue: () => void;
  onSelectChoice: (eventId: string, choiceId: string) => void;
};

function attachOptionalBackground(
  container: HTMLElement,
  contentAddress: string,
  backgroundPath: string,
): void {
  const address = resolvePortraitAddress(contentAddress, backgroundPath);
  if (address === null) return;
  const image = document.createElement('img');
  image.className = 'story-scene-background';
  image.alt = '';
  image.hidden = true;
  image.addEventListener('load', () => {
    image.hidden = false;
  });
  image.addEventListener('error', () => {
    image.remove();
  });
  image.src = address;
  container.append(image);
  if (image.complete && image.naturalWidth > 0) {
    image.hidden = false;
  }
}

export function createPictureShowcaseBox(
  imageAddress: string | null,
  pictureName: string,
  content: Pick<GameContent, 'wording'>,
): HTMLElement {
  const frame = createElement('div', 'picture-showcase-frame');
  const fallback = createElement('div', 'picture-showcase-fallback');
  fallback.append(
    createElement('span', 'picture-fallback-glyph', getSurnameInitial(pictureName, content)),
    createElement('span', 'picture-fallback-note', '圖片無法載入，以文字預覽代替'),
  );
  frame.append(fallback);

  if (imageAddress !== null) {
    const image = document.createElement('img');
    image.className = 'picture-showcase-image';
    image.alt = pictureName;
    image.hidden = true;
    image.addEventListener('load', () => {
      image.hidden = false;
      fallback.hidden = true;
    });
    image.addEventListener('error', () => {
      image.remove();
      fallback.hidden = false;
    });
    image.src = imageAddress;
    frame.append(image);
    if (image.complete && image.naturalWidth > 0) {
      image.hidden = false;
      fallback.hidden = true;
    }
  }
  return frame;
}

export function createStoryOverlay(options: StoryOverlayOptions): HTMLElement {
  const { content, contentAddress, view, onAdvance, onSkipDialogue, onSelectChoice } = options;

  if (view.kind === 'picture') {
    const picture = content.adventure?.pictures.find((entry) => entry.id === view.pictureId);
    const pictureName = picture?.name ?? view.pictureId;
    const pictureDescription = picture?.description ?? '';
    const imageAddress =
      picture === undefined ? null : resolvePortraitAddress(contentAddress, picture.image);

    const backdrop = createElement('div', 'modal-backdrop picture-fullscreen-backdrop');
    const dialog = createElement('div', 'picture-fullscreen-dialog');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-label', `取得獎勵圖片：${pictureName}`);

    dialog.append(
      createElement('div', 'picture-fullscreen-badge', '獲得獎勵圖片（已收錄至圖鑑）'),
      createPictureShowcaseBox(imageAddress, pictureName, content),
      createElement('h2', 'picture-fullscreen-title', pictureName),
      createElement('p', 'picture-fullscreen-description', pictureDescription),
    );
    const actions = createElement('div', 'modal-actions');
    actions.append(
      createButton({
        className: 'primary-button',
        text: '繼續',
        focusKey: 'story-picture-continue',
        onClick: onAdvance,
      }),
    );
    dialog.append(actions);
    backdrop.append(dialog);
    return backdrop;
  }

  if (view.kind === 'skill-unlocked') {
    const backdrop = createElement('div', 'modal-backdrop');
    const dialog = createElement('div', 'modal-dialog summary-dialog skill-unlocked-dialog');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-label', '解鎖新個人技能');

    dialog.append(
      createElement('div', 'skill-unlocked-badge', '個人技能解鎖'),
      createElement(
        'h2',
        'modal-title',
        view.title !== '' ? `${view.title}｜解鎖個人技能` : '解鎖新個人技能！',
      ),
      createElement(
        'p',
        'modal-subtitle',
        formatWording(content, 'story-skill-unlocked-subtitle'),
      ),
    );

    const list = createElement('ul', 'skill-unlocked-list');
    for (const skill of view.skills) {
      const item = createElement('li', 'skill-unlocked-item');
      const header = createElement('div', 'skill-unlocked-item-header');
      header.append(
        createElement('strong', 'skill-unlocked-name', `${skill.officerName}：「${skill.skillName}」`),
        createElement('span', 'skill-cooldown-tag', `冷卻 ${skill.cooldown} 次行動`),
      );
      item.append(header);
      if (skill.description !== '') {
        item.append(createElement('p', 'skill-unlocked-description', skill.description));
      }
      list.append(item);
    }
    dialog.append(list);

    const actions = createElement('div', 'modal-actions');
    actions.append(
      createButton({
        className: 'primary-button',
        text: '確認',
        focusKey: 'story-skill-unlocked-continue',
        onClick: onAdvance,
      }),
    );
    dialog.append(actions);
    backdrop.append(dialog);
    return backdrop;
  }

  if (view.kind === 'reward') {
    const backdrop = createElement('div', 'modal-backdrop');
    const dialog = createElement('div', 'modal-dialog summary-dialog');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-label', view.title !== '' ? `${view.title}｜獎勵` : '事件獎勵');

    dialog.append(
      createElement('h2', 'modal-title', view.title !== '' ? `${view.title}｜獲得獎勵` : '獲得獎勵'),
    );
    const list = createElement('ul', 'summary-event-list');
    for (const line of view.lines) {
      list.append(createElement('li', 'summary-event-item', line));
    }
    dialog.append(list);

    const actions = createElement('div', 'modal-actions');
    actions.append(
      createButton({
        className: 'primary-button',
        text: '確認',
        focusKey: 'story-reward-continue',
        onClick: onAdvance,
      }),
    );
    dialog.append(actions);
    backdrop.append(dialog);
    return backdrop;
  }

  const backdrop = createElement('div', 'modal-backdrop dialogue-backdrop');
  attachOptionalBackground(backdrop, contentAddress, view.background);

  if (view.kind === 'choice') {
    const dialog = createElement('div', 'modal-dialog dialogue-dialog story-choice-dialog');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-label', view.title !== '' ? view.title : '劇情選項');

    const topRow = createElement('div', 'dialogue-header');
    topRow.append(
      createElement('span', 'dialogue-event-title', view.title !== '' ? view.title : '劇情抉擇'),
      createElement('span', 'dialogue-progress', '請選擇回答'),
    );
    dialog.append(topRow);
    dialog.append(createElement('p', 'story-choice-prompt', view.prompt));

    const choicesList = createElement('div', 'story-choice-list');
    for (const choice of view.choices) {
      choicesList.append(
        createButton({
          className: 'story-choice-button',
          text: choice.text,
          focusKey: `story-choice-${choice.id}`,
          onClick: () => onSelectChoice(view.eventId, choice.id),
        }),
      );
    }
    dialog.append(choicesList);
    dialog.append(createElement('span', 'dialogue-hint', '此處為關鍵劇情選項，必須選擇後方可繼續。'));
    backdrop.append(dialog);
    return backdrop;
  }

  const dialog = createElement('div', 'modal-dialog dialogue-dialog');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', view.title !== '' ? view.title : '劇情對話');

  const topRow = createElement('div', 'dialogue-header');
  topRow.append(
    createElement('span', 'dialogue-event-title', view.title !== '' ? view.title : '事件對話'),
    createElement('span', 'dialogue-progress', `${view.lineNumber} / ${view.totalLines}`),
  );
  dialog.append(topRow);

  const body = createElement('div', view.isNarration ? 'dialogue-body is-narration' : 'dialogue-body');
  body.addEventListener('click', () => {
    onAdvance();
  });

  if (!view.isNarration && view.hasPortrait) {
    const character = content.characters.find((entry) => entry.id === view.line.characterId);
    const faction =
      character === undefined
        ? undefined
        : content.factions.find((entry) => entry.id === character.factionId);
    const portraitAddress =
      character === undefined ? null : resolvePortraitAddress(contentAddress, character.portrait);
    const speakerLabel = view.line.speakerName || character?.name || view.line.characterId;
    body.append(
      createPortraitBox(
        portraitAddress,
        getSurnameInitial(speakerLabel, content),
        faction?.color ?? '#6b6b6b',
      ),
    );
  }

  const speechColumn = createElement('div', 'dialogue-speech-column');
  if (!view.isNarration) {
    speechColumn.append(createElement('div', 'dialogue-speaker', view.line.speakerName));
  }
  speechColumn.append(createElement('p', 'dialogue-text', view.line.text));
  body.append(speechColumn);
  dialog.append(body);

  const footer = createElement('div', 'dialogue-footer');
  footer.append(
    createElement('span', 'dialogue-hint', '按 Enter、空白鍵或點擊對話框繼續；按 Esc 可略過本段對話。'),
  );
  const actions = createElement('div', 'modal-actions');
  actions.append(
    createButton({
      className: 'secondary-button',
      text: '略過對話',
      focusKey: 'dialogue-skip',
      onClick: onSkipDialogue,
    }),
    createButton({
      className: 'primary-button',
      text: view.isLastLine ? '完成' : '下一句',
      focusKey: 'dialogue-advance',
      onClick: onAdvance,
    }),
  );
  footer.append(actions);
  dialog.append(footer);
  backdrop.append(dialog);
  return backdrop;
}
