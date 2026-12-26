import { expect, it } from 'vitest';
import { spinMix } from '../src/audio/shot-sounds';
import { spinContactSpeed } from '../src/physics/cloth';
import { makeBall } from '../src/physics/simulation';
import { R, vec } from '../src/table/geometry';

it('tracks side spin and sliding draw, but ignores clean rolling', () => {
  const cue = makeBall(0, vec());
  cue.v = vec(.8);
  cue.w.y = .8 / R;
  expect(spinContactSpeed(cue)).toBeCloseTo(0, 8);
  cue.w.z = -24;
  const sideSlip = spinContactSpeed(cue);
  expect(sideSlip).toBeGreaterThan(0);
  expect(sideSlip).toBeLessThan(Math.abs(cue.w.z) * R);
  cue.w.z /= 2;
  expect(spinContactSpeed(cue)).toBeCloseTo(sideSlip / 2, 8);
  cue.w.z = 0;
  cue.w.y *= -1;
  expect(spinContactSpeed(cue)).toBeGreaterThan(0);
});

it('softens and darkens as the contact slows, with a quiet tail', () => {
  const rolling = spinMix(.024, .7), slowing = spinMix(.024, .15), stationary = spinMix(.024, 0);
  expect(rolling.gain).toBeGreaterThan(0);
  expect(slowing.gain).toBeGreaterThan(rolling.gain);
  expect(stationary.gain).toBeGreaterThan(slowing.gain);
  const tail = spinMix(.003, 0);
  expect(tail.gain).toBeGreaterThan(0);
  expect(tail.gain).toBeLessThan(stationary.gain * .1);
  expect(tail.cutoff).toBeLessThan(stationary.cutoff);
  expect(spinMix(0, 0).gain).toBe(0);
});
