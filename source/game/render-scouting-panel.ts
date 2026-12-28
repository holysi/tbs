import type { GameContent } from '../contracts/content.ts';
import type { ProvinceIntelligence } from '../contracts/strategy.ts';
import { formatInteger } from './battle-formatters.ts';
import { createButton, createElement } from './element-helpers.ts';
import type { StrategyScreenOptions } from './render-strategy-screen.ts';
import { summarizeScoutAction } from './strategy-formatters.ts';

function findTroopName(content: GameContent, troopTypeId: string): string {
  return content.troopTypes.find((entry) => entry.id === troopTypeId)?.name ?? '';
}

function buildIntelligence(intelligence: ProvinceIntelligence, garrisonTroops: number, content: GameContent): HTMLElement {
  const card = createElement('div', 'action-card scouting-card');
  card.append(
    createElement('h3', 'action-card-title', `敵情（有效至第 ${intelligence.untilTurn} 回合）`),
  );
  card.append(
    createElement(
      'p',
      'action-cost-line',
      `守軍戰力 ${formatInteger(intelligence.strength)}｜預備兵 ${formatInteger(intelligence.reserves)}｜守備隊 ${formatInteger(garrisonTroops)}`,
    ),
  );
  const list = createElement('ul', 'scouted-officer-list');
  for (const officer of intelligence.officers) {
    const item = createElement('li', 'scouted-officer-item');
    item.append(
      createElement(
        'span',
        'scouted-officer-name',
        `${officer.name}（${findTroopName(content, officer.troopTypeId)}）`,
      ),
      createElement(
        'span',
        'scouted-officer-meta',
        `等級 ${officer.level}｜兵力 ${formatInteger(officer.troops)}｜${officer.isReady ? '可出戰' : '無法出戰'}`,
      ),
    );
    list.append(item);
  }
  const talents = intelligence.talentIds.flatMap((officerId) => {
    const character = content.characters.find((entry) => entry.id === officerId);
    return character === undefined
      ? []
      : [`${character.name}（${findTroopName(content, character.troopTypeId)}，統御 ${character.leadership}）`];
  });
  card.append(
    list,
    createElement(
      'p',
      'scouted-talents',
      talents.length === 0 ? '目前沒有在野武將' : `在野武將：${talents.join('、')}`,
    ),
  );
  return card;
}

export function buildScoutingSection(
  provinceId: string,
  provinceName: string,
  options: StrategyScreenOptions,
): HTMLElement {
  const { content, state, strategyEngine, pendingConfirmation, onSetPendingConfirmation } = options;
  const intelligence = strategyEngine.inspectProvince(state, provinceId, content);
  if (intelligence !== null) {
    const { garrisonTroops } = strategyEngine.summarizeProvince(state, provinceId, content);
    return buildIntelligence(intelligence, garrisonTroops, content);
  }

  const preview = summarizeScoutAction(state, provinceId, content, strategyEngine);
  const card = createElement('div', 'action-card scouting-card');
  card.append(
    createElement('h3', 'action-card-title', `偵查「${provinceName}」`),
    createElement(
      'p',
      'action-cost-line',
      `花費：${preview.actionPointCost} 點行動、金錢 ${formatInteger(preview.goldCost)}（剩餘 ${preview.remainingActionPoints} 點、${formatInteger(preview.remainingGold)} 金）｜效果：查看敵將、戰力、國力和在野武將，維持 ${preview.turns} 回合`,
    ),
  );
  if (!preview.check.isAllowed) {
    card.append(createElement('p', 'inline-error', preview.check.reason));
  }
  const isConfirming =
    preview.check.isAllowed &&
    pendingConfirmation?.kind === 'scout' &&
    pendingConfirmation.provinceId === provinceId;
  if (!isConfirming) {
    card.append(
      createButton({
        className: 'secondary-button compact-button',
        text: '派人偵查',
        disabled: !preview.check.isAllowed,
        focusKey: 'request-scout',
        onClick: () => onSetPendingConfirmation({ kind: 'scout', provinceId }),
      }),
    );
    return card;
  }
  const buttons = createElement('div', 'inline-confirm-actions');
  buttons.append(
    createButton({
      className: 'primary-button compact-button',
      text: '確認偵查',
      focusKey: 'confirm-scout',
      onClick: () => options.onConfirmScout?.(provinceId),
    }),
    createButton({
      className: 'secondary-button compact-button',
      text: '取消',
      focusKey: 'cancel-scout',
      onClick: () => onSetPendingConfirmation(null),
    }),
  );
  card.append(buttons);
  return card;
}
