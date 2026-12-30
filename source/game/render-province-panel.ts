import { formatWording } from '../content/wording.ts';
import { formatInteger } from './battle-formatters.ts';
import { createButton, createElement } from './element-helpers.ts';
import { buildProvinceAdventureSection } from './render-adventure-panels.ts';
import { buildScoutingSection } from './render-scouting-panel.ts';
import { buildReserveCard, buildStationSection } from './render-station-section.ts';
import type { StrategyScreenOptions } from './render-strategy-screen.ts';
import { buildProvinceTalentSection } from './render-talent-panel.ts';
import {
  findFactionIntelligence,
  findFactionName,
  findProvinceName,
} from './strategy-formatters.ts';

function buildOwnActivities(provinceId: string, options: StrategyScreenOptions): HTMLElement {
  const { content, state, strategyEngine, adventurePanelState, adventurePanelCallbacks } = options;
  const talentSection = buildProvinceTalentSection(
    provinceId,
    state,
    content,
    strategyEngine,
    options.talentPanelState ?? { selectedSearcherId: null, confirmingSearch: false },
    options.talentPanelCallbacks ?? {
      onSelectSearcher() {},
      onRequestSearch() {},
      onCancelSearch() {},
      onConfirmSearch() {},
    },
  );
  if (adventurePanelState === undefined || adventurePanelCallbacks === undefined) return talentSection;
  return (
    buildProvinceAdventureSection(
      provinceId,
      state,
      content,
      strategyEngine,
      adventurePanelState,
      adventurePanelCallbacks,
      talentSection,
    ) ?? talentSection
  );
}

function buildAttackCard(provinceId: string, options: StrategyScreenOptions): HTMLElement {
  const { content, state, strategyEngine, onOpenSiege } = options;
  const { settings } = content.campaign!;
  const provinceName = findProvinceName(content, provinceId);
  const intelligence = strategyEngine.inspectProvince(state, provinceId, content);
  const { officerIds } = strategyEngine.summarizeProvince(state, provinceId, content);
  const attackerIds = strategyEngine.listAttackerIds(state, provinceId, content);
  const teams = strategyEngine.suggestTeams(state, attackerIds, content).slice(0, 1);
  const check = strategyEngine.checkCommand(state, { kind: 'attack', provinceId, teams }, content);
  const card = createElement('div', 'action-card attack-card');
  card.append(
    createElement('h3', 'action-card-title', `進攻「${provinceName}」`),
    createElement(
      'p',
      'action-cost-line',
      formatWording(content, 'province-attack-cost', {
        teams: String(settings.maximumSiegeTeams),
        power: String(settings.powerPerProvince),
      }),
    ),
    createElement(
      'div',
      'strength-compare-inline',
      officerIds.length === 0
        ? formatWording(content, 'province-attack-no-officers')
        : formatWording(content, 'province-attack-defenders', {
            count: String(officerIds.length),
            strength: intelligence === null ? '不明' : formatInteger(intelligence.strength),
          }),
    ),
  );
  if (intelligence === null) card.append(createElement('p', 'detail-hint', '尚未偵查，敵方戰力不明'));
  if (attackerIds.length === 0) {
    card.append(
      createElement('p', 'inline-error', formatWording(content, 'province-attack-no-attackers')),
    );
  } else if (!check.isAllowed) {
    card.append(createElement('p', 'inline-error', check.reason));
  }
  card.append(
    createButton({
      className: 'primary-button',
      text: formatWording(content, 'province-attack-button', {
        count: String(attackerIds.length),
      }),
      disabled: attackerIds.length === 0 || !check.isAllowed,
      focusKey: 'request-attack',
      onClick: () => onOpenSiege(provinceId),
    }),
  );
  return card;
}

export function buildProvinceDetailPanel(provinceId: string, options: StrategyScreenOptions): HTMLElement {
  const { content, state, strategyEngine } = options;
  const { scenario } = content.campaign!;
  const province = scenario.provinces.find((entry) => entry.id === provinceId);
  const container = createElement('div', 'detail-content');
  if (province === undefined) {
    container.append(createElement('p', 'detail-empty', formatWording(content, 'province-empty-hint')));
    return container;
  }
  const summary = strategyEngine.summarizeProvince(state, provinceId, content);
  const isPlayerOwned = summary.factionId === scenario.playerFactionId;
  const knownFaction = isPlayerOwned
    ? strategyEngine.summarizeFaction(state, summary.factionId, content)
    : findFactionIntelligence(state, summary.factionId, content, strategyEngine);
  const neighborNames = province.neighborIds.map((id) => findProvinceName(content, id)).join('、');
  container.append(
    createElement(
      'h2',
      'detail-heading',
      isPlayerOwned && summary.isCapital
        ? formatWording(content, 'province-heading-capital', { name: province.name })
        : province.name,
    ),
    createElement('p', 'detail-subtitle', `所屬勢力：${findFactionName(content, summary.factionId)}`),
    createElement('p', 'detail-description', province.description),
    createElement(
      'div',
      'detail-summary-list',
      formatWording(content, 'province-summary-line', {
        power: knownFaction === null ? '尚未偵查' : formatInteger(knownFaction.power),
        neighbors: neighborNames,
      }),
    ),
  );
  if (isPlayerOwned) {
    container.append(
      buildReserveCard(summary, content),
      buildStationSection(summary.officerIds, summary.officerSeats, options),
      buildOwnActivities(provinceId, options),
    );
    return container;
  }
  container.append(buildScoutingSection(provinceId, province.name, options));
  container.append(
    strategyEngine.listAttackableProvinceIds(state, content).includes(provinceId)
      ? buildAttackCard(provinceId, options)
      : createElement('p', 'detail-hint', formatWording(content, 'province-not-adjacent')),
  );
  return container;
}

export function buildRearPanel(options: StrategyScreenOptions): HTMLElement {
  const { content, state } = options;
  const { playerFactionId } = content.campaign!.scenario;
  const waiting = state.officers.filter(
    (entry) => entry.status === 'serving' && entry.factionId === playerFactionId && entry.locationProvinceId === '',
  );
  const container = createElement('div', 'detail-content');
  container.append(
    createElement('h2', 'detail-heading', '後方待命'),
    createElement(
      'p',
      'detail-subtitle',
      formatWording(content, 'province-rear-description'),
    ),
    buildStationSection(waiting.map((entry) => entry.officerId), null, options),
  );
  return container;
}
