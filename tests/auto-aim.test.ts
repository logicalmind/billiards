import { expect, it } from 'vitest';
import { autoAim } from '../src/input/shot-controls';
import { Simulation } from '../src/physics/simulation';
import { Match } from '../src/rules/match';
import { vec } from '../src/table/geometry';
import type { Mode } from '../src/table/rack';

function layout(mode: Mode) {
  const match = new Match(mode, 1);
  match.opening = false;
  match.sim = new Simulation([
    { id: 0, p: vec() },
    { id: 1, p: vec(0, .4) },
    { id: 2, p: vec(.2, -.2) },
    { id: 8, p: vec(-.3, 0) },
    { id: 9, p: vec(.15, 0) },
  ]);
  return match;
}

it('aims 9-ball at the center of the lowest remaining ball, not the closest', () => {
  const match = layout('nine');
  expect(autoAim(match, 0)).toBeCloseTo(Math.PI / 2);
  match.sim.balls.find(b => b.id === 1)!.pocket = 0;
  expect(autoAim(match, 0)).toBeCloseTo(-Math.PI / 4);
});

it('aims 8-ball at the closest ball in the current player’s group, then the 8', () => {
  const match = layout('eight');
  match.groups = ['stripes', 'solids'];
  match.player = 1;
  expect(autoAim(match, 0)).toBeCloseTo(-Math.PI / 4);
  match.sim.balls.find(b => b.id === 2)!.pocket = 0;
  expect(autoAim(match, 0)).toBeCloseTo(Math.PI / 2);
  match.sim.balls.find(b => b.id === 1)!.pocket = 0;
  expect(autoAim(match, 0)).toBeCloseTo(Math.PI);
});

it('aims at the closest object ball on an open table and in free play', () => {
  for (const mode of ['eight', 'free'] as const) {
    expect(autoAim(layout(mode), 1)).toBe(0);
  }
});

it('keeps the previous angle if no object balls remain', () => {
  const match = layout('free');
  for (const ball of match.sim.balls) if (ball.id !== 0) ball.pocket = 0;
  expect(autoAim(match, 1)).toBe(1);
});
