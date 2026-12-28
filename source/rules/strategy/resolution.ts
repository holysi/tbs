import { triggerStory } from './story.ts';
import type { BattleState } from '../../contracts/battle.ts';
import type { GameContent } from '../../contracts/content.ts';
import type { StrategyStep } from '../../contracts/strategy.ts';
import { nextRandom } from '../shared/random.ts';
import { capture, conquer } from './conquest.ts';
import { matchesRoster, roster } from './deployment.ts';
import { gainQuietly, reward } from './experience.ts';
import { campaign, officer } from './forces.ts';

export function resolve(step: StrategyStep, battle: BattleState, content: GameContent) {
  const { state, events } = step;
  if (!state.pendingBattle || state.phase !== 'battle' || !battle.outcome) throw new Error('沒有可結算的已結束合戰。');
  for (const side of ['attacker', 'defender'] as const) {
    const ids = battle.units.filter(unit => unit.side === side).map(unit => unit.unitId);
    if (!matchesRoster(roster(state, side), ids)) throw new Error('合戰部隊與出戰名單不符。');
  }
  const { scenario, settings } = campaign(content);
  const player = scenario.playerFactionId;
  const { attackerFactionId, defenderFactionId, provinceId, playerSide } = state.pendingBattle;
  const isAutomatic = attackerFactionId !== player && defenderFactionId !== player;
  const winnerFactionId = battle.outcome.winner === 'attacker' ? attackerFactionId : defenderFactionId;
  events.push({ kind: 'battle-resolved', attackerFactionId, defenderFactionId, provinceId, winnerFactionId, isAutomatic });
  state.randomState = nextRandom(state.randomState).nextState;
  for (const unit of battle.units) {
    const officerId = unit.unitId;
    const entry = officer(state, officerId);
    if (unit.characterId !== officerId || !Number.isInteger(unit.troops) || unit.troops < 0 || unit.troops > entry.troops) {
      throw new Error('合戰武將或兵力與出戰資料不符。');
    }
    entry.troops = unit.troops;
    if (defenderFactionId === player && unit.side === 'defender' && entry.hasActed) {
      const delay = entry.troops ? 2 : Math.max(2, 1 + settings.restTurns);
      entry.availableFromTurn = Math.max(entry.availableFromTurn, state.turn + delay);
      events.push({ kind: 'officer-resting', officerId, availableFromTurn: entry.availableFromTurn });
      continue;
    }
    if (entry.troops) continue;
    if (winnerFactionId === player && entry.factionId !== player && !entry.isAnonymous && battle.outcome.reason !== 'retreat') {
      const random = nextRandom(state.randomState);
      state.randomState = random.nextState;
      if (random.value < settings.captureChance) {
        capture(step, entry, player);
        continue;
      }
      entry.availableFromTurn = state.turn + settings.returnDelayTurns;
    } else {
      entry.availableFromTurn = state.turn + 1 + settings.restTurns;
    }
    events.push({ kind: 'officer-resting', officerId, availableFromTurn: entry.availableFromTurn });
  }
  for (const side of ['attacker', 'defender'] as const) {
    const factionId = side === 'attacker' ? attackerFactionId : defenderFactionId;
    if (factionId === player) continue;
    const amount = settings.sortieExperience + (winnerFactionId === factionId ? settings.victoryExperience : 0);
    gainQuietly(state, roster(state, side), amount, content);
  }
  if (!isAutomatic) reward(step, roster(state, playerSide), winnerFactionId === player, content);
  if (winnerFactionId === attackerFactionId) conquer(step, content, false);
  state.pendingBattle = null;
  triggerStory(step, content);
  if (!state.outcome) state.phase = 'player-actions';
}
