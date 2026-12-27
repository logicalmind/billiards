import { HALF_X, HALF_Y, R, dot, sub, vec, type V2 } from '../table/geometry';
import { targets, type Match } from '../rules/match';
import { clampOffset, OFFSET } from '../physics/simulation';

export function dragSurface(el: HTMLElement, onPoint: (x: number, y: number) => void, opts: { cancel?: () => void; start?: () => void; enabled: () => boolean }) {
  let active: number | undefined;
  el.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0 || !opts.enabled()) return;
    opts.start?.(); active = e.pointerId; el.setPointerCapture(e.pointerId); onPoint(e.clientX, e.clientY);
  });
  el.addEventListener('pointermove', e => {
    if (e.pointerId === active && opts.enabled()) onPoint(e.clientX, e.clientY);
  });
  el.addEventListener('pointerup', e => {
    if (e.pointerId !== active) return;
    if (opts.enabled()) onPoint(e.clientX, e.clientY);
    active = undefined;
  });
  const cancel = (e: PointerEvent) => { if (e.pointerId === active) { active = undefined; opts.cancel?.(); } };
  el.addEventListener('pointercancel', cancel); el.addEventListener('lostpointercapture', cancel);
}
export function aimAt(from: V2, to: V2, fallback: number) {
  const d = sub(to, from); return Math.hypot(d.x, d.y) > R * .45 ? Math.atan2(d.y, d.x) : fallback;
}
export function autoAim(match: Match, fallback: number) {
  const eligible = match.mode === 'nine' || (match.mode === 'eight' && (match.groups[match.player] || match.format === 'clearance'))
    ? targets(match.situation) : undefined;
  let distanceSq = Infinity, angle = fallback;
  for (const ball of match.sim.balls) {
    if (ball.id === 0 || ball.pocket !== undefined || (eligible && !eligible.includes(ball.id))) continue;
    const d = sub(ball.p, match.cue.p), candidate = dot(d, d);
    if (candidate < distanceSq) {
      distanceSq = candidate;
      angle = Math.atan2(d.y, d.x);
    }
  }
  return angle;
}
export function boundPlacement(p: V2) {
  return vec(Math.max(-HALF_X + R, Math.min(HALF_X - R, p.x)), Math.max(-HALF_Y + R, Math.min(HALF_Y - R, p.y)));
}
export function spinControl(face: HTMLElement, x: HTMLInputElement, y: HTMLInputElement, center: HTMLButtonElement, changed: (p: V2) => void) {
  let p = vec(), previous = p;
  function set(next: V2) {
    p = clampOffset(next); x.value = String(Math.round(p.x / OFFSET * 100)); y.value = String(Math.round(p.y / OFFSET * 100));
    face.style.setProperty('--tip-x', `${50 + p.x * 47}%`); face.style.setProperty('--tip-y', `${50 - p.y * 47}%`);
    changed(p);
  }
  const label = (v: number, a: string, b: string) => v === 0 ? 'Center' : `${Math.abs(v)}% ${v < 0 ? a : b}`;
  for (const el of [x,y]) el.addEventListener('input', () => set(vec(x.valueAsNumber / 100 * OFFSET, y.valueAsNumber / 100 * OFFSET)));
  function updateLabels() {
    x.setAttribute('aria-valuetext', label(x.valueAsNumber, 'left', 'right'));
    y.setAttribute('aria-valuetext', label(y.valueAsNumber, 'draw', 'follow'));
  }
  const write = (next: V2) => { set(next); updateLabels(); };
  for (const el of [x,y]) el.addEventListener('input', updateLabels);
  center.addEventListener('click', () => write(vec()));
  dragSurface(face, (cx, cy) => {
    const rect = face.getBoundingClientRect();
    write(vec(((cx - rect.left) / rect.width - .5) / .47, (.5 - (cy - rect.top) / rect.height) / .47));
  }, { enabled: () => !x.disabled, start: () => { previous = p; }, cancel: () => write(previous) });
  write(vec());
  return { reset: () => write(vec()) };
}
