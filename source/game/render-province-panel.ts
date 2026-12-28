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
      `每派一隊花 1 點行動，最多 ${settings.maximumSiegeTeams} 隊｜效果：開城後國力 +${settings.powerPerProvince}，最後獲勝的隊伍進駐`,
    ),
    createElement(
      'div',
      'strength-compare-inline',
      officerIds.length === 0
        ? '守軍：沒有武將，擊敗守備隊就能開城'
        : `守軍：${officerIds.length} 名武將，戰力 ${intelligence === null ? '不明' : formatInteger(intelligence.strength)}`,
    ),
  );
  if (intelligence === null) card.append(createElement('p', 'detail-hint', '尚未偵查，敵方戰力不明'));
  if (attackerIds.length === 0) {
    card.append(createElement('p', 'inline-error', '相鄰的我方城沒有可以出戰的武將。'));
  } else if (!check.isAllowed) {
    card.append(createElement('p', 'inline-error', check.reason));
  }
  card.append(
    createButton({
      className: 'primary-button',
      text: `編隊出兵（相鄰的城有 ${attackerIds.length} 人可出戰）`,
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
    container.append(createElement('p', 'detail-empty', '請在地圖點選領國，或於左側選擇武將。'));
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
      `${province.name}${isPlayerOwned && summary.isCapital ? '（主城）' : ''}`,
    ),
    createElement('p', 'detail-subtitle', `所屬勢力：${findFactionName(content, summary.factionId)}`),
    createElement('p', 'detail-description', province.description),
    createElement(
      'div',
      'detail-summary-list',
      `勢力國力：${knownFaction === null ? '尚未偵查' : formatInteger(knownFaction.power)}｜相鄰領國：${neighborNames}`,
    ),
  );
  if (isPlayerOwned) {
    container.append(
      buildReserveCard(summary),
      buildStationSection(summary.officerIds, summary.officerSeats, options),
      buildOwnActivities(provinceId, options),
    );
    return container;
  }
  container.append(buildScoutingSection(provinceId, province.name, options));
  container.append(
    strategyEngine.listAttackableProvinceIds(state, content).includes(provinceId)
      ? buildAttackCard(provinceId, options)
      : createElement('p', 'detail-hint', '此領國未與我方領國相鄰，目前無法直接進攻。'),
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
      '各城沒有空位時，武將會在這裡等候。可以做內政和鍛鍊，不能出征或守城，隨時可以派駐到有空位的城。',
    ),
    buildStationSection(waiting.map((entry) => entry.officerId), null, options),
  );
  return container;
}
