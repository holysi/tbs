export type Point = [x: number, y: number, z: number];

export type EffectBrush = {
  blade(options: BladeOptions): void;
  streak(from: Point, to: Point, width: number, color: string, alpha?: number): void;
  ring(options: RingOptions): void;
  polygon(points: Point[], color: string, alpha?: number): void;
  glow(center: Point, radius: number, color: string, alpha: number): void;
  smoke(center: Point, radius: number, color: string, alpha: number): void;
  shard(center: Point, size: number, turn: number, color: string, alpha: number): void;
};

export type BladeOptions = {
  tail: number;
  head: number;
  radius: number;
  width: number;
  tilt: number;
  roll: number;
  color: string;
  shift?: number;
  alpha?: number;
};

export type RingOptions = {
  center: Point;
  radius: number;
  width: number;
  tilt: number;
  roll?: number;
  color: string;
  alpha: number;
};

const cameraDistance = 6;
const nearestDepth = 1.2;
const bladeSteps = 40;
const ringSteps = 44;
const bladeArc = Math.PI * 1.05;

export function limit(value: number): number {
  return Math.max(0, Math.min(1, value));
}

export function progress(time: number, from: number, to: number): number {
  return limit((time - from) / (to - from));
}

export function easeOut(value: number): number {
  return 1 - (1 - limit(value)) ** 3;
}

function rotate(point: Point, tilt: number, roll: number): Point {
  const [x, y, z] = point;
  const raisedY = y * Math.cos(tilt) - z * Math.sin(tilt);
  const depth = y * Math.sin(tilt) + z * Math.cos(tilt);
  return [
    x * Math.cos(roll) + raisedY * Math.sin(roll),
    raisedY * Math.cos(roll) - x * Math.sin(roll),
    depth,
  ];
}

export function createEffectBrush(
  context: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  unit: number,
  direction: number,
): EffectBrush {
  function findScale(z: number): number {
    return (unit * cameraDistance) / Math.max(nearestDepth, cameraDistance - z);
  }

  function project([x, y, z]: Point): [number, number] {
    const scale = findScale(z);
    return [centerX + x * direction * scale, centerY - y * scale];
  }

  function fill(points: Point[], color: string, alpha: number): void {
    if (alpha <= 0 || points.length < 3) return;
    context.globalAlpha = limit(alpha);
    context.fillStyle = color;
    context.beginPath();
    for (const point of points) context.lineTo(...project(point));
    context.closePath();
    context.fill();
  }

  function fillSoftCircle(center: Point, radius: number, color: string, alpha: number, core: number): void {
    if (alpha <= 0 || radius <= 0) return;
    const [x, y] = project(center);
    const size = radius * findScale(center[2]);
    const gradient = context.createRadialGradient(x, y, 0, x, y, size);
    gradient.addColorStop(0, `rgba(${color}, 1)`);
    gradient.addColorStop(core, `rgba(${color}, 0.7)`);
    gradient.addColorStop(1, `rgba(${color}, 0)`);
    context.globalAlpha = limit(alpha);
    context.fillStyle = gradient;
    context.fillRect(x - size, y - size, size * 2, size * 2);
  }

  return {
    blade({ tail, head, radius, width, tilt, roll, color, shift = 0, alpha = 1 }) {
      if (head - tail < 0.01) return;
      const upper: Point[] = [];
      const lower: Point[] = [];
      const fullness = Math.min(1, (head - tail) * 4);
      for (let step = 0; step <= bladeSteps; step += 1) {
        const share = step / bladeSteps;
        const angle = (tail + (head - tail) * share - 0.5) * bladeArc;
        const depth = (Math.cos(angle) - 1) * radius;
        const half = width * fullness * Math.max(0, Math.sin(Math.PI * share ** 1.7)) ** 0.8;
        const [x, y, z] = [Math.sin(angle) * radius, -depth * Math.sin(tilt), depth * Math.cos(tilt) + 0.6];
        upper.push(rotate([x, y + shift + half, z], 0, roll));
        lower.push(rotate([x, y + shift - half * 0.6, z], 0, roll));
      }
      fill([...upper, ...lower.reverse()], color, alpha);
    },

    streak(from, to, width, color, alpha = 1) {
      const length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
      const sideX = (-(to[1] - from[1]) / length) * width;
      const sideY = ((to[0] - from[0]) / length) * width;
      const neck: Point = [
        from[0] + (to[0] - from[0]) * 0.8,
        from[1] + (to[1] - from[1]) * 0.8,
        from[2] + (to[2] - from[2]) * 0.8,
      ];
      fill(
        [from, [neck[0] + sideX, neck[1] + sideY, neck[2]], to, [neck[0] - sideX, neck[1] - sideY, neck[2]]],
        color,
        alpha,
      );
    },

    ring({ center, radius, width, tilt, roll = 0, color, alpha }) {
      if (alpha <= 0 || radius <= 0) return;
      const points: Point[] = [];
      const inner = Math.max(0, radius - width);
      for (const [size, isInner] of [[radius, false], [inner, true]] as const) {
        for (let step = 0; step <= ringSteps; step += 1) {
          const angle = ((isInner ? ringSteps - step : step) / ringSteps) * Math.PI * 2;
          const [x, y, z] = rotate([Math.cos(angle) * size, Math.sin(angle) * size, 0], tilt, roll);
          points.push([center[0] + x, center[1] + y, center[2] + z]);
        }
      }
      fill(points, color, alpha);
    },

    polygon(points, color, alpha = 1) {
      fill(points, color, alpha);
    },

    glow(center, radius, color, alpha) {
      fillSoftCircle(center, radius, color, alpha, 0.22);
    },

    smoke(center, radius, color, alpha) {
      fillSoftCircle(center, radius, color, alpha, 0.55);
    },

    shard(center, size, turn, color, alpha) {
      const flatness = 0.25 + Math.abs(Math.cos(turn * 1.7)) * 0.75;
      const corners = [[-1, -0.35], [0.9, -0.1], [0.1, 0.5]] as const;
      const points = corners.map(([x, y]): Point => {
        const flatY = y * flatness;
        return [
          center[0] + (x * Math.cos(turn) - flatY * Math.sin(turn)) * size,
          center[1] + (x * Math.sin(turn) + flatY * Math.cos(turn)) * size,
          center[2],
        ];
      });
      fill(points, color, alpha);
    },
  };
}
