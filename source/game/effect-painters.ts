import type { EffectKind } from '../contracts/content.ts';
import { easeOut, limit, progress, type EffectBrush, type Point } from './effect-brush.ts';

export type EffectMoment = {
  time: number;
  strikes: number[];
  isCritical: boolean;
};

type EffectPainter = (brush: EffectBrush, moment: EffectMoment) => void;

type Fragment = { x: number; y: number; z: number; size: number; spin: number; share: number };

const ink = '#1c1714';
const crimson = '#9c261c';
const ember = '#d9632a';
const gold = '#c79a35';
const indigo = '#2b4a78';
const wood = '#a87443';
const darkWood = '#8f5e34';
const violet = '#6b3f8f';
const jade = '#3f8a5c';
const paper = '#fffaf0';
const paperLight = '255, 251, 238';
const inkSmoke = '58, 48, 42';
const dust = '134, 112, 86';

function createRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function createFragments(count: number, seed: number): Fragment[] {
  const random = createRandom(seed);
  return Array.from({ length: count }, () => {
    const angle = random() * Math.PI * 2;
    const speed = 0.8 + random() * 2.3;
    return {
      x: Math.cos(angle) * speed,
      y: Math.sin(angle) * speed * 0.8 + 0.4,
      z: random() * 3.2,
      size: 0.05 + random() * 0.14,
      spin: (random() - 0.5) * 16,
      share: random(),
    };
  });
}

const fragments = createFragments(48, 7);
const drifts = createFragments(18, 23);

function drawDebris(
  brush: EffectBrush,
  time: number,
  options: { count: number; push?: number; colors: [string, string]; reach?: number },
): void {
  if (time < 0) return;
  const { count, push = 0, colors, reach = 1 } = options;
  const burst = easeOut(time / 0.7) * reach;
  const alpha = 1 - progress(time, 0.2, 0.72);
  for (const fragment of fragments.slice(0, count)) {
    brush.shard(
      [
        (fragment.x + push * (0.4 + fragment.share)) * burst,
        fragment.y * burst - time ** 2 * 1.6,
        fragment.z * burst,
      ],
      fragment.size,
      fragment.spin * time,
      fragment.share < 0.4 ? colors[1] : colors[0],
      alpha,
    );
  }
}

function drawFlash(brush: EffectBrush, time: number, center: Point, radius: number): void {
  if (time < 0) return;
  const strength = 1 - progress(time, 0, 0.16);
  brush.glow(center, radius * (1.25 - strength * 0.4), paperLight, strength);
}

function drawSmoke(brush: EffectBrush, time: number, center: Point, color: string, count: number, size: number): void {
  if (time < 0) return;
  const spread = easeOut(time / 0.75);
  const alpha = 0.3 * progress(time, -0.03, 0.08) * (1 - progress(time, 0.12, 0.8));
  for (const drift of drifts.slice(0, count)) {
    brush.smoke(
      [
        center[0] + drift.x * size * (0.15 + 0.5 * spread),
        center[1] + (drift.y * 0.35 + 0.35) * size * (0.15 + spread),
        center[2] + drift.z * 0.2,
      ],
      size * (0.3 + spread * 0.5) * (0.6 + drift.share * 0.7),
      color,
      alpha,
    );
  }
}

function drawShockRing(brush: EffectBrush, time: number, color: string, tilt: number, size: number): void {
  if (time < 0) return;
  const growth = easeOut(time / 0.4);
  brush.ring({
    center: [0, 0, 0.3],
    radius: 0.2 + growth * size,
    width: 0.2 * (1 - growth) + 0.02,
    tilt,
    color,
    alpha: 1 - progress(time, 0.1, 0.4),
  });
}

function countFragments(isCritical: boolean, normal: number): number {
  return isCritical ? fragments.length : normal;
}

function drawSlash(brush: EffectBrush, { time, isCritical }: EffectMoment, roll = 0.5): void {
  const head = progress(time, -0.31, 0) ** 1.8;
  const tail = progress(time, -0.13, 0.25) ** 1.6;
  if (tail < 1) {
    const shape = { tail, head, radius: 2.3, tilt: 0.55, roll };
    brush.blade({ ...shape, width: 0.34, color: ink, alpha: 0.92 });
    brush.blade({ ...shape, width: 0.19, color: crimson, shift: 0.03 });
    brush.blade({ ...shape, width: 0.09, color: paper, shift: 0.05 });
  }
  drawFlash(brush, time, [0, 0, 0], 1.9);
  drawDebris(brush, time, { count: countFragments(isCritical, 30), push: 0.6, colors: [ink, crimson] });
}

function drawThrust(brush: EffectBrush, { time, isCritical }: EffectMoment): void {
  const advance = progress(time, -0.16, 0) ** 2;
  const fade = 1 - progress(time, 0.08, 0.3);
  if (time > -0.16 && fade > 0) {
    const tip: Point = [-3.4 + advance * 3.7, 0.5 - advance * 0.5, 2.6 - advance * 2.4];
    const end: Point = [tip[0] - 3.2 * advance - 0.4, tip[1] + 0.42, tip[2] + 1.5 * advance];
    brush.streak(end, tip, 0.2, ink, fade);
    brush.streak(end, tip, 0.11, crimson, fade);
    brush.streak(end, tip, 0.05, paper, fade);
  }
  drawFlash(brush, time, [0, 0, 0], 1.4);
  drawShockRing(brush, time, ink, 0.9, 1.1);
  drawDebris(brush, time, { count: countFragments(isCritical, 22), push: 1.6, colors: [ink, crimson], reach: 0.9 });
}

function drawCracks(brush: EffectBrush, time: number, size: number): void {
  if (time < 0) return;
  const growth = easeOut(time / 0.12) * size;
  const alpha = 1 - progress(time, 0.25, 0.7);
  for (let index = 0; index < 9; index += 1) {
    const angle = (index / 9) * Math.PI * 2 + 0.3;
    const reach = growth * (0.7 + (drifts[index]?.share ?? 0) * 0.6);
    const bend = angle + 0.22;
    const middle: Point = [Math.cos(bend) * reach * 0.5, Math.sin(bend) * reach * 0.42, 0.1];
    brush.streak(middle, [0, 0, 0.1], 0.08, ink, alpha);
    brush.streak([Math.cos(angle) * reach, Math.sin(angle) * reach * 0.8, 0.1], middle, 0.05, ink, alpha);
  }
}

function drawHeavy(brush: EffectBrush, { time, isCritical }: EffectMoment): void {
  const fall = progress(time, -0.18, 0) ** 2;
  const fade = 1 - progress(time, 0.02, 0.18);
  if (time > -0.18 && fade > 0) {
    const y = 2.6 - fall * 2.6;
    const z = 2.2 - fall * 2;
    brush.streak([-0.5 * (1 - fall), y + 2.4, z + 0.8], [0, y - 0.3, z], 0.62, ink, fade * 0.9);
    brush.streak([-0.5 * (1 - fall), y + 2, z + 0.8], [0, y - 0.1, z], 0.3, crimson, fade);
  }
  drawCracks(brush, time, 1.9);
  drawFlash(brush, time, [0, 0, 0], 2.1);
  drawShockRing(brush, time, ink, 1.1, 1.9);
  drawSmoke(brush, time, [0, -0.6, 0], dust, 8, 0.9);
  drawDebris(brush, time, { count: countFragments(isCritical, 38), colors: [ink, crimson], reach: 1.1 });
}

function drawShot(brush: EffectBrush, time: number, target: Point, size: number): void {
  const flight = progress(time, -0.09, 0);
  const fade = 1 - progress(time, 0, 0.14);
  if (time > -0.09 && fade > 0) {
    const start: Point = [-4.6, target[1] + 0.35, 2.4];
    const reach = (share: number): Point => [
      start[0] + (target[0] - start[0]) * share,
      start[1] + (target[1] - start[1]) * share,
      start[2] + (target[2] - start[2]) * share,
    ];
    brush.streak(reach(Math.max(0, flight - 0.75)), reach(flight), 0.09 * size, ink, fade * 0.8);
    brush.streak(reach(Math.max(0, flight - 0.5)), reach(flight), 0.045 * size, ember, fade);
  }
  if (time < 0) return;
  drawFlash(brush, time, target, 1.2 * size);
  const burst = easeOut(time / 0.1);
  const alpha = 1 - progress(time, 0.08, 0.35);
  for (let index = 0; index < 8; index += 1) {
    const angle = (index / 8) * Math.PI * 2 + 0.2;
    const reach = burst * size * (index % 2 === 0 ? 0.75 : 0.45);
    brush.streak(
      [target[0] + Math.cos(angle) * reach, target[1] + Math.sin(angle) * reach, target[2]],
      target,
      0.08 * size,
      index % 2 === 0 ? ink : ember,
      alpha,
    );
  }
  drawSmoke(brush, time, target, inkSmoke, Math.round(7 * size), 0.75 * size);
}

function drawGunshot(brush: EffectBrush, { time, isCritical }: EffectMoment): void {
  drawShot(brush, time, [0, 0.1, 0], 1.15);
  drawDebris(brush, time, { count: countFragments(isCritical, 20), push: 1.4, colors: [ink, ember] });
}

const spreadTargets: Point[] = [[-0.55, 0.45, 0.2], [0.6, 0.05, 0.4], [-0.1, -0.45, 0], [0.35, 0.6, 0.1], [-0.6, -0.2, 0.3]];

function drawVolley(brush: EffectBrush, { time, strikes, isCritical }: EffectMoment): void {
  strikes.forEach((strike, index) => {
    drawShot(brush, time - strike, spreadTargets[index % spreadTargets.length] ?? [0, 0, 0], 0.85);
  });
  drawDebris(brush, time, { count: countFragments(isCritical, 26), push: 1.4, colors: [ink, ember] });
}

function drawArrow(brush: EffectBrush, time: number, target: Point, size: number): void {
  const flight = progress(time, -0.18, 0);
  const alpha = 1 - progress(time, 0.3, 0.6);
  if (time < -0.18 || alpha <= 0) return;
  const height = (share: number): number => target[1] + (1 - share) * 0.5 + Math.sin(share * Math.PI) * 0.9;
  const locate = (share: number): Point => [
    -4.6 + (target[0] + 4.6) * share,
    height(share),
    2.6 + (target[2] - 2.6) * share,
  ];
  const tip = locate(flight);
  const slope = flight < 1 ? height(Math.min(1, flight + 0.02)) - height(flight) : height(1) - height(0.98);
  const quiver = time > 0 ? Math.sin(time * 70) * 0.09 * (1 - progress(time, 0, 0.28)) : 0;
  const length = 1.7 * size;
  const tail: Point = [tip[0] - length, tip[1] - slope * 4 + quiver, tip[2] + 0.35];
  const drawShaft = (width: number, color: string): void => brush.polygon([
    [tail[0], tail[1] + width, tail[2]], [tip[0], tip[1] + width, tip[2]],
    [tip[0], tip[1] - width, tip[2]], [tail[0], tail[1] - width, tail[2]],
  ], color, alpha);
  drawShaft(0.045 * size, ink);
  drawShaft(0.022 * size, wood);
  const head = 0.17 * size;
  brush.polygon([[tip[0] + head * 1.6, tip[1], tip[2]], [tip[0] - head, tip[1] + head * 0.7, tip[2]],
    [tip[0] - head * 0.5, tip[1], tip[2]], [tip[0] - head, tip[1] - head * 0.7, tip[2]]], ink, alpha);
  for (const side of [1, -1]) {
    const drawFeather = (scale: number, color: string): void => {
      const width = 0.13 * size * side * scale;
      brush.polygon([tail, [tail[0] - 0.2 * size * scale, tail[1] + width, tail[2]],
        [tail[0] + 0.25 * size * scale, tail[1] + width, tail[2]],
        [tail[0] + 0.45 * size * scale, tail[1], tail[2]]], color, alpha);
    };
    drawFeather(1.2, ink);
    drawFeather(0.85, crimson);
  }
  drawFlash(brush, time, target, 0.8 * size);
}

function drawSingleArrow(brush: EffectBrush, { time, isCritical }: EffectMoment): void {
  drawArrow(brush, time, [0, 0.1, 0.2], 1.15);
  drawDebris(brush, time, { count: countFragments(isCritical, 12), push: 1.2, colors: [ink, darkWood], reach: 0.7 });
}

function drawArrowVolley(brush: EffectBrush, { time, strikes, isCritical }: EffectMoment): void {
  strikes.forEach((strike, index) => {
    drawArrow(brush, time - strike, spreadTargets[(index * 2) % spreadTargets.length] ?? [0, 0, 0], 0.9);
    drawArrow(brush, time - strike - 0.04, spreadTargets[(index * 2 + 1) % spreadTargets.length] ?? [0, 0, 0], 0.8);
  });
  drawDebris(brush, time, { count: countFragments(isCritical, 16), push: 1.2, colors: [ink, darkWood], reach: 0.8 });
}

function drawThrow(brush: EffectBrush, { time, strikes, isCritical }: EffectMoment): void {
  strikes.forEach((strike, index) => {
    const local = time - strike;
    const target = spreadTargets[index % spreadTargets.length] ?? [0, 0, 0];
    const flight = progress(local, -0.2, 0);
    const alpha = 1 - progress(local, 0.2, 0.42);
    if (local < -0.2 || alpha <= 0) return;
    const center: Point = [
      -4 + (target[0] + 4) * flight,
      target[1] + Math.sin(flight * Math.PI) * 0.6,
      2.8 + (target[2] - 2.8) * flight,
    ];
    if (flight < 1) brush.streak([center[0] - 1.1, center[1] - 0.1, center[2] + 0.5], center, 0.05, ink, 0.5);
    const turn = flight * 14;
    const star: Point[] = Array.from({ length: 8 }, (_, corner) => {
      const angle = turn + (corner / 8) * Math.PI * 2;
      const radius = corner % 2 === 0 ? 0.42 : 0.12;
      return [center[0] + Math.cos(angle) * radius, center[1] + Math.sin(angle) * radius * 0.8, center[2]];
    });
    brush.polygon(star, ink, alpha);
    brush.ring({ center, radius: 0.09, width: 0.06, tilt: 0, color: paper, alpha });
    drawFlash(brush, local, target, 0.8);
  });
  drawDebris(brush, time, { count: countFragments(isCritical, 14), push: 1, colors: [ink, crimson], reach: 0.8 });
}

function drawCharge(brush: EffectBrush, { time, isCritical }: EffectMoment): void {
  const rush = progress(time, -0.42, 0);
  const fade = 1 - progress(time, 0.02, 0.22);
  if (time > -0.42 && fade > 0) {
    for (const [index, drift] of drifts.slice(0, 11).entries()) {
      const head = -5 + rush ** 2 * 6.2 + drift.share * 0.8;
      const y = (index / 10 - 0.5) * 2.6;
      const z = 2.8 - rush * 2 + drift.z * 0.3;
      const color = index % 3 === 0 ? crimson : ink;
      brush.streak([head - 1.2 - rush * 2.6, y * 1.25, z + 0.9], [head, y, z], 0.07 + drift.share * 0.09, color, fade * 0.85);
    }
    for (const drift of drifts.slice(0, 7)) {
      brush.smoke(
        [-4 + rush ** 2 * 4 - drift.share * 1.6, -1 + drift.y * 0.15, 1 - rush],
        0.35 + rush * 0.4,
        dust,
        0.4 * fade * rush,
      );
    }
  }
  drawFlash(brush, time, [0, 0, 0], 2.3);
  drawShockRing(brush, time, crimson, 0.7, 2.1);
  drawSmoke(brush, time, [0.3, -0.7, 0], dust, 10, 1);
  drawDebris(brush, time, { count: countFragments(isCritical, 42), push: 2, colors: [ink, crimson], reach: 1.1 });
}

function createTongue(index: number, time: number, width: number, height: number): Point[] {
  const left: Point[] = [];
  const right: Point[] = [];
  const x = (index - 3) * 0.42;
  const z = index % 2 === 0 ? 0.6 : -0.2;
  for (let step = 0; step <= 12; step += 1) {
    const share = step / 12;
    const sway = Math.sin(time * 13 + index * 1.7 - share * 3.4) * 0.3 * share ** 1.4;
    const half = width * Math.sin(Math.PI * (0.18 + share * 0.82) ** 0.75) ** 1.3;
    left.push([x + sway - half, -1.15 + height * share, z + share * 0.3]);
    right.push([x + sway + half, -1.15 + height * share, z + share * 0.3]);
  }
  return [...left, ...right.reverse()];
}

function drawFlame(brush: EffectBrush, { time, isCritical }: EffectMoment): void {
  const rise = progress(time, -0.3, 0.02);
  const fade = 1 - progress(time, 0.35, 0.75);
  if (rise > 0 && fade > 0) {
    for (const [color, width, height] of [[ink, 0.5, 1], [crimson, 0.4, 0.86], [ember, 0.28, 0.66], ['#f6d27a', 0.14, 0.42]] as const) {
      for (let index = 0; index < 7; index += 1) {
        const drift = drifts[index]?.share ?? 0.5;
        const flicker = 0.85 + Math.sin(time * 26 + index * 1.9) * 0.15;
        const top = (1.6 + drift * 1.3 - Math.abs(index - 3) * 0.25) * height * easeOut(rise) * flicker;
        const tongue = createTongue(index, time, width, top);
        brush.polygon(tongue, color, fade * (color === ink ? 0.55 : 0.88));
      }
    }
  }
  drawFlash(brush, time, [0, -0.2, 0], 1.8);
  if (time > -0.1) {
    for (const drift of drifts) {
      const height = easeOut((time + 0.1) / 0.9) * (1.4 + drift.share * 1.8);
      brush.shard([drift.x * 0.6, -1 + height, drift.z * 0.6], 0.07, time * drift.spin, ember, fade);
    }
  }
  drawSmoke(brush, time, [0, 0.9, 0], inkSmoke, isCritical ? 14 : 8, 0.9);
}

function drawSpirit(brush: EffectBrush, { time, isCritical }: EffectMoment): void {
  const gather = progress(time, -0.36, 0);
  const fade = time < 0 ? 1 : 1 - progress(time, 0.15, 0.6);
  if (gather > 0 && fade > 0) {
    const radius = time < 0 ? 2.6 - easeOut(gather) * 1.7 : 0.9 + easeOut(time / 0.6) * 1.3;
    for (let index = 0; index < 5; index += 1) {
      const color = index % 2 === 0 ? violet : indigo;
      const start = (index / 5) * Math.PI * 2 + (time + 0.36) * 7;
      const upper: Point[] = [];
      const lower: Point[] = [];
      for (let step = 0; step <= 16; step += 1) {
        const angle = start - step * 0.1;
        const y = Math.sin(angle * 2 + index) * 0.5;
        const half = 0.15 * Math.sin(Math.PI * (step / 16) ** 0.45);
        upper.push([Math.cos(angle) * radius, y + half, Math.sin(angle) * radius]);
        lower.push([Math.cos(angle) * radius, y - half, Math.sin(angle) * radius]);
      }
      brush.polygon([...upper, ...lower.reverse()], color, fade * 0.9);
      brush.glow(upper[2] ?? [0, 0, 0], 0.24, paperLight, fade);
    }
    brush.glow([0, 0, 0], 1.5 * gather, '150, 110, 200', fade * 0.55 * gather);
  }
  drawFlash(brush, time, [0, 0, 0], 1.7);
  drawShockRing(brush, time, violet, 1.05, 2);
  drawShockRing(brush, time - 0.09, indigo, -0.7, 1.7);
  drawDebris(brush, time, { count: countFragments(isCritical, 20), colors: [violet, indigo], reach: 0.9 });
}

function drawHeal(brush: EffectBrush, { time }: EffectMoment): void {
  const local = time + 0.1;
  if (local < 0) return;
  const fade = 1 - progress(local, 0.45, 0.85);
  for (let index = 0; index < 3; index += 1) {
    const rise = easeOut((local - index * 0.1) / 0.7);
    if (rise <= 0) continue;
    brush.ring({
      center: [0, -1.2 + rise * 2.1, 0],
      radius: 1.35 - index * 0.2,
      width: 0.07,
      tilt: 1.3,
      color: index === 1 ? gold : jade,
      alpha: fade * 0.85,
    });
  }
  for (const drift of drifts) {
    const rise = easeOut(local / 0.8) * (1 + drift.share * 1.4);
    const center: Point = [drift.x * 0.55, -1 + rise, drift.z * 0.4];
    const color = drift.share < 0.5 ? jade : gold;
    const size = 0.13 + drift.share * 0.12;
    const spark = Array.from({ length: 8 }, (_, corner): Point => {
      const angle = (corner / 8) * Math.PI * 2;
      const radius = corner % 2 === 0 ? size : size * 0.28;
      return [center[0] + Math.cos(angle) * radius, center[1] + Math.sin(angle) * radius * 1.4, center[2]];
    });
    brush.polygon(spark, color, fade);
  }
  brush.glow([0, -0.2, 0], 1.7, '214, 236, 196', fade * 0.5);
}

function drawBarrier(brush: EffectBrush, { time }: EffectMoment): void {
  const local = time + 0.1;
  if (local < 0) return;
  const growth = easeOut(local / 0.3);
  const fade = 1 - progress(local, 0.5, 0.9);
  for (let index = 0; index < 3; index += 1) {
    brush.ring({
      center: [0, 0, 0.4],
      radius: (1.75 - index * 0.12) * growth,
      width: 0.09,
      tilt: 1.15 + Math.sin(local * 3 + index * 2.1) * 0.35,
      roll: index * 1.05 + local * 1.4,
      color: index === 1 ? gold : indigo,
      alpha: fade,
    });
  }
  const corners = Array.from({ length: 6 }, (_, corner): Point => {
    const angle = (corner / 6) * Math.PI * 2 + local * 0.6;
    return [Math.cos(angle) * 1.3 * growth, Math.sin(angle) * 1.3 * growth, 0.5];
  });
  brush.polygon(corners, indigo, fade * 0.16);
  corners.forEach((corner, index) => {
    const next = corners[(index + 1) % corners.length] ?? corner;
    brush.streak(corner, next, 0.045, indigo, fade * 0.9);
  });
  drawFlash(brush, time, [0, 0, 0], 1.5);
}

function drawGuard(brush: EffectBrush, { time }: EffectMoment): void {
  const arrival = progress(time, -0.13, 0) ** 2;
  const fade = 1 - progress(time, 0.35, 0.65);
  if (time < -0.13 || fade <= 0) return;
  const z = 3 - arrival * 2.6;
  const alpha = fade * (0.35 + arrival * 0.6);
  const board = (left: number, right: number, height: number, depth: number): Point[] => [
    [left, height, depth], [right, height, depth], [right, -height, depth], [left, -height, depth],
  ];
  brush.polygon(board(-1.18, 1.18, 1.2, z - 0.1), ink, alpha);
  for (let plank = 0; plank < 4; plank += 1) {
    const left = -1.08 + plank * 0.55;
    brush.polygon(board(left, left + 0.51, 1.1, z), plank % 2 === 0 ? wood : darkWood, alpha);
  }
  brush.polygon([[-1.18, 0.86, z], [1.18, 0.86, z], [1.18, 0.7, z], [-1.18, 0.7, z]], ink, alpha);
  brush.polygon([[-1.18, -0.7, z], [1.18, -0.7, z], [1.18, -0.86, z], [-1.18, -0.86, z]], ink, alpha);
  brush.ring({ center: [0, 0, z + 0.05], radius: 0.42, width: 0.12, tilt: 0, color: paper, alpha });
  drawFlash(brush, time, [0, 0, 0.6], 1.5);
  drawShockRing(brush, time, gold, 0.2, 1.8);
  drawDebris(brush, time, { count: 10, push: -1, colors: [darkWood, wood], reach: 0.9 });
}

const painters: Record<EffectKind, EffectPainter> = {
  slash: drawSlash,
  thrust: drawThrust,
  heavy: drawHeavy,
  gunshot: drawGunshot,
  volley: drawVolley,
  arrow: drawSingleArrow,
  'arrow-volley': drawArrowVolley,
  throw: drawThrow,
  charge: drawCharge,
  flame: drawFlame,
  spirit: drawSpirit,
  heal: drawHeal,
  barrier: drawBarrier,
  guard: drawGuard,
};

export function paintEffect(brush: EffectBrush, effect: EffectKind, moment: EffectMoment): void {
  painters[effect](brush, moment);
  if (!moment.isCritical || moment.time < 0) return;
  const { time } = moment;
  if (effect !== 'slash') drawSlash(brush, { ...moment, isCritical: false, time: time - 0.08 }, -0.6);
  brush.ring({
    center: [0, 0, 0.5],
    radius: 0.4 + easeOut(time / 0.45) * 2.2,
    width: 0.14 * (1 - limit(time / 0.5)),
    tilt: 0.3,
    color: gold,
    alpha: 1 - progress(time, 0.15, 0.5),
  });
}
