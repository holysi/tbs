import type { GameContent } from '../../contracts/content.ts';
import type { DuelCommand, DuelFighter, DuelState } from '../../contracts/duel.ts';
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

function readySkills(source: DuelFighter) {
  return source.skills.filter(skill => source.cooldowns.some(entry => entry.skillId === skill.id && !entry.turnsLeft));
}

export function listCommands(state: DuelState, content: GameContent): DuelCommand[] {
  const { items } = adventureContent(content);
  if (state.outcome) return [];
  const { source, enemies, wounded } = participants(state);
  const commands: DuelCommand[] = enemies.map(target => ({ kind: 'attack', targetId: target.fighterId }));
  for (const { kind, id: skillId } of readySkills(source)) {
    if (kind === 'strike-all' || kind === 'protect-all') commands.push({ kind: 'skill', skillId, targetId: null });
    else for (const target of kind === 'heal-one' ? wounded : enemies) {
      commands.push({ kind: 'skill', skillId, targetId: target.fighterId });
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
    if (option.kind === 'skill') return command.kind === 'skill' && command.skillId === option.skillId;
    return option.kind !== 'use-item' || (command.kind === 'use-item' && command.itemId === option.itemId);
  });
  if (!valid) throw new Error('目前不能使用這個個人戰指令或目標。');
}

export function estimateDamage(state: DuelState, command: DuelCommand, content: GameContent) {
  validate(state, command, content);
  const { source, enemies } = participants(state);
  if (command.kind === 'defend' || command.kind === 'use-item') return null;
  const skill = command.kind === 'skill' ? source.skills.find(entry => entry.id === command.skillId) : null;
  if (skill && !skill.kind.startsWith('strike')) return null;
  const targets = enemies.filter(target => command.targetId === null || target.fighterId === command.targetId);
  const power = skill?.power ?? 1;
  const { settings } = adventureContent(content);
  const amounts = (roll: number) => targets.map(target => damage(source, target, settings, power, roll));
  return { minimum: Math.min(...amounts(settings.duelRandomMinimum)),
    maximum: Math.max(...amounts(settings.duelRandomMaximum)) };
}

export function chooseCommand(state: DuelState, content: GameContent): DuelCommand {
  const { settings } = adventureContent(content);
  const { source, enemies, wounded } = participants(state);
  const skills = readySkills(source);
  const roll = (settings.duelRandomMinimum + settings.duelRandomMaximum) / 2;
  const targets = enemies.sort((first, second) => first.health - second.health);
  const attacks: { command: DuelCommand; amount: number; lethal: boolean }[] = [];
  const strikes = skills.filter(entry => entry.kind === 'strike-one');
  for (const target of targets) {
    const targetId = target.fighterId;
    const amount = damage(source, target, settings, 1, roll);
    attacks.push({ command: { kind: 'attack', targetId }, amount, lethal: amount >= target.health });
    for (const skill of strikes) {
      const amount = damage(source, target, settings, skill.power, roll);
      attacks.push({ command: { kind: 'skill', skillId: skill.id, targetId }, amount, lethal: amount >= target.health });
    }
  }
  for (const skill of skills.filter(entry => entry.kind === 'strike-all')) {
    const amounts = targets.map(target => damage(source, target, settings, skill.power, roll));
    attacks.push({ command: { kind: 'skill', skillId: skill.id, targetId: null },
      amount: amounts.reduce((sum, value) => sum + value, 0),
      lethal: amounts.some((value, index) => value >= targets[index]!.health) });
  }
  const strongest = [...attacks].sort((first, second) => second.amount - first.amount);
  const single = source.skills.length <= 1;
  const finishing = (single ? attacks : strongest).find(entry => entry.lethal);
  if (finishing) return finishing.command;
  const best = strongest[0]!;
  if (single && best.command.kind === 'skill' && best.command.targetId === null) return best.command;
  const patient = wounded.sort((first, second) =>
    first.health / first.maximumHealth - second.health / second.maximumHealth)[0];
  if (patient && patient.health < patient.maximumHealth * 0.5) {
    const heal = skills.filter(entry => entry.kind === 'heal-one').sort((first, second) => second.power - first.power)[0];
    if (heal) return { kind: 'skill', skillId: heal.id, targetId: patient.fighterId };
    if (source.side === 'player' && patient.health < patient.maximumHealth * 0.4) {
      const item = listCommands(state, content).find(option =>
        option.kind === 'use-item' && option.targetId === patient.fighterId);
      if (item) return item;
    }
  }
  const protect = skills.find(entry => entry.kind === 'protect-all');
  const allies = state.fighters.filter(entry => entry.side === source.side && entry.health > 0);
  if (protect && !allies.some(entry => entry.isProtected) &&
      allies.reduce((sum, entry) => sum + entry.health / entry.maximumHealth, 0) < allies.length * 0.7) {
    return { kind: 'skill', skillId: protect.id, targetId: null };
  }
  if (!single) return best.command;
  const weakest = targets[0]!.fighterId;
  return strongest.find(({ command }) => 'targetId' in command && command.targetId === weakest)!.command;
}
