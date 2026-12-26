import { R, add, length, scale, vec, type V2 } from '../table/geometry';

export const G = 9.81, SLIDE = .20, ROLL = .014;
export const SPIN = 10; // rad/s², typical measured spin-down on pool cloth (Alciatore, TP B.2).
export const INERTIA = .4 * R * R; // solid sphere, per unit mass
export type Ball = { id: number; p: V2; v: V2; w: { x: number; y: number; z: number }; pocket?: number };
export const REST_SPEED = .001, REST_SPIN = .08;
export const spinSpeed = (b: Ball) => Math.hypot(b.w.x, b.w.y, b.w.z);
export const atRest = (b: Ball) => length(b.v) < REST_SPEED && spinSpeed(b) < REST_SPIN;
export const slip = (b: Ball) => add(b.v, vec(-R * b.w.y, R * b.w.x));

// Torque = friction force × effective lever arm; infer the lever arm from
// this sim's spin deceleration rather than using the full ball radius.
const spinLever = INERTIA * SPIN / (SLIDE * G);
export function spinContactSpeed(b: Ball) {
  const sideSlip = Math.abs(b.w.z) * spinLever;
  // A little of the spin-driven follow/draw slip comes through; clean roll doesn't.
  const drawSlip = Math.min(R * Math.hypot(b.w.x, b.w.y), length(slip(b)));
  return Math.hypot(sideSlip, .035 * drawSlip);
}

export function cloth(b: Ball, dt: number) {
  const u = slip(b), speed = length(u);
  const sliding = Math.min(dt, speed / (3.5 * SLIDE * G));
  if (sliding > 0) {
    const dv = scale(u, -SLIDE * G * sliding / speed);
    b.v = add(b.v, dv);
    b.w.x += R * dv.y / INERTIA;
    b.w.y -= R * dv.x / INERTIA;
  }
  const rolling = dt - sliding;
  if (rolling > 0) {
    const v = length(b.v);
    b.v = v ? scale(b.v, Math.max(0, v - ROLL * G * rolling) / v) : vec();
    b.w.x = -b.v.y / R;
    b.w.y = b.v.x / R;
  }
  b.w.z = Math.sign(b.w.z) * Math.max(0, Math.abs(b.w.z) - SPIN * dt);
}
export function energy(b: Ball) {
  return (length(b.v) ** 2 + INERTIA * (b.w.x ** 2 + b.w.y ** 2 + b.w.z ** 2)) / 2;
}
