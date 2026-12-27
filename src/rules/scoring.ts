import type { PocketRun } from './match';

export const BALL_POINTS = 100;
export const RUN_BONUS = 25;
export const SEQUENCE_BONUS = 50;
export const DISTANCE_STEP_CM = 20;
export const DISTANCE_STEP_POINTS = 10;
export const MAX_DISTANCE_BONUS = 100;

export function distanceBonus(gapMeters: number) {
  const steps = Math.floor(gapMeters * 100 / DISTANCE_STEP_CM + 1e-9);
  return Math.min(MAX_DISTANCE_BONUS, Math.max(0, steps * DISTANCE_STEP_POINTS));
}

export function scoreRun(run: PocketRun) {
  if (!run.scoring) return 0;
  let points = run.distanceBonus ?? 0, previous: number | undefined;
  for (const { ball, respotted } of run.balls) {
    // A ball returned to play is neither a scoring ball nor part of a sequence.
    if (respotted) continue;
    points += BALL_POINTS;
    if (previous !== undefined) {
      points += RUN_BONUS;
      if (Math.abs(ball - previous) === 1) points += SEQUENCE_BONUS;
    }
    previous = ball;
  }
  return points;
}

export function rackScores(runs: readonly PocketRun[]) {
  const players: [number, number] = [0, 0];
  for (const run of runs) players[run.player] += scoreRun(run);
  return { players, rack: Math.max(...players) };
}
