import type { GameContent } from '../contracts/content.ts';
import type { SiegeTeamView, SiegeView, StrategyState } from '../contracts/strategy.ts';
import { formatInteger, getSurnameInitial } from './battle-formatters.ts';
import { createButton, createElement, createPortraitBox } from './element-helpers.ts';
import { resolveOfficerAppearance } from './officer-tile.ts';
import { findFactionName, findOfficerName, findProvinceName } from './strategy-formatters.ts';

export type SiegeRoundOverlayOptions = {
  content: GameContent;
  contentAddress: string;
  state: StrategyState;
  siege: SiegeView;
  roundLines: string[];
  selectedTeamIndex: number;
  errorMessage: string | null;
  onSelectTeam: (index: number) => void;
  onFight: (isDelegated: boolean) => void;
  onWithdraw: () => void;
};

function buildTeamCard(
  options: SiegeRoundOverlayOptions,
  team: SiegeTeamView,
  index: number,
  isOwn: boolean,
): HTMLElement {
  const { content, contentAddress, state, siege, selectedTeamIndex, onSelectTeam } = options;
  const isFighting = !team.isDefeated && (isOwn ? index === selectedTeamIndex : team.isNext);
  const isVisible = team.troops !== null || team.isDefeated;
  const status = team.isDefeated ? '已敗退' : isFighting ? '上場' : '待命';
  const className = `siege-card ${isFighting ? 'is-fighting' : ''} ${team.isDefeated ? 'is-defeated' : ''}`;
  const card =
    isOwn && !team.isDefeated && !team.isGarrison
      ? createButton({
          className,
          focusKey: `siege-round-team-${index}`,
          ariaPressed: isFighting,
          onClick: () => onSelectTeam(index),
        })
      : createElement('div', className);
  const header = createElement('span', 'siege-card-header');
  header.append(
    createElement('strong', '', team.isGarrison ? '守備隊' : `第 ${index + 1} 隊`),
    createElement('span', `roster-status-tag ${isFighting ? 'is-ready-tag' : 'is-busy-tag'}`, status),
  );
  const faces = createElement('span', 'siege-card-faces');
  if (team.isGarrison) {
    faces.append(createElement('small', '', '城兵和預備兵，武將全部敗退後上場'));
  } else {
    for (const officerId of team.officerIds) {
      const face = createElement('span', 'siege-card-face');
      const factionId = state.officers.find((entry) => entry.officerId === officerId)?.factionId ?? siege.enemyFactionId;
      const name = findOfficerName(state, content, officerId);
      const { portraitAddress, factionColor } = resolveOfficerAppearance(content, contentAddress, officerId, factionId);
      face.append(
        isVisible
          ? createPortraitBox(portraitAddress, getSurnameInitial(name, content), factionColor)
          : createPortraitBox(null, '？', factionColor),
        createElement('small', '', isVisible ? name : '？'),
      );
      faces.append(face);
    }
  }
  const troopsText = team.isDefeated ? '不能再上場' : team.troops === null ? '兵力不明' : `兵力 ${formatInteger(team.troops)}`;
  card.append(header, faces, createElement('span', 'siege-card-troops', troopsText));
  return card;
}

export function createSiegeRoundOverlay(options: SiegeRoundOverlayOptions): HTMLElement {
  const { content, siege, roundLines, errorMessage, onFight, onWithdraw } = options;
  const isAttack = siege.playerSide === 'attacker';
  const backdrop = createElement('div', 'modal-backdrop');
  const dialog = createElement('div', 'modal-dialog siege-dialog');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', '選擇上場隊伍');
  dialog.append(
    createElement(
      'h2',
      'modal-title',
      `「${findProvinceName(content, siege.provinceId)}」攻城戰｜第 ${siege.round} 輪`,
    ),
    createElement(
      'p',
      'modal-subtitle',
      '選擇這一輪上場的隊伍。獲勝的隊伍帶著剩下的兵力留下，下一輪可以續戰，也可以換隊。',
    ),
  );
  const versus = createElement('div', 'siege-versus');
  const buildSide = (title: string, teams: SiegeTeamView[], isOwn: boolean): HTMLElement => {
    const column = createElement('div', 'siege-side');
    column.append(
      createElement('h3', 'section-subheading', title),
      ...teams.map((team, index) => buildTeamCard(options, team, index, isOwn)),
    );
    return column;
  };
  versus.append(
    buildSide(`我方（${isAttack ? '攻城' : '守城'}）`, siege.ownTeams, true),
    createElement('span', 'siege-versus-mark', '對'),
    buildSide(
      `${findFactionName(content, siege.enemyFactionId)}（${isAttack ? '守城' : '攻城'}）`,
      siege.enemyTeams,
      false,
    ),
  );
  dialog.append(versus);
  if (roundLines.length > 0) {
    const list = createElement('ol', 'siege-round-list');
    for (const line of roundLines) list.append(createElement('li', '', line));
    dialog.append(list);
  }
  if (errorMessage !== null) {
    const error = createElement('p', 'inline-error', errorMessage);
    error.setAttribute('role', 'alert');
    dialog.append(error);
  }
  const actions = createElement('div', 'modal-actions');
  if (isAttack) {
    actions.append(
      createButton({
        className: 'danger-button',
        text: '撤退',
        focusKey: 'siege-withdraw',
        onClick: onWithdraw,
      }),
    );
  }
  actions.append(
    createButton({
      className: 'secondary-button',
      text: '委任電腦',
      focusKey: 'siege-delegate',
      onClick: () => onFight(true),
    }),
    createButton({
      className: 'primary-button',
      text: '親自指揮',
      focusKey: 'siege-fight',
      onClick: () => onFight(false),
    }),
  );
  dialog.append(actions);
  backdrop.append(dialog);
  return backdrop;
}
