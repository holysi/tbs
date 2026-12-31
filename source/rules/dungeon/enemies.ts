import type { AdventureContent } from '../../contracts/adventure.ts';
import type { GameContent } from '../../contracts/content.ts';
import type { DuelFighterSetup } from '../../contracts/duel.ts';
import { formatWording } from '../../content/wording.ts';

export function createEnemyFighterId(enemyId: string, index: number) {
  return 'enemy-' + index + '-' + enemyId;
}

export function calculateDefeatExperience(enemyIds: string[], content: GameContent) {
  const { adventure } = content;
  if (!adventure) return 0;
  return enemyIds.reduce((sum, id) => {
    const enemy = adventure.duelEnemies.find(entry => entry.id === id);
    if (!enemy) throw new Error(formatWording(content, 'rule-dungeon-enemy-missing', { id }));
    return sum + Math.max(1, Math.round(enemy.health * enemy.attack / adventure.settings.dungeonStrengthPerExperience));
  }, 0);
}

export function createEnemies(enemyIds: string[], adventure: AdventureContent, content: GameContent): DuelFighterSetup[] {
  const { duelEnemies, settings, personalSkills } = adventure;
  const enemies = enemyIds.map(id => {
    const enemy = duelEnemies.find(entry => entry.id === id);
    if (!enemy) throw new Error(formatWording(content, 'rule-dungeon-enemy-missing', { id }));
    return enemy;
  });
  if (!enemies.length) throw new Error('戰鬥房間沒有敵人。');
  return enemies.map((enemy, index) => {
    const sameName = enemies.filter(entry => entry.name === enemy.name);
    const number = enemies.slice(0, index).filter(entry => entry.name === enemy.name).length;
    const suffix = sameName.length === 1 ? '' : '甲乙丙丁戊己庚辛壬癸'[number] ?? String(number + 1);
    return {
      fighterId: createEnemyFighterId(enemy.id, index), name: enemy.name + suffix, portrait: enemy.portrait,
      health: enemy.health, maximumHealth: enemy.health, attack: enemy.attack, defense: enemy.defense,
      wait: settings.duelBaseWait - enemy.speed * settings.duelWaitPerSpeed,
      skills: personalSkills.filter(entry => entry.id === enemy.personalSkillId),
    };
  });
}
