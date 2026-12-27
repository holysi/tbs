import type { GameContent } from '../../contracts/content.ts';
import type { DuelCommand, DuelState } from '../../contracts/duel.ts';
import { adventureContent } from './adventure.ts';
import { damage } from './damage.ts';

export function participants(state: DuelState) {
  const living = state.fighters.filter(entry => entry.health > 0);
  const source = living.find(entry => entry.fighterId === state.activeFighterId);
  if (!source || state.outcome) throw new Error('目前無人可以行動。');
  const enemies = living.filter(entry => entry.side !== source.side);
  const wounded = living.filter(entry => entry.side === source.side && entry.health < entry.maximumHealth);
  return { source, enemies, wounded };
}

export function listCommands(state: DuelState, content: GameContent): DuelCommand[] {
  const { items } = adventureContent(content);
  if (state.outcome) return [];
  const { source, enemies, wounded } = participants(state);
  const commands: DuelCommand[] = enemies.map(target => ({ kind: 'attack', targetId: target.fighterId }));
  if (source.skill && !source.cooldownLeft) {
    const { kind } = source.skill;
    if (kind === 'strike-all' || kind === 'protect-all') commands.push({ kind: 'skill', targetId: null });
    else for (const target of kind === 'heal-one' ? wounded : enemies) {
      commands.push({ kind: 'skill', targetId: target.fighterId });
    }
  }
  commands.push({ kind: 'defend' });
  if (source.side === 'player') {
    for (const { itemId, count } of state.healingItems) {
      if (count < 1 || !items.some(item => item.id === itemId && item.effect.kind === 'heal-in-duel')) continue;
      for (const target of wounded) commands.push({ kind: 'use-item', itemId, targetId: target.fighterId });
    }
  }
  return commands;
}

export function validate(state: DuelState, command: DuelCommand, content: GameContent) {
  const valid = listCommands(state, content).some(option => {
    if (option.kind !== command.kind) return false;
    if (option.kind === 'defend') return true;
    if (command.kind === 'defend' || command.targetId !== option.targetId) return false;
    return option.kind !== 'use-item' || (command.kind === 'use-item' && command.itemId === option.itemId);
  });
  if (!valid) throw new Error('目前不能使用這個個人戰指令或目標。');
}

export function estimateDamage(state: DuelState, command: DuelCommand, content: GameContent) {
  validate(state, command, content);
  const { source, enemies } = participants(state);
  if (command.kind === 'defend' || command.kind === 'use-item') return null;
  if (command.kind === 'skill' && !source.skill?.kind.startsWith('strike')) return null;
  const targets = enemies.filter(target => command.targetId === null || target.fighterId === command.targetId);
  const power = command.kind === 'skill' ? source.skill!.power : 1;
  const { settings } = adventureContent(content);
  const amounts = (roll: number) => targets.map(target => damage(source, target, settings, power, roll));
  return { minimum: Math.min(...amounts(settings.duelRandomMinimum)),
    maximum: Math.max(...amounts(settings.duelRandomMaximum)) };
}

export function chooseCommand(state: DuelState, content: GameContent): DuelCommand {
  const { settings } = adventureContent(content);
  const { source, enemies, wounded } = participants(state);
  const skill = source.cooldownLeft ? null : source.skill;
  const roll = (settings.duelRandomMinimum + settings.duelRandomMaximum) / 2;
  const targets = enemies.sort((first, second) => first.health - second.health);
  const best = targets.map(target => {
    const ordinary = damage(source, target, settings, 1, roll);
    const special = skill?.kind === 'strike-one' ? damage(source, target, settings, skill.power, roll) : 0;
    const command: DuelCommand = { kind: special > ordinary ? 'skill' : 'attack', targetId: target.fighterId };
    return { command, amount: Math.max(ordinary, special), health: target.health };
  });
  const finalBlow = best.find(entry => entry.amount >= entry.health);
  if (finalBlow) return finalBlow.command;
  if (skill?.kind === 'strike-all') {
    const amounts = targets.map(target => damage(source, target, settings, skill.power, roll));
    if (amounts.some((amount, index) => amount >= targets[index]!.health) ||
      amounts.reduce((sum, amount) => sum + amount, 0) > Math.max(...best.map(entry => entry.amount))) {
      return { kind: 'skill', targetId: null };
    }
  }
  const patient = wounded.sort((first, second) =>
    first.health / first.maximumHealth - second.health / second.maximumHealth)[0];
  if (patient && patient.health < patient.maximumHealth * 0.5) {
    if (skill?.kind === 'heal-one') return { kind: 'skill', targetId: patient.fighterId };
    if (source.side === 'player' && patient.health < patient.maximumHealth * 0.4) {
      const item = listCommands(state, content).find(option =>
        option.kind === 'use-item' && option.targetId === patient.fighterId);
      if (item) return item;
    }
  }
  return best[0]!.command;
}
