import type { BattleEngine, BattleOutcome, BattleStep, BattleUnit } from '../../contracts/battle.ts';
import { createBattle } from './create-battle.ts';
import { chooseCommand } from './choose-command.ts';
import { listCommands } from './commands.ts';
import { estimateDamage, offensiveTrait } from './damage.ts';
import { resolveAttack } from './resolve-attack.ts';
import { nextUnit, previewTurnOrder, waitTime } from './turns.ts';
import { findUnit, troopType } from './units.ts';
import { formatWording } from '../../content/wording.ts';

function outcome(units: BattleUnit[], next: BattleUnit | null): BattleOutcome | null {
  const totals = {
    attacker: { current: 0, starting: 0 },
    defender: { current: 0, starting: 0 },
  };
  for (const unit of units) {
    totals[unit.side].current += unit.troops;
    totals[unit.side].starting += unit.startingTroops;
  }
  const { attacker, defender } = totals;
  if (!attacker.current) return { winner: 'defender', reason: 'all-routed' };
  if (!defender.current) return { winner: 'attacker', reason: 'all-routed' };
  if (next) return null;
  const wins = attacker.current / attacker.starting > defender.current / defender.starting;
  return { winner: wins ? 'attacker' : 'defender', reason: 'remaining-troops' };
}

const applyCommand: BattleEngine['applyCommand'] = (previous, command, content) => {
  if (previous.outcome) throw new Error(formatWording(content, 'rule-battle-over'));
  const allowed = listCommands(previous, content).some(entry =>
    entry.kind === command?.kind && (!('targetUnitId' in entry) ||
      ('targetUnitId' in command && entry.targetUnitId === command.targetUnitId)));
  if (!allowed) throw new Error('目前無法執行這項指令或選擇此目標');
  const trait = troopType(findUnit(previous, previous.activeUnitId), content).trait;
  const step: BattleStep = command.kind === 'attack' || (command.kind === 'trait' && offensiveTrait(trait.kind))
    ? resolveAttack(previous, command.targetUnitId, command.kind === 'trait', content)
    : { state: { ...previous, units: previous.units.map(unit => ({ ...unit })) }, events: [] };
  const { state, events } = step;
  const source = findUnit(state, state.activeUnitId);
  if (command.kind === 'retreat') {
    state.outcome = { winner: 'defender', reason: 'retreat' };
  } else {
    if (command.kind === 'wait') {
      events.push({ kind: 'waited', sourceUnitId: source.unitId });
    } else if (command.kind === 'trait' && !offensiveTrait(trait.kind)) {
      const target = findUnit(state, command.targetUnitId);
      const pair = { sourceUnitId: source.unitId, targetUnitId: target.unitId };
      if (trait.kind === 'guard-ally') {
        target.guardedByUnitId = source.unitId;
        events.push({ kind: 'guard-prepared', ...pair });
      } else {
        target.isShielded = true;
        events.push({ kind: 'shield-prepared', ...pair });
      }
    }
    source.cooldownLeft = command.kind === 'trait' ? trait.cooldown : Math.max(0, source.cooldownLeft - 1);
    source.actionsLeft--;
    source.nextActionAt += waitTime(source, content);
    const next = nextUnit(state.units);
    state.outcome = outcome(state.units, next);
    state.activeUnitId = next?.unitId ?? null;
  }
  if (state.outcome) {
    state.activeUnitId = null;
    events.push({ kind: 'battle-ended', outcome: state.outcome });
  }
  return { state, events };
};

export const battleEngine: BattleEngine = {
  createBattle, listCommands, applyCommand, chooseCommand, previewTurnOrder, estimateDamage,
};
