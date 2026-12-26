import { D, R, add, dot, length, pockets, rails, scale, sub, unit, type V2 } from '../table/geometry';
import { cloth, type Ball } from './cloth';
import { collideBalls, sweepCircle, sweepPocket, sweepRail } from './contacts';
import { makeBall, Simulation, STEP, strike, type Shot } from './simulation';

export function traceAim(balls: readonly Ball[], origin: V2, forward: V2) {
  let distance = Infinity, target: Ball | undefined;
  for (const ball of balls) if (ball.id !== 0 && ball.pocket === undefined) {
    const hit = sweepCircle(sub(origin, ball.p), forward, D);
    if (hit < distance) { distance = hit; target = ball; }
  }
  return { distance, target };
}

// Catch rays that slip past a jaw without crossing a pocket's capture zone.
const jawBounds = {
  x: Math.max(...rails.flatMap(({ a, b }) => [Math.abs(a.x), Math.abs(b.x)])),
  y: Math.max(...rails.flatMap(({ a, b }) => [Math.abs(a.y), Math.abs(b.y)])),
};
function tableExitTime(origin: V2, velocity: V2) {
  let time = Infinity;
  for (const axis of ['x', 'y'] as const) if (velocity[axis] !== 0) {
    const edge = Math.sign(velocity[axis]) * jawBounds[axis];
    time = Math.min(time, Math.max(0, (edge - origin[axis]) / velocity[axis]));
  }
  return time;
}

export type AimSegment = { from: V2; to: V2 };

export function traceAimPath(balls: readonly Ball[], shot: Shot, guideLength: number): AimSegment[] {
  const segments: AimSegment[] = [];
  if (guideLength <= 0) return segments;
  // Run the live solver on a disposable, stationary copy of the rack.
  const preview = new Simulation(balls.filter(b => b.pocket === undefined));
  const cue = preview.balls[0];
  if (cue?.id !== 0) return segments;
  preview.shoot(shot);
  let gap = R * 1.14, remaining = guideLength + gap, done = false;
  // Bound preview work even if a ball keeps spinning or gets stuck at a jaw.
  const horizon = 12;
  for (let i = 0; i < horizon / STEP && !done; i++) {
    if (length(cue.v) < .001 && Math.hypot(cue.w.x, cue.w.y) < .08) break;
    preview.step((dt, contact) => {
      if (done) return;
      const speed = length(cue.v);
      if (!speed) return;
      const limit = Math.min(tableExitTime(cue.p, cue.v), remaining / speed);
      const time = Math.min(dt, limit);
      const distance = speed * time;
      if (distance > gap) segments.push({ from: add(cue.p, scale(cue.v, gap / speed)), to: add(cue.p, scale(cue.v, time)) });
      remaining -= distance;
      gap = Math.max(0, gap - distance);
      done = time >= limit || contact === 'ball' || contact === 'pocket';
    });
  }
  return segments;
}

export const MAX_PREVIEW_IMPACTS = 128;
export function traceShotInteractions(balls: readonly Ball[], shot: Shot, ricochet: boolean, collisions: boolean) {
  const cuePath: AimSegment[] = [], objectPaths = new Map<number, AimSegment[]>(), impacts: V2[] = [];
  const result = { cuePath, objectPaths, impacts, cueContact: undefined as V2 | undefined };
  if (!ricochet && !collisions) return result;
  const preview = new Simulation(balls.filter(b => b.pocket === undefined));
  const cue = preview.balls[0];
  if (cue?.id !== 0) return result;
  preview.shoot(shot);
  let hitCue = false, stopAt = 12;
  const record = (ball: Ball, path: AimSegment[], dt: number) => {
    const { p, v } = ball;
    if (ball.pocket !== undefined || Math.abs(p.x) > jawBounds.x || Math.abs(p.y) > jawBounds.y) return;
    const time = Math.min(dt, tableExitTime(p, v)), dx = v.x * time, dy = v.y * time;
    if (Math.abs(dx) + Math.abs(dy) < 1e-8) return;
    const to = { x: p.x + dx, y: p.y + dy }, last = path.at(-1);
    // Collapse contiguous straight steps without joining across a bounce or bend.
    if (last && Math.hypot(last.to.x - p.x, last.to.y - p.y) < 1e-7) {
      const x = p.x - last.from.x, y = p.y - last.from.y, along = x * dx + y * dy;
      if (along > 0 && Math.abs(x * dy - y * dx) < along * 1e-5) { last.to = to; return; }
    }
    path.push({ from: p, to });
  };
  while (preview.time < stopAt && !preview.settled) {
    preview.step(dt => {
      if (!hitCue || !dt) return;
      if (ricochet) record(cue, cuePath, dt);
      if (collisions) {
        for (const ball of preview.balls) {
          const path = objectPaths.get(ball.id);
          if (path) record(ball, path, dt);
        }
      }
    }, (a, b) => {
      if (!hitCue && (a.id === 0 || b.id === 0)) {
        hitCue = true;
        if (ricochet) result.cueContact = cue.p;
        stopAt = Math.min(stopAt, preview.time + 4);
      }
      if (!collisions || !hitCue) return;
      for (const ball of [a, b]) if (ball.id !== 0 && !objectPaths.has(ball.id)) objectPaths.set(ball.id, []);
      if (impacts.length < MAX_PREVIEW_IMPACTS) impacts.push(scale(add(a.p, b.p), .5));
    });
  }
  return result;
}

export function objectDirection(origin: V2, forward: V2, shot: Shot, distance: number, target: Ball): V2 | undefined {
  if (tableExitTime(origin, forward) < distance ||
      rails.some(rail => sweepRail(origin, forward, rail) < distance) ||
      pockets.some(pocket => sweepPocket(origin, forward, pocket) < distance)) return;
  const cue = makeBall(0, origin);
  strike(cue, shot);
  // On the direct leg the grounded cue stays on this ray. Advance only its
  // cloth state with the same half-steps as the live solver until contact.
  let remaining = distance;
  while (true) {
    cloth(cue, STEP / 2);
    const speed = dot(cue.v, forward);
    if (speed <= 0) return;
    if (remaining <= speed * STEP) break;
    remaining -= speed * STEP;
    cloth(cue, STEP / 2);
  }
  cue.p = add(origin, scale(forward, distance));
  const object = makeBall(target.id, target.p);
  return collideBalls(cue, object) ? unit(object.v) : undefined;
}
