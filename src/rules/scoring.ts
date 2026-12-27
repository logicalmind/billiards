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

export function scoreRunBreakdown(run: PocketRun) {
  const distance = run.scoring ? run.distanceBonus ?? 0 : 0;
  let total = distance, previous: number | undefined;
  const balls = run.balls.map(({ ball, respotted }) => {
    // A ball returned to play is neither a scoring ball nor part of a sequence.
    if (!run.scoring || respotted) return { ball, respotted, points: 0 };
    let points = BALL_POINTS;
    if (previous !== undefined) {
      points += RUN_BONUS;
      if (Math.abs(ball - previous) === 1) points += SEQUENCE_BONUS;
    }
    previous = ball;
    total += points;
    return { ball, respotted, points };
  });
  return { balls, distance, total };
}

export function scoreRun(run: PocketRun) { return scoreRunBreakdown(run).total; }

export function rackScores(runs: readonly PocketRun[]) {
  const players: [number, number] = [0, 0];
  for (const run of runs) players[run.player] += scoreRun(run);
  return { players, rack: Math.max(...players) };
}
