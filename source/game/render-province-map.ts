import type { GameContent } from '../contracts/content.ts';
import type { OfficerState } from '../contracts/strategy.ts';
import { formatWording } from '../content/wording.ts';
import { formatInteger, resolvePortraitAddress } from './battle-formatters.ts';
import { findGoals } from './campaign-goals.ts';
import { createButton, createElement } from './element-helpers.ts';
import { enableMapDragging } from './map-panning.ts';
import { canPickOfficer, listRearOfficers } from './officer-list.ts';
import type { StrategyScreenOptions } from './render-strategy-screen.ts';
import { destinationLabels, listDestinations, type DestinationKind } from './station-targets.ts';

const svgNamespace = 'http://www.w3.org/2000/svg';

function appendMapImage(canvas: HTMLElement, address: string | null): void {
  if (address === null) return;
  const image = document.createElement('img');
  image.className = 'strategy-map-image';
  image.alt = '';
  image.hidden = true;
  image.addEventListener('load', () => {
    image.hidden = false;
  });
  image.addEventListener('error', () => {
    image.remove();
  });
  image.src = address;
  canvas.append(image);
  if (image.complete && image.naturalWidth > 0) image.hidden = false;
}

function createRoads(content: GameContent): SVGSVGElement {
  const { provinces } = content.campaign!.scenario;
  const roads = document.createElementNS(svgNamespace, 'svg');
  roads.setAttribute('class', 'strategy-map-lines');
  roads.setAttribute('viewBox', '0 0 100 100');
  roads.setAttribute('preserveAspectRatio', 'none');
  roads.setAttribute('aria-hidden', 'true');
  const drawnPairs = new Set<string>();
  for (const province of provinces) {
    for (const neighborId of province.neighborIds) {
      const pairKey = [province.id, neighborId].sort().join(':');
      const neighbor = provinces.find((entry) => entry.id === neighborId);
      if (drawnPairs.has(pairKey) || neighbor === undefined) continue;
      drawnPairs.add(pairKey);
      const line = document.createElementNS(svgNamespace, 'line');
      line.setAttribute('x1', String(province.mapPosition.horizontal));
      line.setAttribute('y1', String(province.mapPosition.vertical));
      line.setAttribute('x2', String(neighbor.mapPosition.horizontal));
      line.setAttribute('y2', String(neighbor.mapPosition.vertical));
      line.setAttribute('class', 'strategy-map-road');
      roads.append(line);
    }
  }
  return roads;
}

function createProvinceNode(
  provinceId: string,
  options: StrategyScreenOptions,
  destinations: Map<string, DestinationKind>,
  attackableIds: string[],
): HTMLElement {
  const { content, state, strategyEngine, selection, onSelectProvince, onSelectDestination } = options;
  const { scenario } = content.campaign!;
  const province = scenario.provinces.find((entry) => entry.id === provinceId)!;
  const summary = strategyEngine.summarizeProvince(state, provinceId, content);
  const owner = content.factions.find((entry) => entry.id === summary.factionId);
  const ownerName = owner?.name ?? summary.factionId;
  const isPlayerOwned = summary.factionId === scenario.playerFactionId;
  const isAttackable = attackableIds.includes(provinceId);
  const isSelected = selection.kind === 'province' && selection.provinceId === provinceId;
  const intelligence = strategyEngine.inspectProvince(state, provinceId, content);
  const isKnown = isPlayerOwned || intelligence !== null;
  const destination = destinations.get(provinceId);
  const isDimmed = destinations.size > 0 && destination === undefined && !isSelected;

  const count = summary.officerIds.length;
  const officersText = isPlayerOwned
    ? formatWording(content, 'province-map-officers-own', {
        count: String(count),
        seats: String(summary.officerSeats),
      })
    : count === 0
      ? formatWording(content, 'province-map-no-officers')
      : formatWording(content, 'province-map-officers-enemy', { count: String(count) });
  const isGoal = findGoals(content).provinceIds.includes(provinceId);
  const capitalBadge = formatWording(content, 'province-capital-badge');
  const reservesText = `預備 ${isKnown ? formatInteger(summary.reserves) : '？'}`;
  const node = createButton({
    className: [
      'province-node',
      isPlayerOwned ? 'is-player-province' : 'is-enemy-province',
      isAttackable ? 'is-attackable' : '',
      intelligence === null ? '' : 'is-scouted',
      isSelected ? 'is-selected' : '',
      destination === undefined ? '' : `is-destination-${destination}`,
      isDimmed ? 'is-dimmed' : '',
    ]
      .filter((part) => part !== '')
      .join(' '),
    focusKey: `province-${provinceId}`,
    ariaPressed: isSelected,
    ariaLabel: [
      province.name,
      `所屬 ${ownerName}`,
      summary.isCapital && isPlayerOwned ? capitalBadge : '',
      isGoal ? '目標' : '',
      officersText,
      reservesText,
      isAttackable ? '可進攻' : '',
      intelligence === null ? '' : '已偵查',
      destination === undefined ? '' : `可選擇${destinationLabels[destination]}`,
    ]
      .filter((part) => part !== '')
      .join('，'),
    onClick: () =>
      destination === undefined ? onSelectProvince(provinceId) : onSelectDestination(provinceId, destination),
  });
  node.style.left = `${province.mapPosition.horizontal}%`;
  node.style.top = `${province.mapPosition.vertical}%`;
  if (owner !== undefined) node.style.borderColor = owner.color;

  const header = createElement('div', 'province-node-header');
  const dot = createElement('span', 'province-faction-dot');
  dot.style.backgroundColor = owner?.color ?? '#6b6b6b';
  header.append(dot, createElement('span', 'province-node-name', province.name));
  if (summary.isCapital && isPlayerOwned) {
    header.append(createElement('span', 'province-capital-mark', capitalBadge));
  }
  if (isGoal) header.append(createElement('span', 'province-goal-mark', '目標'));
  node.append(
    header,
    createElement('span', 'province-node-faction', ownerName),
    createElement('span', 'province-node-force', officersText),
    createElement(
      'span',
      `province-node-force ${isKnown && summary.reserves > summary.reserveLimit ? 'is-over-limit' : ''}`,
      reservesText,
    ),
  );
  if (destination !== undefined) {
    node.append(createElement('span', `province-destination-badge is-${destination}`, destinationLabels[destination]));
  } else if (isPlayerOwned && summary.arrivingOfficerIds.length > 0) {
    node.append(createElement('span', 'province-arriving-badge', `${summary.arrivingOfficerIds.length} 人前來`));
  } else if (destinations.size === 0) {
    if (isAttackable) node.append(createElement('span', 'province-attackable-badge', '可進攻'));
    if (intelligence !== null) node.append(createElement('span', 'province-scouted-badge', '已偵查'));
  }
  return node;
}

function buildRearSign(waiting: OfficerState[], options: StrategyScreenOptions): HTMLElement {
  const count = waiting.length;
  const canStation = waiting.some((entry) => canPickOfficer(entry, options.state.turn));
  const hint = canStation ? '點此派駐' : '本回合已行動';
  const isSelected = options.selection.kind === 'rear';
  const sign = createButton({
    className: `rear-sign ${isSelected ? 'is-selected' : ''}`,
    focusKey: 'map-rear',
    ariaPressed: isSelected,
    ariaLabel: `後方待命 ${count} 人，${hint}`,
    onClick: options.onSelectRear,
  });
  sign.append(
    createElement('strong', 'rear-sign-name', '後方待命'),
    createElement('span', 'rear-sign-count', `${count} 人・${hint}`),
  );
  return sign;
}

export function buildMapPanel(options: StrategyScreenOptions): HTMLElement {
  const { content, contentAddress, state, strategyEngine, pickedOfficerIds } = options;
  const { scenario } = content.campaign!;
  const panel = createElement('section', 'strategy-map-panel');
  panel.setAttribute('aria-label', '戰略地圖');
  const viewport = createElement('div', 'strategy-map-viewport');
  const canvas = createElement('div', 'strategy-map-canvas');
  appendMapImage(canvas, resolvePortraitAddress(contentAddress, scenario.mapImage));
  canvas.append(createRoads(content));
  const destinations = listDestinations(state, pickedOfficerIds, content, strategyEngine);
  const attackableIds = strategyEngine.listAttackableProvinceIds(state, content);
  for (const { id } of scenario.provinces) {
    canvas.append(createProvinceNode(id, options, destinations, attackableIds));
  }
  viewport.append(canvas);
  enableMapDragging(viewport);
  panel.append(viewport);
  const waiting = listRearOfficers(state, content);
  if (waiting.length > 0) panel.append(buildRearSign(waiting, options));
  return panel;
}
