import type { ItemStack, PersonalSkill } from '../../../source/contracts/adventure.ts';
import type { GameContent } from '../../../source/contracts/content.ts';
import type {
  DuelCommand,
  DuelEngine,
  DuelEstimate,
  DuelEvent,
  DuelFighter,
  DuelSetup,
  DuelState,
  DuelStep,
} from '../../../source/contracts/duel.ts';

function nextRandom(seed: number): { value: number; nextSeed: number } {
  const nextSeed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return { value: nextSeed / 4294967296, nextSeed };
}

function findNextActiveFighterId(fighters: DuelFighter[]): string | null {
  const alive = fighters.filter((entry) => entry.health > 0);
  if (alive.length === 0) return null;
  alive.sort((left, right) => {
    if (left.nextActionAt !== right.nextActionAt) return left.nextActionAt - right.nextActionAt;
    if (left.side !== right.side) return left.side === 'enemy' ? -1 : 1;
    return left.fighterId.localeCompare(right.fighterId);
  });
  return alive[0]!.fighterId;
}

function calculateBaseDamage(
  attacker: DuelFighter,
  defender: DuelFighter,
  power: number,
  content: GameContent,
): number {
  const weight = content.adventure?.settings.duelDefenseWeight ?? 4;
  return (attacker.attack * power * 100) / (100 + defender.defense * weight);
}

function findSkillCooldown(fighter: DuelFighter, skillId: string): number {
  return fighter.cooldowns.find((entry) => entry.skillId === skillId)?.turnsLeft ?? 0;
}

function consumeHealingItem(
  healingItems: ItemStack[],
  usedItems: ItemStack[],
  itemId: string,
): void {
  const existing = healingItems.find((entry) => entry.itemId === itemId);
  if (existing !== undefined) {
    existing.count -= 1;
    if (existing.count <= 0) {
      const index = healingItems.indexOf(existing);
      if (index >= 0) healingItems.splice(index, 1);
    }
  }
  const used = usedItems.find((entry) => entry.itemId === itemId);
  if (used !== undefined) {
    used.count += 1;
  } else {
    usedItems.push({ itemId, count: 1 });
  }
}

export function createFakeDuelEngine(): DuelEngine {
  const engine: DuelEngine = {
    createDuel(setup: DuelSetup): DuelState {
      const fighters: DuelFighter[] = [
        ...setup.players.map((fighter) => ({
          ...structuredClone(fighter),
          side: 'player' as const,
          nextActionAt: fighter.wait,
          cooldowns: fighter.skills.map((skill) => ({ skillId: skill.id, turnsLeft: 0 })),
          isDefending: false,
          isProtected: false,
        })),
        ...setup.enemies.map((fighter) => ({
          ...structuredClone(fighter),
          side: 'enemy' as const,
          nextActionAt: fighter.wait,
          cooldowns: fighter.skills.map((skill) => ({ skillId: skill.id, turnsLeft: 0 })),
          isDefending: false,
          isProtected: false,
        })),
      ];
      return {
        fighters,
        activeFighterId: findNextActiveFighterId(fighters),
        randomState: setup.seed >>> 0,
        healingItems: setup.healingItems.map((entry) => ({ ...entry })),
        usedItems: [],
        outcome: null,
      };
    },

    listCommands(state: DuelState, content: GameContent): DuelCommand[] {
      if (state.outcome !== null || state.activeFighterId === null) return [];
      const active = state.fighters.find((entry) => entry.fighterId === state.activeFighterId);
      if (active === undefined || active.health <= 0) return [];

      const opponents = state.fighters.filter(
        (entry) => entry.side !== active.side && entry.health > 0,
      );
      const allies = state.fighters.filter(
        (entry) => entry.side === active.side && entry.health > 0,
      );
      const woundedAllies = allies.filter((entry) => entry.health < entry.maximumHealth);

      const commands: DuelCommand[] = [];
      for (const opponent of opponents) {
        commands.push({ kind: 'attack', targetId: opponent.fighterId });
      }

      for (const skill of active.skills) {
        if (findSkillCooldown(active, skill.id) > 0) continue;
        if (skill.kind === 'strike-one') {
          for (const opponent of opponents) {
            commands.push({ kind: 'skill', skillId: skill.id, targetId: opponent.fighterId });
          }
        } else if (skill.kind === 'strike-all') {
          if (opponents.length > 0) {
            commands.push({ kind: 'skill', skillId: skill.id, targetId: null });
          }
        } else if (skill.kind === 'heal-one') {
          for (const ally of woundedAllies) {
            commands.push({ kind: 'skill', skillId: skill.id, targetId: ally.fighterId });
          }
        } else if (skill.kind === 'protect-all') {
          commands.push({ kind: 'skill', skillId: skill.id, targetId: null });
        }
      }

      commands.push({ kind: 'defend' });

      if (active.side === 'player') {
        for (const stack of state.healingItems) {
          if (stack.count <= 0) continue;
          const item = content.adventure?.items.find((entry) => entry.id === stack.itemId);
          if (item === undefined || item.effect.kind !== 'heal-in-duel') continue;
          for (const ally of woundedAllies) {
            commands.push({
              kind: 'use-item',
              itemId: stack.itemId,
              targetId: ally.fighterId,
            });
          }
        }
      }

      return commands;
    },

    applyCommand(state: DuelState, command: DuelCommand, content: GameContent): DuelStep {
      const legalCommands = engine.listCommands(state, content);
      const isLegal = legalCommands.some((candidate) => {
        if (candidate.kind !== command.kind) return false;
        if (candidate.kind === 'defend') return true;
        if (candidate.kind === 'attack' && command.kind === 'attack') {
          return candidate.targetId === command.targetId;
        }
        if (candidate.kind === 'skill' && command.kind === 'skill') {
          return candidate.skillId === command.skillId && candidate.targetId === command.targetId;
        }
        if (candidate.kind === 'use-item' && command.kind === 'use-item') {
          return candidate.itemId === command.itemId && candidate.targetId === command.targetId;
        }
        return false;
      });
      if (!isLegal) {
        throw new Error('個人戰指令不合法');
      }

      const next = structuredClone(state);
      const active = next.fighters.find((entry) => entry.fighterId === next.activeFighterId)!;
      const events: DuelEvent[] = [];
      const settings = content.adventure?.settings;
      const defendShare = settings?.duelDefendShare ?? 0.5;
      const missChance = settings?.duelMissChance ?? 0.08;
      const criticalChance = settings?.duelCriticalChance ?? 0.1;
      const criticalMultiplier = settings?.duelCriticalMultiplier ?? 1.5;
      const randomMinimum = settings?.duelRandomMinimum ?? 0.9;
      const randomMaximum = settings?.duelRandomMaximum ?? 1.1;

      const applyStrike = (
        target: DuelFighter,
        power: number,
        skillName: string | null,
      ): void => {
        const hitRoll = nextRandom(next.randomState);
        next.randomState = hitRoll.nextSeed;
        if (hitRoll.value < missChance) {
          events.push({
            kind: 'missed',
            sourceId: active.fighterId,
            targetId: target.fighterId,
            skillName,
          });
          return;
        }
        const isCritical = hitRoll.value >= missChance && hitRoll.value < missChance + criticalChance;
        const varianceRoll = nextRandom(next.randomState);
        next.randomState = varianceRoll.nextSeed;
        const variance = randomMinimum + varianceRoll.value * (randomMaximum - randomMinimum);
        let damage = calculateBaseDamage(active, target, power, content) * variance;
        if (isCritical) damage *= criticalMultiplier;
        let isReduced = false;
        if (target.isDefending) {
          damage *= defendShare;
          target.isDefending = false;
          isReduced = true;
        } else if (target.isProtected) {
          damage *= 0.5;
          target.isProtected = false;
          isReduced = true;
        }
        const rounded = Math.max(1, Math.round(damage));
        target.health = Math.max(0, target.health - rounded);
        events.push({
          kind: 'damage',
          sourceId: active.fighterId,
          targetId: target.fighterId,
          amount: rounded,
          skillName,
          isCritical,
          isReduced,
        });
        if (target.health === 0) {
          events.push({ kind: 'fell', fighterId: target.fighterId });
        }
      };

      active.isDefending = false;
      let usedSkillId: string | null = null;

      if (command.kind === 'attack') {
        const target = next.fighters.find((entry) => entry.fighterId === command.targetId)!;
        applyStrike(target, 1, null);
      } else if (command.kind === 'skill') {
        const skill: PersonalSkill = active.skills.find((entry) => entry.id === command.skillId)!;
        usedSkillId = skill.id;
        if (skill.kind === 'strike-one') {
          const target = next.fighters.find((entry) => entry.fighterId === command.targetId)!;
          applyStrike(target, skill.power, skill.name);
        } else if (skill.kind === 'strike-all') {
          const targets = next.fighters.filter(
            (entry) => entry.side !== active.side && entry.health > 0,
          );
          for (const target of targets) {
            applyStrike(target, skill.power, skill.name);
          }
        } else if (skill.kind === 'heal-one') {
          const target = next.fighters.find((entry) => entry.fighterId === command.targetId)!;
          const amount = Math.min(
            target.maximumHealth - target.health,
            Math.round(target.maximumHealth * skill.power),
          );
          target.health += amount;
          events.push({
            kind: 'healed',
            sourceId: active.fighterId,
            targetId: target.fighterId,
            amount,
            sourceName: skill.name,
          });
        } else if (skill.kind === 'protect-all') {
          for (const ally of next.fighters) {
            if (ally.side === active.side && ally.health > 0) {
              ally.isProtected = true;
            }
          }
          events.push({
            kind: 'party-protected',
            sourceId: active.fighterId,
            skillName: skill.name,
          });
        }
      } else if (command.kind === 'defend') {
        active.isDefending = true;
        events.push({ kind: 'defending', fighterId: active.fighterId });
      } else if (command.kind === 'use-item') {
        const item = content.adventure?.items.find((entry) => entry.id === command.itemId);
        const share = item?.effect.kind === 'heal-in-duel' ? item.effect.share : 0.5;
        const target = next.fighters.find((entry) => entry.fighterId === command.targetId)!;
        const amount = Math.min(
          target.maximumHealth - target.health,
          Math.round(target.maximumHealth * share),
        );
        target.health += amount;
        consumeHealingItem(next.healingItems, next.usedItems, command.itemId);
        events.push({
          kind: 'healed',
          sourceId: active.fighterId,
          targetId: target.fighterId,
          amount,
          sourceName: item?.name ?? command.itemId,
        });
      }

      for (const cooldown of active.cooldowns) {
        if (cooldown.skillId === usedSkillId) {
          const skill = active.skills.find((entry) => entry.id === usedSkillId);
          cooldown.turnsLeft = skill?.cooldown ?? 3;
        } else if (cooldown.turnsLeft > 0) {
          cooldown.turnsLeft -= 1;
        }
      }
      active.nextActionAt += active.wait;

      const alivePlayers = next.fighters.filter((entry) => entry.side === 'player' && entry.health > 0);
      const aliveEnemies = next.fighters.filter((entry) => entry.side === 'enemy' && entry.health > 0);
      if (aliveEnemies.length === 0) {
        next.outcome = 'victory';
        next.activeFighterId = null;
        events.push({ kind: 'duel-ended', outcome: 'victory' });
      } else if (alivePlayers.length === 0) {
        next.outcome = 'defeat';
        next.activeFighterId = null;
        events.push({ kind: 'duel-ended', outcome: 'defeat' });
      } else {
        next.activeFighterId = findNextActiveFighterId(next.fighters);
      }

      return { state: next, events };
    },

    chooseCommand(state: DuelState, content: GameContent): DuelCommand {
      const commands = engine.listCommands(state, content);
      if (commands.length === 0) {
        throw new Error('沒有可選擇的個人戰指令');
      }
      const active = state.fighters.find((entry) => entry.fighterId === state.activeFighterId)!;
      const allies = state.fighters.filter((entry) => entry.side === active.side && entry.health > 0);
      const lowAlly = allies.find((entry) => entry.health < entry.maximumHealth * 0.5);

      if (lowAlly !== undefined) {
        const healSkill = commands.find((command) => {
          if (command.kind !== 'skill' || command.targetId !== lowAlly.fighterId) return false;
          const skill = active.skills.find((entry) => entry.id === command.skillId);
          return skill?.kind === 'heal-one';
        });
        if (healSkill !== undefined) return healSkill;

        const healItem = commands.find(
          (command) => command.kind === 'use-item' && command.targetId === lowAlly.fighterId,
        );
        if (healItem !== undefined) return healItem;
      }

      const averageHealthShare =
        allies.reduce((sum, ally) => sum + ally.health / Math.max(1, ally.maximumHealth), 0) /
        Math.max(1, allies.length);
      const anyProtected = allies.some((ally) => ally.isProtected);
      if (averageHealthShare < 0.7 && !anyProtected) {
        const protectCommand = commands.find((command) => {
          if (command.kind !== 'skill') return false;
          const skill = active.skills.find((entry) => entry.id === command.skillId);
          return skill?.kind === 'protect-all';
        });
        if (protectCommand !== undefined) return protectCommand;
      }

      let bestCommand: DuelCommand | null = null;
      let bestScore = -1;
      for (const command of commands) {
        if (command.kind !== 'attack' && command.kind !== 'skill') continue;
        const estimate = engine.estimateDamage(state, command, content);
        if (estimate === null) continue;
        const expected = (estimate.minimum + estimate.maximum) / 2;
        if (expected > bestScore) {
          bestScore = expected;
          bestCommand = command;
        }
      }
      return bestCommand ?? commands[0]!;
    },

    previewTurnOrder(state: DuelState, count: number): string[] {
      if (count <= 0) return [];
      const clones = state.fighters
        .filter((entry) => entry.health > 0)
        .map((entry) => ({
          fighterId: entry.fighterId,
          side: entry.side,
          wait: entry.wait,
          nextActionAt: entry.nextActionAt,
        }));
      const order: string[] = [];
      for (let step = 0; step < count && clones.length > 0; step += 1) {
        clones.sort((left, right) => {
          if (left.nextActionAt !== right.nextActionAt) return left.nextActionAt - right.nextActionAt;
          if (left.side !== right.side) return left.side === 'enemy' ? -1 : 1;
          return left.fighterId.localeCompare(right.fighterId);
        });
        const nextFighter = clones[0]!;
        order.push(nextFighter.fighterId);
        nextFighter.nextActionAt += nextFighter.wait;
      }
      return order;
    },

    estimateDamage(state: DuelState, command: DuelCommand, content: GameContent): DuelEstimate | null {
      const active = state.fighters.find((entry) => entry.fighterId === state.activeFighterId);
      if (active === undefined) return null;
      const settings = content.adventure?.settings;
      const randomMinimum = settings?.duelRandomMinimum ?? 0.9;
      const randomMaximum = settings?.duelRandomMaximum ?? 1.1;

      if (command.kind === 'attack') {
        const target = state.fighters.find((entry) => entry.fighterId === command.targetId);
        if (target === undefined) return null;
        const base = calculateBaseDamage(active, target, 1, content);
        return {
          minimum: Math.max(1, Math.round(base * randomMinimum)),
          maximum: Math.max(1, Math.round(base * randomMaximum)),
        };
      }

      if (command.kind === 'skill') {
        const skill = active.skills.find((entry) => entry.id === command.skillId);
        if (skill === undefined) return null;
        if (skill.kind === 'strike-one') {
          const target = state.fighters.find((entry) => entry.fighterId === command.targetId);
          if (target === undefined) return null;
          const base = calculateBaseDamage(active, target, skill.power, content);
          return {
            minimum: Math.max(1, Math.round(base * randomMinimum)),
            maximum: Math.max(1, Math.round(base * randomMaximum)),
          };
        }
        if (skill.kind === 'strike-all') {
          const enemies = state.fighters.filter(
            (entry) => entry.side !== active.side && entry.health > 0,
          );
          if (enemies.length === 0) return null;
          const bases = enemies.map((enemy) => calculateBaseDamage(active, enemy, skill.power, content));
          const minimumBase = Math.min(...bases);
          const maximumBase = Math.max(...bases);
          return {
            minimum: Math.max(1, Math.round(minimumBase * randomMinimum)),
            maximum: Math.max(1, Math.round(maximumBase * randomMaximum)),
          };
        }
      }

      return null;
    },
  };

  return engine;
}
