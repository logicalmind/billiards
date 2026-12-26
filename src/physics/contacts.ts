import { D, R, add, dot, length, scale, sub, unit, vec, type Pocket, type Rail, type V2 } from '../table/geometry';
import { INERTIA, type Ball } from './cloth';

const EPS = 1e-9;
const perp = (a: V2) => vec(-a.y, a.x);
const clamp = (v: number, max: number) => Math.max(-max, Math.min(max, v));
export function sweepCircle(p: V2, v: V2, radius: number): number {
  const approach = dot(p, v);
  if (approach >= -EPS) return Infinity;
  const c = dot(p, p) - radius ** 2;
  if (c <= 0) return 0;
  const a = dot(v, v), disc = approach ** 2 - a * c;
  return disc < 0 ? Infinity : c / (-approach + Math.sqrt(disc));
}
export function closest(p: V2, rail: Rail) {
  const axis = sub(rail.b, rail.a);
  return add(rail.a, scale(axis, Math.max(0, Math.min(1, dot(sub(p, rail.a), axis) / dot(axis, axis)))));
}
export function sweepRail(p: V2, v: V2, rail: Rail) {
  const side = sub(rail.b, rail.a), along = unit(side), n = perp(along);
  const rel = sub(p, rail.a), d = dot(rel, n), vn = dot(v, n);
  let hit = Math.min(sweepCircle(rel, v, R), sweepCircle(sub(p, rail.b), v, R));
  if (d * vn < -EPS) {
    const t = Math.max(0, (Math.sign(d) * R - d) / vn);
    const u = dot(add(rel, scale(v, t)), along);
    if (u >= 0 && u <= length(side)) hit = Math.min(hit, t);
  }
  return hit;
}
export function sweepPocket(p: V2, v: V2, pocket: Pocket) {
  const speed = dot(v, pocket.out);
  if (speed <= 0) return Infinity;
  const rel = sub(p, pocket.throat), depth = dot(rel, pocket.out);
  // Cross the throat, or enter the drop circle just beyond it after a jaw rebound.
  const crossing = Math.max(0, -depth / speed);
  const off = dot(add(rel, scale(v, crossing)), perp(pocket.out));
  const entry = sweepCircle(sub(p, pocket.center), v, pocket.radius - R * .56);
  return Math.min(Math.abs(off) <= pocket.halfWidth && depth < .09 ? crossing : Infinity,
    Number.isFinite(entry) && depth + entry * speed >= 0 ? entry : Infinity);
}
export function collideBalls(a: Ball, b: Ball) {
  const delta = sub(b.p, a.p), n = length(delta) ? unit(delta) : vec(1), t = perp(n);
  const overlap = D - length(delta);
  if (overlap > 0) {
    const fix = scale(n, (overlap + EPS) / 2);
    a.p = sub(a.p, fix); b.p = add(b.p, fix);
  }
  const rel = sub(b.v, a.v), vn = dot(rel, n);
  if (vn >= -EPS) return 0;
  const j = -1.96 * vn / 2;
  const jt = clamp(-(dot(rel, t) - R * (a.w.z + b.w.z)) / (2 + 2 * R * R / INERTIA), .055 * j);
  const impulse = add(scale(n, j), scale(t, jt));
  a.v = sub(a.v, impulse); b.v = add(b.v, impulse);
  a.w.z -= R * jt / INERTIA; b.w.z -= R * jt / INERTIA;
  return -vn;
}
export function collideRail(b: Ball, rail: Rail) {
  const delta = sub(b.p, closest(b.p, rail)), n = unit(delta), t = perp(n);
  const penetration = R - length(delta);
  if (penetration > 0) b.p = add(b.p, scale(n, penetration + EPS));
  const vn = dot(b.v, n);
  if (vn >= -EPS) return 0;
  // The cushion nose sits above the equator; tangential friction couples side and rolling spin.
  const rn = -.95 * R, rz = .312 * R;
  const normalSlip = vn + rz * dot(b.w, t);
  const j = -(1 + (rail.jaw ? .70 : .79)) * Math.min(0, normalSlip) / (1 + rz ** 2 / INERTIA);
  const tangentSlip = dot(b.v, t) + rn * b.w.z - rz * dot(b.w, n);
  const jt = clamp(-tangentSlip / (1 + (rn ** 2 + rz ** 2) / INERTIA), .14 * j);
  b.v = add(b.v, add(scale(n, j), scale(t, jt)));
  const roll = add(scale(t, rz * j / INERTIA), scale(n, -rz * jt / INERTIA));
  b.w.x += roll.x; b.w.y += roll.y; b.w.z += rn * jt / INERTIA;
  // If the angular impulse does not reverse inward motion, use a non-energizing stop.
  const remaining = dot(b.v, n);
  if (remaining < 0) b.v = sub(b.v, scale(n, remaining));
  return -vn;
}
