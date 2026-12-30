import type { DuelEngine, DuelEvent, DuelFighter, DuelSide, DuelState } from '../../contracts/duel.ts';
import { nextRandom } from '../shared/random.ts';
import { adventureContent, addItems } from './adventure.ts';
import { chooseCommand, estimateDamage, listCommands, participants, validate } from './commands.ts';
import { damage, type ProtectedFighter } from './damage.ts';
import { formatWording } from '../../content/wording.ts';

function nextFighter(fighters: DuelFighter[]) {
  return fighters.filter(entry => entry.health > 0).sort((first, second) =>
    first.nextActionAt - second.nextActionAt || Number(first.side === 'enemy') - Number(second.side === 'enemy'))[0];
}

function advance(state: DuelState) {
  const alive = (side: DuelSide) => state.fighters.some(entry => entry.side === side && entry.health > 0);
  state.outcome = !alive('player') ? 'defeat' : !alive('enemy') ? 'victory' : null;
  const next = state.outcome ? null : nextFighter(state.fighters);
  state.activeFighterId = next?.fighterId ?? null;
  if (next) next.isDefending = false;
}

export const duelEngine: DuelEngine = {
  createDuel(setup, content) {
    adventureContent(content);
    const team = (side: DuelSide): DuelFighter[] => (side === 'player' ? setup.players : setup.enemies)
      .map(entry => ({ ...entry, side, nextActionAt: entry.wait,
        cooldowns: entry.skills.map(skill => ({ skillId: skill.id, turnsLeft: 0 })), isDefending: false, isProtected: false }));
    const fighters = [...team('player'), ...team('enemy')];
    if (new Set(fighters.map(entry => entry.fighterId)).size !== fighters.length) throw new Error('參戰者代號重複。');
    if (fighters.some(entry => entry.wait <= 0)) throw new Error('待機時間必須大於零。');
    const state: DuelState = { fighters, activeFighterId: null, outcome: null, randomState: setup.seed >>> 0,
      healingItems: structuredClone(setup.healingItems), usedItems: [] };
    advance(state);
    return state;
  },
  listCommands, chooseCommand, estimateDamage,
  previewTurnOrder(state, count) {
    const order: string[] = [];
    const fighters = state.fighters.map(entry => ({ ...entry }));
    while (!state.outcome && order.length < count) {
      const next = nextFighter(fighters);
      if (!next) break;
      order.push(next.fighterId);
      next.nextActionAt += next.wait;
    }
    return order;
  },
  applyCommand(previous, command, content) {
    validate(previous, command, content);
    const { settings, items } = adventureContent(content);
    const state = structuredClone(previous);
    const events: DuelEvent[] = [];
    const { source, enemies, wounded } = participants(state);
    const sourceId = source.fighterId;
    const skill = command.kind === 'skill' ? source.skills.find(entry => entry.id === command.skillId) : null;
    function draw() {
      const random = nextRandom(state.randomState);
      state.randomState = random.nextState;
      return random.value;
    }
    function strike(target: ProtectedFighter) {
      const details = { sourceId, targetId: target.fighterId, skillName: skill?.name ?? null };
      const roll = settings.duelRandomMinimum + draw() * (settings.duelRandomMaximum - settings.duelRandomMinimum);
      const fate = draw();
      if (fate < settings.duelMissChance) {
        events.push({ kind: 'missed', ...details });
        return;
      }
      const isCritical = fate < settings.duelMissChance + settings.duelCriticalChance;
      const amount = damage(source, target, settings, skill?.power ?? 1, roll, isCritical);
      const isReduced = target.isDefending || target.isProtected;
      target.health -= amount;
      target.isDefending = target.isProtected = false;
      delete target.protectionPower;
      events.push({ kind: 'damage', ...details, amount, isCritical, isReduced });
      if (!target.health) events.push({ kind: 'fell', fighterId: target.fighterId });
    }
    function heal(targetId: string, share: number, sourceName: string) {
      const target = wounded.find(entry => entry.fighterId === targetId)!;
      const amount = Math.min(target.maximumHealth - target.health, Math.round(target.maximumHealth * share));
      target.health += amount;
      events.push({ kind: 'healed', sourceId, targetId, amount, sourceName });
    }
    if (command.kind === 'defend') {
      source.isDefending = true;
      events.push({ kind: 'defending', fighterId: sourceId });
    } else if (command.kind === 'use-item') {
      const item = items.find(entry => entry.id === command.itemId);
      if (item?.effect.kind !== 'heal-in-duel') throw new Error(formatWording(content, 'rule-healing-item-unusable'));
      heal(command.targetId, item.effect.share, item.name);
      const stack = state.healingItems.find(entry => entry.itemId === item.id && entry.count > 0)!;
      stack.count--;
      state.healingItems = state.healingItems.filter(entry => entry.count > 0);
      addItems(state.usedItems, item.id, 1);
    } else if (skill?.kind === 'heal-one') {
      heal(command.targetId!, skill.power, skill.name);
    } else if (skill?.kind === 'protect-all') {
      for (const ally of state.fighters) {
        if (ally.side === source.side && ally.health > 0) {
          Object.assign(ally, { isProtected: true, protectionPower: skill.power });
        }
      }
      events.push({ kind: 'party-protected', sourceId, skillName: skill.name });
    } else {
      for (const target of enemies) {
        if (command.targetId === null || command.targetId === target.fighterId) strike(target);
      }
    }
    for (const cooldown of source.cooldowns) {
      cooldown.turnsLeft = cooldown.skillId === skill?.id ? skill.cooldown : Math.max(0, cooldown.turnsLeft - 1);
    }
    source.nextActionAt += source.wait;
    advance(state);
    if (state.outcome) events.push({ kind: 'duel-ended', outcome: state.outcome });
    return { state, events };
  },
};
