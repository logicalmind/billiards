import { D, R, add, length, pockets, rails, scale, sub, vec, type V2 } from '../table/geometry';
import type { Placement } from '../table/rack';
import { atRest, cloth, INERTIA, REST_SPEED, REST_SPIN, spinSpeed, type Ball } from './cloth';
import { collideBalls, collideRail, sweepCircle, sweepPocket, sweepRail } from './contacts';

export const STEP = 1 / 240;
export const OFFSET = .5; // Maximum tip contact offset, as a fraction of the ball radius.
export type Shot = { angle: number; power: number; offset: V2 };
export type ShotEvent = { time: number; speed?: number } & ({ kind: 'ball'; a: number; b: number } | { kind: 'rail'; ball: number } | { kind: 'pocket'; ball: number; pocket: number });
export const clampOffset = (p: V2): V2 => length(p) > OFFSET ? scale(p, OFFSET / length(p)) : p;
export function strike(ball: Ball, shot: Shot) {
  const f = vec(Math.cos(shot.angle), Math.sin(shot.angle)), right = vec(-f.y, f.x);
  const p = clampOffset(shot.offset), speed = 5.6 * Math.max(0, Math.min(1, shot.power)) ** 1.35;
  ball.v = scale(f, speed);
  const roll = scale(right, p.y * R * speed / INERTIA);
  ball.w = { ...roll, z: -p.x * R * speed / INERTIA };
}
export function makeBall(id: number, p: V2): Ball { return { id, p: { ...p }, v: vec(), w: { x: 0, y: 0, z: 0 } }; }

type Hit = { t: number } & ({ k: 'ball'; a: Ball; b: Ball } | { k: 'rail' | 'pocket'; a: Ball; i: number });
export class Simulation {
  balls: Ball[];
  time = 0;
  events: ShotEvent[] = [];
  constructor(layout: Placement[]) { this.balls = layout.map(({ id, p }) => makeBall(id, p)).sort((a, b) => a.id - b.id); }
  get settled() { return this.balls.every(b => b.pocket !== undefined || atRest(b)); }
  get spinWait() {
    let speed = 0, cue = false;
    for (const ball of this.balls) {
      if (ball.pocket !== undefined) continue;
      if (length(ball.v) >= REST_SPEED) return undefined;
      const spin = spinSpeed(ball);
      if (spin >= REST_SPIN) {
        speed = Math.max(speed, spin);
        cue ||= ball.id === 0;
      }
    }
    return speed ? { speed, cue } : undefined;
  }
  put(id: number, p: V2) {
    const i = this.balls.findIndex(b => b.id === id);
    if (i >= 0) this.balls[i] = makeBall(id, p);
  }
  shoot(shot: Shot) {
    this.events = []; this.time = 0;
    const cue = this.balls.find(b => b.id === 0 && b.pocket === undefined);
    if (cue) strike(cue, shot);
  }
  // Preview observers sample swept moves and successful ball impacts.
  step(beforeMove?: (dt: number, contact?: Hit['k']) => void, onBallContact?: (a: Ball, b: Ball) => void) {
    const active = this.balls.filter(b => b.pocket === undefined);
    for (const b of active) cloth(b, STEP / 2);
    let remaining = STEP;
    const move = (dt: number) => { for (const b of active) if (b.pocket === undefined) b.p = add(b.p, scale(b.v, dt)); };
    // Sweep along the centered velocity of each fixed step, then repeat after impulses.
    for (let iteration = 0; iteration < 96 && remaining > 1e-10; iteration++) {
      let hit: Hit | undefined;
      const consider = (h: Hit) => { if (h.t <= remaining && (!hit || h.t < hit.t - 1e-10)) hit = h; };
      for (let i = 0; i < active.length; i++) {
        const a = active[i]; if (a.pocket !== undefined) continue;
        for (let j = i + 1; j < active.length; j++) {
          const b = active[j]; if (b.pocket !== undefined || (a.v.x === b.v.x && a.v.y === b.v.y)) continue;
          consider({ k: 'ball', a, b, t: sweepCircle(sub(b.p, a.p), sub(b.v, a.v), D) });
        }
        if (length(a.v) < 1e-9) continue;
        rails.forEach((rail, i) => consider({ k: 'rail', a, i, t: sweepRail(a.p, a.v, rail) }));
        pockets.forEach((p, i) => consider({ k: 'pocket', a, i, t: sweepPocket(a.p, a.v, p) }));
      }
      beforeMove?.(hit?.t ?? remaining, hit?.k);
      if (!hit) { move(remaining); break; }
      move(hit.t); remaining -= hit.t;
      const time = this.time + STEP - remaining;
      if (hit.k === 'ball') {
        const speed = collideBalls(hit.a, hit.b);
        if (speed) {
          this.events.push({ kind: 'ball', a: hit.a.id, b: hit.b.id, time, speed });
          onBallContact?.(hit.a, hit.b);
        }
      } else if (hit.k === 'rail') {
        const speed = collideRail(hit.a, rails[hit.i]);
        if (speed) this.events.push({ kind: 'rail', ball: hit.a.id, time, speed });
      } else {
        const speed = length(hit.a.v);
        hit.a.pocket = hit.i; hit.a.v = vec(); hit.a.w = { x: 0, y: 0, z: 0 };
        this.events.push({ kind: 'pocket', ball: hit.a.id, pocket: hit.i, time, speed });
      }
    }
    for (const b of active) if (b.pocket === undefined) cloth(b, STEP / 2);
    this.time += STEP;
  }
}
export class FixedClock {
  private lag = 0;
  reset() { this.lag = 0; }
  advance(seconds: number, tick: () => void) {
    this.lag += Math.max(0, Math.min(seconds, .10));
    while (this.lag + 1e-10 >= STEP) { this.lag -= STEP; tick(); }
    return Math.max(0, this.lag / STEP);
  }
}
