import type { GameContent } from '../contracts/content.ts';
import type { ProvinceIntelligence } from '../contracts/strategy.ts';
import { formatWording } from '../content/wording.ts';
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
      formatWording(content, 'scouting-strength-line', {
        strength: formatInteger(intelligence.strength),
        reserves: formatInteger(intelligence.reserves),
        garrison: formatInteger(garrisonTroops),
      }),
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
      : [
          formatWording(content, 'scouting-talent-entry', {
            name: character.name,
            troop: findTroopName(content, character.troopTypeId),
            leadership: String(character.leadership),
          }),
        ];
  });
  card.append(
    list,
    createElement(
      'p',
      'scouted-talents',
      talents.length === 0
        ? formatWording(content, 'scouting-no-talents')
        : formatWording(content, 'scouting-talents-list', { talents: talents.join('、') }),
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
      formatWording(content, 'scouting-cost-line', {
        actionPoints: String(preview.actionPointCost),
        gold: formatInteger(preview.goldCost),
        remainingActionPoints: String(preview.remainingActionPoints),
        remainingGold: formatInteger(preview.remainingGold),
        turns: String(preview.turns),
      }),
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
