import type { CollectionReading } from '../contracts/collection.ts';
import type { GameContent } from '../contracts/content.ts';
import { isAdventureAvailable } from './adventure-formatters.ts';
import { formatWording } from '../content/wording.ts';
import { getSurnameInitial } from './battle-formatters.ts';
import { focusFirstInDialog } from './dialog-focus.ts';
import { createButton, createElement } from './element-helpers.ts';
import {
  buildOfficerGroups,
  buildOfficerProfile,
  buildPictureEntries,
  countGallery,
  type OfficerProfile,
  type PictureEntry,
} from './gallery-entries.ts';
import { createPictureShowcaseBox } from './render-story-gallery-overlays.ts';

type GalleryTab = 'pictures' | 'officers';

type GalleryPreview = { kind: GalleryTab; id: string };

export type GalleryViewOptions = {
  content: GameContent;
  contentAddress: string;
  reading: CollectionReading;
  onClose: () => void;
};

export type GalleryView = {
  element: HTMLElement;
  closePreview(): boolean;
};

export const galleryCloseKey = 'gallery-dialog-close';

function createThumbnail(
  className: string,
  imageAddress: string | null,
  displayName: string,
  content: Pick<GameContent, 'wording'>,
): HTMLElement {
  const box = createElement('div', `gallery-thumbnail-box ${className}`);
  box.append(
    createElement('span', 'gallery-thumbnail-fallback', getSurnameInitial(displayName, content)),
  );
  if (imageAddress !== null) {
    const image = document.createElement('img');
    image.className = 'gallery-thumbnail-image';
    image.alt = '';
    image.loading = 'lazy';
    image.addEventListener('error', () => image.remove());
    image.src = imageAddress;
    box.append(image);
  }
  return box;
}

function createLockedCard(className: string, label: string): HTMLElement {
  const card = createElement('div', 'gallery-card is-locked');
  const silhouette = createElement('div', `gallery-silhouette ${className}`);
  silhouette.setAttribute('aria-hidden', 'true');
  silhouette.append(createElement('span', 'gallery-silhouette-mark', '？'));
  card.append(silhouette, createElement('div', 'gallery-card-title', label));
  return card;
}

function createDialog(className: string, label: string): HTMLElement {
  const dialog = createElement('div', className);
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', label);
  return dialog;
}

function createOfficerProfileBody(
  profile: OfficerProfile,
  content: Pick<GameContent, 'wording'>,
): HTMLElement {
  const body = createElement('div', 'gallery-profile');
  const details = createElement('div', 'gallery-profile-details');
  details.append(
    createElement('h2', 'picture-fullscreen-title', profile.displayName),
    createElement('p', 'gallery-profile-subtitle', `${profile.factionName}｜${profile.troopTypeName}`),
  );
  const scores = createElement('dl', 'officer-stats-grid');
  for (const [label, value] of profile.scores) {
    const cell = createElement('div', 'officer-stat-cell');
    cell.append(
      createElement('dt', 'officer-stat-label', label),
      createElement('dd', 'officer-stat-value', String(value)),
    );
    scores.append(cell);
  }
  details.append(scores);
  if (profile.skills.length > 0) {
    details.append(createElement('h3', 'gallery-profile-heading', '個人技能'));
    const list = createElement('ul', 'gallery-skill-list');
    for (const skill of profile.skills) {
      const item = createElement('li', 'gallery-skill-item');
      const condition = skill.familiarity === 0 ? '一開始就會' : `熟悉度 ${skill.familiarity}`;
      item.append(
        createElement('strong', '', `${skill.name}（${condition}）`),
        createElement('p', 'gallery-card-description', skill.description),
      );
      list.append(item);
    }
    details.append(list);
  }
  body.append(
    createThumbnail('gallery-profile-portrait', profile.portraitAddress, profile.displayName, content),
    details,
  );
  return body;
}

export function createGalleryView(options: GalleryViewOptions): GalleryView {
  const { content, contentAddress, reading, onClose } = options;
  const { collection, problem } = reading;
  const counts = countGallery(collection, content);
  const element = createElement('div', 'modal-backdrop');
  const hasPictures = isAdventureAvailable(content);
  let tab: GalleryTab = hasPictures ? 'pictures' : 'officers';
  let preview: GalleryPreview | null = null;
  let listPosition = 0;

  function openPreview(id: string): void {
    listPosition = element.querySelector<HTMLElement>('.gallery-scroll-area')?.scrollTop ?? 0;
    preview = { kind: tab, id };
    render('gallery-preview-back');
  }

  function closePreview(): boolean {
    if (preview === null) return false;
    const { kind, id } = preview;
    preview = null;
    render(`gallery-${kind}-${id}`);
    const list = element.querySelector<HTMLElement>('.gallery-scroll-area');
    if (list !== null) list.scrollTop = listPosition;
    return true;
  }

  function createTab(target: GalleryTab, text: string): HTMLElement {
    return createButton({
      className: tab === target ? 'primary-button' : 'secondary-button',
      text,
      focusKey: `gallery-tab-${target}`,
      ariaPressed: tab === target,
      onClick() {
        tab = target;
        render(`gallery-tab-${target}`);
      },
    });
  }

  function createPictureList(): HTMLElement {
    const entries = buildPictureEntries(collection, content, contentAddress);
    if (entries.length === 0) {
      return createElement('p', 'detail-hint', '目前沒有可收錄的劇情圖。');
    }
    const grid = createElement('div', 'gallery-grid gallery-scroll-area');
    for (const entry of entries) {
      if (!entry.isUnlocked) {
        grid.append(createLockedCard('is-picture', entry.displayName));
        continue;
      }
      const card = createButton({
        className: 'gallery-card is-unlocked',
        focusKey: `gallery-pictures-${entry.pictureId}`,
        ariaLabel: `鑑賞：${entry.displayName}`,
        onClick: () => openPreview(entry.pictureId),
      });
      card.append(
        createThumbnail('is-picture', entry.imageAddress, entry.displayName, content),
        createElement('div', 'gallery-card-title', entry.displayName),
        createElement('p', 'gallery-card-description', entry.description),
      );
      grid.append(card);
    }
    return grid;
  }

  function createOfficerList(): HTMLElement {
    const list = createElement('div', 'gallery-officer-list gallery-scroll-area');
    for (const group of buildOfficerGroups(collection, content, contentAddress)) {
      const section = createElement('section', 'gallery-officer-group');
      const heading = createElement(
        'h3',
        'gallery-group-heading',
        `${group.factionName}　${group.unlockedCount} / ${group.officers.length}`,
      );
      heading.style.borderColor = group.factionColor;
      const grid = createElement('div', 'gallery-officer-grid');
      for (const officer of group.officers) {
        if (!officer.isUnlocked) {
          grid.append(createLockedCard('is-officer', officer.displayName));
          continue;
        }
        const card = createButton({
          className: 'gallery-card is-unlocked',
          focusKey: `gallery-officers-${officer.officerId}`,
          ariaLabel: formatWording(content, 'gallery-officer-aria-label', {
            name: officer.displayName,
          }),
          onClick: () => openPreview(officer.officerId),
        });
        card.append(
          createThumbnail('is-officer', officer.portraitAddress, officer.displayName, content),
          createElement('div', 'gallery-card-title', officer.displayName),
          createElement('p', 'gallery-card-description', officer.troopTypeName),
        );
        grid.append(card);
      }
      section.append(heading, grid);
      list.append(section);
    }
    return list;
  }

  function createListDialog(): HTMLElement {
    const dialog = createDialog('modal-dialog adventure-modal-dialog gallery-dialog', '圖鑑');
    const header = createElement('div', 'modal-header-row');
    header.append(
      createElement('h2', 'modal-title', '圖鑑'),
      createButton({
        className: 'secondary-button compact-button',
        text: '關閉（Esc）',
        focusKey: galleryCloseKey,
        onClick: onClose,
      }),
    );
    const tabs = createElement('div', 'gallery-tabs');
    if (hasPictures) {
      tabs.append(createTab('pictures', `劇情圖 ${counts.unlockedPictures} / ${counts.totalPictures}`));
    }
    tabs.append(
      createTab(
        'officers',
        formatWording(content, 'gallery-officers-tab', {
          unlocked: String(counts.unlockedOfficers),
          total: String(counts.totalOfficers),
        }),
      ),
    );
    const hint =
      tab === 'pictures'
        ? '在任何一局看過的劇情圖都會留在這裡。'
        : formatWording(content, 'gallery-officers-hint');
    dialog.append(header, tabs, createElement('p', 'gallery-hint', hint));
    if (problem !== null) dialog.append(createElement('p', 'inline-error', problem));
    dialog.append(tab === 'pictures' ? createPictureList() : createOfficerList());
    return dialog;
  }

  function createPictureBody(entry: PictureEntry): HTMLElement[] {
    return [
      createPictureShowcaseBox(entry.imageAddress, entry.displayName, content),
      createElement('h2', 'picture-fullscreen-title', entry.displayName),
      createElement('p', 'picture-fullscreen-description', entry.description),
    ];
  }

  function createPreviewDialog({ kind, id }: GalleryPreview): HTMLElement | null {
    const picture =
      kind === 'pictures'
        ? buildPictureEntries(collection, content, contentAddress).find((entry) => entry.pictureId === id)
        : undefined;
    const profile =
      kind === 'officers' ? buildOfficerProfile(id, collection, content, contentAddress) : null;
    const displayName = picture?.displayName ?? profile?.displayName;
    if (displayName === undefined) return null;
    const dialog = createDialog('picture-fullscreen-dialog', displayName);
    if (picture !== undefined) dialog.append(...createPictureBody(picture));
    if (profile !== null) dialog.append(createOfficerProfileBody(profile, content));
    const actions = createElement('div', 'modal-actions');
    actions.append(
      createButton({
        className: 'primary-button',
        text: '返回圖鑑',
        focusKey: 'gallery-preview-back',
        onClick: closePreview,
      }),
    );
    dialog.append(actions);
    return dialog;
  }

  function render(focusKey: string | null): void {
    const previewDialog = preview === null ? null : createPreviewDialog(preview);
    const dialog = previewDialog ?? createListDialog();
    element.className =
      previewDialog === null ? 'modal-backdrop' : 'modal-backdrop picture-fullscreen-backdrop';
    element.replaceChildren(dialog);
    if (focusKey !== null) focusFirstInDialog(dialog, focusKey);
  }

  render(null);
  return { element, closePreview };
}
