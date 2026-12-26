import { expect, it } from 'vitest';
import { spinGain } from '../src/audio/shot-sounds';
import { spinFriction } from '../src/physics/cloth';
import { makeBall } from '../src/physics/simulation';
import { R, vec } from '../src/table/geometry';

it('tracks side spin and sliding draw, but ignores clean rolling', () => {
  const cue = makeBall(0, vec());
  cue.v = vec(.8);
  cue.w.y = .8 / R;
  expect(spinFriction(cue)).toBeCloseTo(0, 8);
  cue.w.z = -24;
  expect(spinFriction(cue)).toBeCloseTo(24);
  cue.w.z = 0;
  cue.w.y *= -1;
  expect(spinFriction(cue)).toBeGreaterThan(0);
});

it('gives spinning balls more presence as they slow without sounding a stopped ball', () => {
  const rolling = spinGain(16, .7), slowing = spinGain(16, .15), stopped = spinGain(16, 0);
  expect(rolling).toBeGreaterThan(0);
  expect(slowing).toBeGreaterThan(rolling);
  expect(stopped).toBeGreaterThan(slowing);
  expect(spinGain(8, 0)).toBeLessThan(stopped);
  expect(spinGain(0, 0)).toBe(0);
});
