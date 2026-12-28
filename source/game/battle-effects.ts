import type { BattleEvent, BattleUnit } from '../contracts/battle.ts';
import type { EffectKind, GameContent } from '../contracts/content.ts';
import type { DuelEvent, DuelFighter } from '../contracts/duel.ts';
import type { SoundCue, SoundHits, SoundName } from '../contracts/sound.ts';
import { findLastImpact, readHitSeconds, type TimedHit } from './action-timing.ts';

const fallenDelaySeconds = 0.15;

export type EffectHit = {
  targetId: string;
  effect: EffectKind;
  isCritical: boolean;
  isMissed: boolean;
  isCounter: boolean;
};

export type EffectItem = {
  id: number;
  targetId: string;
  effect: EffectKind;
  isCritical: boolean;
  impactSeconds: number;
  strikes: number[];
};

export function describeBattleHits(
  events: BattleEvent[],
  units: BattleUnit[],
  content: GameContent,
): EffectHit[] {
  function findEffect(unitId: string, isTrait: boolean): EffectKind {
    const unit = units.find((entry) => entry.unitId === unitId);
    const troopType = content.troopTypes.find((entry) => entry.id === unit?.troopTypeId);
    if (troopType === undefined) return 'slash';
    return isTrait ? troopType.trait.effect : troopType.attackEffect;
  }
  const hits: EffectHit[] = [];
  for (const event of events) {
    if (event.kind === 'damage' || event.kind === 'missed') {
      hits.push({
        targetId: event.targetUnitId,
        effect: findEffect(event.sourceUnitId, event.isTrait),
        isCritical: event.kind === 'damage' && event.isCritical,
        isMissed: event.kind === 'missed',
        isCounter: event.isCounter,
      });
    } else if (event.kind === 'guard-prepared' || event.kind === 'shield-prepared') {
      hits.push({
        targetId: event.targetUnitId,
        effect: findEffect(event.sourceUnitId, true),
        isCritical: false,
        isMissed: false,
        isCounter: false,
      });
    }
  }
  return hits;
}

export function describeDuelHits(
  events: DuelEvent[],
  fighters: DuelFighter[],
  content: GameContent,
): EffectHit[] {
  function findEffect(skillName: string | null, fallback: EffectKind): EffectKind {
    const skill = content.adventure?.personalSkills.find((entry) => entry.name === skillName);
    return skill?.effect ?? fallback;
  }
  const hits: EffectHit[] = [];
  for (const event of events) {
    if (event.kind === 'damage' || event.kind === 'missed') {
      hits.push({
        targetId: event.targetId,
        effect: findEffect(event.skillName, 'slash'),
        isCritical: event.kind === 'damage' && event.isCritical,
        isMissed: event.kind === 'missed',
        isCounter: false,
      });
    } else if (event.kind === 'healed') {
      hits.push({
        targetId: event.targetId,
        effect: findEffect(event.sourceName, 'heal'),
        isCritical: false,
        isMissed: false,
        isCounter: false,
      });
    } else if (event.kind === 'defending') {
      hits.push({ targetId: event.fighterId, effect: 'guard', isCritical: false, isMissed: false, isCounter: false });
    } else if (event.kind === 'party-protected') {
      const side = fighters.find((entry) => entry.fighterId === event.sourceId)?.side;
      for (const fighter of fighters) {
        if (fighter.side !== side || fighter.health <= 0) continue;
        hits.push({
          targetId: fighter.fighterId,
          effect: findEffect(event.skillName, 'barrier'),
          isCritical: false,
          isMissed: false,
        isCounter: false,
        });
      }
    }
  }
  return hits;
}

export function createEffectItems(hits: TimedHit[], startingId: number): EffectItem[] {
  return hits
    .filter((hit) => !hit.isMissed)
    .map(({ targetId, effect, isCritical, impactSeconds, strikes }, index) => ({
      id: startingId + index,
      targetId,
      effect,
      isCritical,
      impactSeconds,
      strikes,
    }));
}

export function createSoundCues(
  hits: TimedHit[],
  hasFallen: boolean,
  soundHits: SoundHits = {},
): SoundCue[] {
  const cues: SoundCue[] = [];
  function add(sound: SoundName, delaySeconds: number): void {
    if (cues.some((cue) => cue.sound === sound && cue.delaySeconds === delaySeconds)) return;
    cues.push({ sound, delaySeconds });
  }
  const criticalLead = readHitSeconds(soundHits, 'critical')[0] ?? 0;
  for (const hit of hits) {
    add(hit.isMissed ? 'missed' : hit.effect, hit.soundSeconds);
    if (hit.isCritical) add('critical', Math.max(0, hit.impactSeconds - criticalLead));
  }
  if (hasFallen) add('fallen', findLastImpact(hits) + fallenDelaySeconds);
  return cues;
}
