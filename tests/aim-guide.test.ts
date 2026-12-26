import { describe, expect, it } from 'vitest';
import { objectDirection, traceAim, traceAimPath, traceShotInteractions } from '../src/physics/aim-guide';
import { Simulation } from '../src/physics/simulation';
import { D, HALF_X, HALF_Y, R, length, pockets, scale, sub, unit, vec } from '../src/table/geometry';

const origin = vec(), forward = vec(1);
const shot = { angle: 0, power: .7, offset: vec() };
const cueOnly = (p: typeof origin) => new Simulation([{ id: 0, p }]).balls;
const pathLength = (path: ReturnType<typeof traceAimPath>) => path.reduce((sum, { from, to }) => sum + length(sub(to, from)), 0);

describe('aim and collision guides', () => {
  it('stops the aim ray at first ball contact, skipping pocketed balls', () => {
    const sim = new Simulation([{ id: 0, p: origin }, { id: 1, p: vec(.25) }, { id: 2, p: vec(.6) }, { id: 3, p: vec(.4, .03) }]);
    sim.balls[1].pocket = 0;
    const { distance, target } = traceAim(sim.balls, origin, forward);
    expect(target?.id).toBe(3);
    expect(distance).toBeCloseTo(.4 - Math.sqrt(D ** 2 - .03 ** 2), 8);
    expect(traceAim(sim.balls, origin, vec(-1)).target).toBeUndefined();
  });

  it('blocks the direct collision pointer beyond a cushion or pocket', () => {
    const sim = new Simulation([{ id: 0, p: origin }, { id: 1, p: vec(1.5) }, { id: 2, p: vec(0, 1) }]);
    for (const [angle, direction, id, centerDistance] of [[0, forward, 1, 1.5], [Math.PI / 2, vec(0, 1), 2, 1]] as const) {
      expect(traceAim([sim.balls[0]], origin, direction)).toEqual({ distance: Infinity, target: undefined });
      const { distance, target } = traceAim(sim.balls, origin, direction);
      expect(target?.id).toBe(id);
      expect(distance).toBeCloseTo(centerDistance - D, 8);
      expect(objectDirection(origin, direction, { ...shot, angle, power: 1 }, distance, target!)).toBeUndefined();
    }
  });

  it('ricochets off multiple cushions and shares the chosen length across all legs', () => {
    const path = traceAimPath(cueOnly(vec(.4)), { ...shot, angle: Math.atan2(1, .14), power: 1 }, 3);
    expect(Math.max(...path.map(({ to }) => to.y))).toBeCloseTo(HALF_Y - R, 8);
    expect(Math.min(...path.map(({ to }) => to.y))).toBeCloseTo(-HALF_Y + R, 8);
    expect(pathLength(path)).toBeCloseTo(3, 8);
  });

  it('stops at the first ball encountered after a bank', () => {
    const sim = new Simulation([{ id: 0, p: origin }, { id: 1, p: vec(.45) }]);
    const path = traceAimPath(sim.balls, { ...shot, angle: Math.PI, power: 1 }, 3);
    expect(Math.min(...path.map(({ to }) => to.x))).toBeCloseTo(-HALF_X + R, 8);
    expect(path.at(-1)!.to.x).toBeCloseTo(.45 - D, 8);
    expect(sim.balls[0].p).toEqual(origin);
    expect(sim.balls[1].p).toEqual(vec(.45));
  });

  it('ricochets off a pocket jaw but stops when the path enters a pocket', () => {
    const jaw = traceAimPath(cueOnly(vec(.04, .4)), { ...shot, angle: Math.PI / 2 }, .5);
    expect(jaw.at(-1)!.to.x).toBeLessThan(.04);
    for (const pocket of [pockets[1], pockets[5]]) {
      const angle = Math.atan2(pocket.out.y, pocket.out.x);
      const drop = traceAimPath(cueOnly(sub(pocket.throat, scale(pocket.out, .3))), { ...shot, angle }, 3);
      expect(length(sub(drop.at(-1)!.to, pocket.throat))).toBeCloseTo(0, 8);
    }
  });

  it('ends a soft shot where the live ball stops and extends farther with follow or power', () => {
    const sim = new Simulation([{ id: 0, p: origin }]);
    const draw = { ...shot, power: .14, offset: vec(0, -.6) };
    const softPath = traceAimPath(sim.balls, draw, 3);
    sim.shoot(draw);
    while (!sim.settled) sim.step();
    expect(softPath.at(-1)!.to.x).toBeCloseTo(sim.balls[0].p.x, 8);
    expect(traceAimPath(cueOnly(origin), { ...draw, offset: vec(0, .6) }, 3).at(-1)!.to.x).toBeGreaterThan(.38);
    expect(pathLength(traceAimPath(cueOnly(origin), { ...draw, power: .5 }, 1))).toBeCloseTo(1, 8);
  });

  it('shows opposite bank deflections for left and right sidespin', () => {
    const bank = { ...shot, power: 1 };
    const ends = [-.55, 0, .55].map(x => {
      const path = traceAimPath(cueOnly(origin), { ...bank, offset: vec(x) }, 2);
      expect(Math.max(...path.map(({ to }) => to.x))).toBeCloseTo(HALF_X - R, 8);
      return path.at(-1)!.to.y;
    });
    expect(ends[1]).toBeCloseTo(0, 8);
    expect(Math.abs(ends[0])).toBeGreaterThan(.05);
    expect(ends[0]).toBeCloseTo(-ends[2], 8);
  });

  it('matches live object-ball direction on a cut with either English without mutating the rack', () => {
    const layout = [{ id: 0, p: origin }, { id: 1, p: vec(.8, .012) }];
    const angles = [-.42, 0, .42].map(x => {
      const sim = new Simulation(layout);
      const { distance, target } = traceAim(sim.balls, origin, forward);
      const strike = { ...shot, offset: vec(x, .18) };
      const predicted = objectDirection(origin, forward, strike, distance, target!)!;
      expect(sim).toEqual(new Simulation(layout));
      sim.shoot(strike);
      for (let i = 0; i < 600 && !sim.events.length; i++) sim.step();
      expect(sim.events[0]).toMatchObject({ kind: 'ball', a: 0, b: 1 });
      const actual = unit(sim.balls[1].v);
      expect(predicted.x).toBeCloseTo(actual.x, 8);
      expect(predicted.y).toBeCloseTo(actual.y, 8);
      return Math.atan2(predicted.y, predicted.x);
    });
    expect(angles[0]).toBeGreaterThan(angles[1]);
    expect(angles[1]).toBeGreaterThan(angles[2]);
  });

  it('shows the cue deflection starting at impact and can draw it independently', () => {
    const layout = [{ id: 0, p: origin }, { id: 1, p: vec(.4, .025) }];
    const sim = new Simulation(layout);
    const preview = traceShotInteractions(sim.balls, shot, true, false);
    const first = preview.cuePath[0];
    expect(first.from.x).toBeCloseTo(.4 - Math.sqrt(D ** 2 - .025 ** 2), 6);
    expect(preview.cueContact).toEqual(first.from);
    expect(first.to.y).toBeLessThan(0);
    expect(preview.objectPaths.size).toBe(0);
    expect(preview.impacts).toHaveLength(0);
    expect(sim).toEqual(new Simulation(layout));
  });

  it('follows secondary collisions and puts markers between the balls at impact', () => {
    const sim = new Simulation([{ id: 0, p: origin }, { id: 1, p: vec(.24) }, { id: 2, p: vec(.48) }, { id: 3, p: vec(.23, .3) }]);
    const { cuePath, objectPaths, impacts } = traceShotInteractions(sim.balls, shot, false, true);
    expect(cuePath).toHaveLength(0);
    expect([...objectPaths.keys()]).toEqual([1, 2]);
    expect(objectPaths.get(2)?.[0]?.from.x).toBeCloseTo(.48, 8);
    expect(impacts[0].x).toBeCloseTo(.24 - D / 2, 6);
    expect(impacts[1].x).toBeCloseTo(.48 - D / 2, 6);
  });

  it('does not draw post-impact guides if the shot misses all remaining balls', () => {
    const sim = new Simulation([{ id: 0, p: origin }, { id: 1, p: vec(.25) }]);
    sim.balls[1].pocket = 0;
    const { cuePath, cueContact, objectPaths, impacts } = traceShotInteractions(sim.balls, shot, true, true);
    expect(cuePath).toHaveLength(0);
    expect(cueContact).toBeUndefined();
    expect(objectPaths.size).toBe(0);
    expect(impacts).toHaveLength(0);
  });

  it('does not show a pointer when the cue stops short, accounting for power and follow/draw', () => {
    const sim = new Simulation([{ id: 0, p: origin }, { id: 1, p: vec(.38) }]);
    const { distance, target } = traceAim(sim.balls, origin, forward);
    expect(objectDirection(origin, forward, { ...shot, power: .03 }, distance, target!)).toBeUndefined();
    expect(objectDirection(origin, forward, { ...shot, power: .14, offset: vec(0, -.6) }, distance, target!)).toBeUndefined();
    expect(objectDirection(origin, forward, { ...shot, power: .14, offset: vec(0, .6) }, distance, target!)).toEqual(forward);
  });
});
