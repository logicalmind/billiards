export type V2 = { x: number; y: number };
export const vec = (x = 0, y = 0): V2 => ({ x, y });
export const add = (a: V2, b: V2) => vec(a.x + b.x, a.y + b.y);
export const sub = (a: V2, b: V2) => vec(a.x - b.x, a.y - b.y);
export const scale = (a: V2, s: number) => vec(a.x * s, a.y * s);
export const dot = (a: V2, b: V2) => a.x * b.x + a.y * b.y;
export const length = (a: V2) => Math.hypot(a.x, a.y);
export const unit = (a: V2) => scale(a, 1 / (length(a) || 1));
export const inch = .0254;
export const HALF_X = 50 * inch, HALF_Y = 25 * inch;
export const R = 1.125 * inch, D = 2 * R;
export const HEAD = -HALF_X / 2, FOOT = HALF_X / 2;
export type Rail = { a: V2; b: V2; jaw: boolean };
export type Pocket = { id: number; center: V2; throat: V2; out: V2; halfWidth: number; radius: number };
const c = 4.55 * inch / Math.SQRT2, s = 5.05 * inch / 2;
export const rails: Rail[] = [];
export const pockets: Pocket[] = [];
function rail(a: V2, b: V2, jaw = false) { rails.push({ a, b, jaw }); }
for (const y of [-1, 1]) {
  rail(vec(-HALF_X + c, y * HALF_Y), vec(-s, y * HALF_Y));
  rail(vec(s, y * HALF_Y), vec(HALF_X - c, y * HALF_Y));
  for (const x of [-1, 1]) {
    rail(vec(x * s, y * HALF_Y), vec(x * (s - .018), y * (HALF_Y + .06)), true);
  }
  pockets.push({ id: pockets.length, center: vec(0, y * (HALF_Y + .065)), throat: vec(0, y * (HALF_Y + .038)), out: vec(0, y), halfWidth: .050, radius: .068 });
}
for (const x of [-1, 1]) {
  rail(vec(x * HALF_X, -HALF_Y + c), vec(x * HALF_X, HALF_Y - c));
  for (const y of [-1, 1]) {
    rail(vec(x * (HALF_X - c), y * HALF_Y), vec(x * (HALF_X - c + .046), y * (HALF_Y + .057)), true);
    rail(vec(x * HALF_X, y * (HALF_Y - c)), vec(x * (HALF_X + .057), y * (HALF_Y - c + .046)), true);
    const out = unit(vec(x, y)), mouth = vec(x * (HALF_X - c / 2), y * (HALF_Y - c / 2));
    pockets.push({ id: pockets.length, center: add(mouth, scale(out, .098)), throat: add(mouth, scale(out, .049)), out, halfWidth: .047, radius: .069 });
  }
}
export function legalPlacement(p: V2, occupied: readonly V2[], kitchen = false) {
  return Number.isFinite(p.x) && Number.isFinite(p.y) && Math.abs(p.x) <= HALF_X - R && Math.abs(p.y) <= HALF_Y - R && (!kitchen || p.x <= HEAD)
    && pockets.every(k => length(sub(k.center, p)) >= k.radius + R)
    && occupied.every(q => length(sub(q, p)) >= D - 1e-9);
}
export function placementNear(p: V2, occupied: readonly V2[], kitchen = false): V2 | undefined {
  if (legalPlacement(p, occupied, kitchen)) return p;
  for (let i = 1; i <= 110; i++) for (let j = 0; j < 24; j++) {
    const theta = j * Math.PI / 12, q = add(p, scale(vec(Math.cos(theta), Math.sin(theta)), i * R));
    if (legalPlacement(q, occupied, kitchen)) return q;
  }
}
export function respot(occupied: readonly V2[]): V2 {
  for (const direction of [1, -1]) for (let i = 0; i <= 500; i++) {
    const point = vec(FOOT + direction * i * .004, 0);
    if (legalPlacement(point, occupied)) return point;
  }
  const point = placementNear(vec(FOOT), occupied);
  if (!point) throw new Error('No legal spot on table');
  return point;
}
