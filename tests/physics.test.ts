import { describe, expect, it } from 'vitest';
import { D, HALF_X, HALF_Y, HEAD, R, add, length, pockets, rails, scale, sub, unit, vec } from '../src/table/geometry';
import { rack } from '../src/table/rack';
import { energy, G, SLIDE, slip } from '../src/physics/cloth';
import { collideBalls, collideRail } from '../src/physics/contacts';
import { clampOffset, FixedClock, makeBall, Simulation, STEP, strike } from '../src/physics/simulation';

const shot = { angle: 0, power: 1, offset: vec() };
const total = (s: Simulation) => s.balls.reduce((sum, b) => sum + energy(b), 0);
describe('grounded pool physics', () => {
  it('caps combined tip offset at half a ball radius', () => {
    expect(clampOffset(vec(.3, .4))).toEqual(vec(.3, .4));
    const offset = clampOffset(vec(.6, .8));
    expect(offset.x).toBeCloseTo(.3);
    expect(offset.y).toBeCloseTo(.4);
    const cue = makeBall(0, vec());
    strike(cue, { ...shot, offset: vec(1) });
    expect(R * Math.abs(cue.w.z) / length(cue.v)).toBeCloseTo(1.25);
  });
  it('loses 10 rad/s of stationary sidespin per second without reversing', () => {
    const sim = new Simulation([{ id: 0, p: vec() }]);
    const cue = sim.balls[0];
    cue.w.z = -20;
    for (let i = 0; i < 1 / STEP; i++) sim.step();
    expect(cue.w.z).toBeCloseTo(-10);
    expect(cue.p).toEqual(vec());
    for (let i = 0; i < 1.1 / STEP; i++) sim.step();
    expect(cue.w.z).toBeCloseTo(0);
    expect(sim.settled).toBe(true);
  });
  it('identifies when only spin prevents the table from settling', () => {
    const sim = new Simulation([{ id: 0, p: vec() }, { id: 1, p: vec(.3) }]);
    const [cue, object] = sim.balls;
    cue.w.z = -6;
    object.v = vec(.2);
    expect(sim.spinWait).toBeUndefined();
    object.v = vec();
    expect(sim.spinWait).toEqual({ cue: true, speed: 6 });
    expect(sim.settled).toBe(false);
    cue.pocket = 0;
    object.w.z = 2;
    expect(sim.spinWait).toEqual({ cue: false, speed: 2 });
    object.w.z = .04;
    expect(sim.spinWait).toBeUndefined();
    expect(sim.settled).toBe(true);
  });
  it('transfers nearly all head-on speed between equal balls', () => {
    const a = makeBall(0, vec()), b = makeBall(1, vec(D));
    a.v = vec(2); expect(collideBalls(a, b)).toBe(2);
    expect(b.v.x).toBeCloseTo(1.96); expect(a.v.x).toBeCloseTo(.04);
  });
  it('produces mirrored, nonzero bank angles for opposite side spin', () => {
    const rail = rails.find(r => r.a.x === HALF_X && !r.jaw)!;
    const backs = [-35, 0, 35].map(z => {
      const b = makeBall(0, vec(HALF_X - D / 2)); b.v = vec(2); b.w.z = z;
      collideRail(b, rail); expect(b.v.x).toBeLessThan(0); return b.v.y;
    });
    expect(Math.abs(backs[0])).toBeGreaterThan(.1); expect(backs[0]).toBeCloseTo(-backs[2]); expect(backs[1]).toBe(0);
  });
  it('follows, stops, or draws after an equal-ball hit and increases speed with power', () => {
    const velocity = [-.55, 0, .55].map(y => {
      const s = new Simulation([{ id: 0, p: vec() }, { id: 1, p: vec(D + .003) }]);
      s.shoot({ ...shot, power: .45, offset: vec(0, y) });
      for (let i = 0; i < 16; i++) s.step();
      return s.balls[0].v.x;
    });
    expect(velocity[0]).toBeLessThan(-.075); expect(Math.abs(velocity[1])).toBeLessThan(.09); expect(velocity[2]).toBeGreaterThan(.1);
    const cue = makeBall(0, vec());
    strike(cue, { ...shot, power: .5 }); const half = length(cue.v);
    strike(cue, shot); expect(length(cue.v)).toBeGreaterThan(half);
  });
  it('reaches roll within 2% of the slide time and distance', () => {
    const s = new Simulation([{ id: 0, p: vec() }]);
    const b = s.balls[0]; b.v.x = 2.6;
    const t = b.v.x / (3.5 * SLIDE * G), d = b.v.x * t - SLIDE * G * t ** 2 / 2;
    while (length(slip(b)) > 1e-8) s.step();
    expect(Math.abs(s.time - t) / t).toBeLessThan(.02);
    expect(Math.abs(b.p.x - d) / d).toBeLessThan(.02);
  });
  it('sinks slow balls through each throat and rejects a jaw graze', () => {
    for (const p of pockets) {
      const s = new Simulation([{ id: 0, p: add(p.throat, scale(p.out, -.05)) }]);
      s.balls[0].v = scale(p.out, .48);
      for (let i = 0; i < 400 && !s.settled; i++) s.step();
      expect(s.events.find(e => e.kind === 'pocket')).toMatchObject({ pocket: p.id, speed: expect.any(Number) });
    }
    const jaw = rails.findIndex(r => r.jaw && r.a.x > 0 && r.a.x < .1 && r.a.y > 0);
    const r = rails[jaw], delta = sub(r.b, r.a), n = unit(vec(delta.y, -delta.x));
    const p = add(r.a, scale(delta, .36));
    const s = new Simulation([{ id: 0, p: add(p, scale(n, .035)) }]); s.balls[0].v = scale(n, -.7);
    for (let i = 0; i < 14; i++) s.step();
    expect(s.events[0]).toMatchObject({ kind: 'rail', speed: expect.any(Number) });
    expect(s.events.some(e => e.kind === 'pocket')).toBe(false);
  });
  it('runs seeded maximum breaks without tunneling, overlap or energy gain', () => {
    for (const mode of ['eight', 'nine'] as const) {
      const layout = rack(mode, 38); expect(layout).toEqual(rack(mode, 38));
      expect(layout[0].p.x).toBeLessThan(HEAD);
      const s = new Simulation(layout); s.shoot(shot);
      for (let i = 0; i < 6000 && !s.settled; i++) {
        const before = total(s); s.step(); expect(total(s)).toBeLessThanOrEqual(before + 1e-8);
        const balls = s.balls.filter(b => b.pocket === undefined);
        for (let a = 0; a < balls.length; a++) {
          expect(Math.abs(balls[a].p.x)).toBeLessThan(HALF_X + .08);
          expect(Math.abs(balls[a].p.y)).toBeLessThan(HALF_Y + .08);
          for (let b = a + 1; b < balls.length; b++) expect(length(sub(balls[a].p, balls[b].p))).toBeGreaterThan(D - .0001);
        }
      }
      const contacts = s.events.filter(e => e.kind === 'ball');
      expect(contacts.length).toBeGreaterThan(9);
      expect(contacts.every(e => (e.speed ?? 0) > 0)).toBe(true);
      expect(s.settled).toBe(true);
    }
  });
  it('keeps non-pocketed balls on the table across varied breaks', () => {
    for (let seed = 1; seed <= 14; seed++) {
      const s = new Simulation(rack(seed % 2 ? 'eight' : 'nine', seed));
      s.shoot({ angle: (seed % 5 - 2) * .022, power: .83 + seed * .01, offset: vec((seed % 3 - 1) * .32, (seed % 4 - 2) * .22) });
      for (let i = 0; i < 4800 && !s.settled; i++) s.step();
      expect(s.settled).toBe(true);
      for (const b of s.balls.filter(b => b.pocket === undefined)) {
        expect(Math.abs(b.p.x)).toBeLessThan(HALF_X + .045);
        expect(Math.abs(b.p.y)).toBeLessThan(HALF_Y + .045);
      }
    }
  });
  it('has identical outcomes at different presentation rates', () => {
    function run(hz: number) {
      const s = new Simulation(rack('nine', 6)), clock = new FixedClock(); s.shoot(shot);
      for (let i = 0; i < hz * 28 && !s.settled; i++) clock.advance(1 / hz, () => { if (!s.settled) s.step(); });
      expect(s.settled).toBe(true); return [s.events, s.balls];
    }
    expect(run(144)).toEqual(run(30)); expect(1 / STEP).toBe(240);
  });
});
