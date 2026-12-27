import { expect, it } from 'vitest';
import { D, FOOT, HEAD, legalPlacement, vec } from '../src/table/geometry';
import type { ShotEvent } from '../src/physics/simulation';
import { adjudicate, Match, targets, type Situation } from '../src/rules/match';
import { distanceBonus, rackScores, scoreRun, scoreRunBreakdown } from '../src/rules/scoring';
const hit = (b: number): ShotEvent => ({ kind: 'ball', a: 0, b, time: 0 });
const drop = (ball: number): ShotEvent => ({ kind: 'pocket', ball, pocket: 0, time: 1 });
const rail = (ball: number): ShotEvent => ({ kind: 'rail', ball, time: .5 });
const eight: Situation = { mode: 'eight', player: 0, opening: false, groups: [undefined, undefined], onTable: [1, 2, 8, 9, 10] };
const nine: Situation = { ...eight, mode: 'nine', onTable: [1, 2, 9] };
it('leaves the break open and assigns groups in pocket order afterward', () => {
  expect(adjudicate({ ...eight, opening: true }, [hit(1), drop(1)]).groups).toEqual([undefined, undefined]);
  expect(adjudicate(eight, [hit(1), drop(9), drop(1)])).toMatchObject({ groups: ['stripes', 'solids'], player: 0 });
  expect(adjudicate({ ...eight, groups: ['solids', 'stripes'] }, [hit(1), drop(9)]).player).toBe(1);
});
it('spots break 8s and distinguishes legal wins from premature or foul 8s', () => {
  expect(adjudicate({ ...eight, opening: true }, [hit(1), drop(8)])).toMatchObject({ spot: 8, player: 0 });
  const assigned: Situation = { ...eight, groups: ['solids', 'stripes'] };
  expect(adjudicate(assigned, [hit(1), drop(1), drop(2), drop(8)]).winner).toBe(1);
  const clear = { ...assigned, onTable: [8, 9] };
  expect(adjudicate(clear, [hit(8), drop(8)]).winner).toBe(0);
  expect(adjudicate(clear, [hit(8), drop(8), drop(0)]).winner).toBe(1);
});
it('requires low-ball-first and resolves combinations, scratches and foul respots', () => {
  expect(adjudicate(nine, [hit(1), drop(9)]).winner).toBe(0);
  expect(adjudicate({ ...nine, opening: true }, [hit(1), drop(9)]).winner).toBe(0);
  expect(adjudicate(nine, [hit(2), drop(9)])).toMatchObject({ spot: 9, foul: 'Wrong ball first', player: 1, place: true });
  expect(adjudicate(nine, [hit(1), drop(0), drop(9)])).toMatchObject({ foul: 'Scratch', spot: 9 });
  expect(adjudicate(nine, [hit(1), drop(2)]).player).toBe(0);
});
it('counts distinct post-contact rails and passes when nothing is made', () => {
  expect(adjudicate({ ...eight, opening: true }, [rail(2), hit(1), rail(1), rail(1), rail(9), rail(8)])).toMatchObject({ foul: 'Illegal break', place: true });
  expect(adjudicate({ ...eight, opening: true }, [hit(1), rail(1), rail(2), rail(9), rail(8)]).player).toBe(1);
  expect(adjudicate(eight, [hit(1)]).foul).toBe('No rail or pocket after contact');
  expect(adjudicate(eight, [rail(0)]).foul).toBe('No object ball contacted');
});
it('supports solo scratch placement without rules or turns', () => {
  expect(adjudicate({ ...eight, mode: 'free' }, [drop(0), drop(8)])).toMatchObject({ place: true, player: 0 });
});
function finishShot(match: Match, ...events: ShotEvent[]) {
  expect(match.prepare()).toBe(true);
  match.release({ angle: 0, power: 0, offset: vec() });
  for (const event of events) {
    if (event.kind === 'pocket') match.sim.balls.find(ball => ball.id === event.ball)!.pocket = event.pocket;
  }
  match.sim.events.push(...events);
  expect(match.tick()).toBe(true);
}
it('groups scoring runs in drop order and counts every ball in a combo', () => {
  const match = new Match('free', 2);
  finishShot(match, hit(1), drop(5), drop(1));
  expect(match.activePocketRun?.balls.map(entry => entry.ball)).toEqual([5, 1]);
  finishShot(match, hit(3), drop(3));
  expect(match.activePocketRun?.balls.map(entry => entry.ball)).toEqual([5, 1, 3]);
  finishShot(match, hit(4), rail(4));
  expect(match.activePocketRun).toBeUndefined();
  finishShot(match, hit(4), drop(4));
  finishShot(match, hit(2), drop(2), drop(0));
  expect(match.activePocketRun).toBeUndefined();
  expect(match.pocketRuns.map(run => [run.scoring, run.balls.map(entry => entry.ball)])).toEqual([
    [true, [5, 1, 3]], [true, [4]], [false, [2]],
  ]);
});
it('stacks numbered and regular streak bonuses in pocket order across shots', () => {
  const match = new Match('free', 2);
  finishShot(match, drop(3), drop(4));
  finishShot(match, drop(5));
  expect(rackScores(match.pocketRuns)).toEqual({ players: [450, 0], rack: 450 });
  finishShot(match, hit(2), rail(2));
  finishShot(match, drop(2), drop(1));
  expect(match.pocketRuns.map(scoreRun)).toEqual([450, 275]);
  finishShot(match, drop(6), drop(0));
  expect(rackScores(match.pocketRuns)).toEqual({ players: [725, 0], rack: 725 });
});
it('compares the higher individual score, regardless of who wins the match', () => {
  const match = new Match('nine', 2);
  expect(match.place(match.suggest()!)).toBe(true);
  finishShot(match, hit(1), drop(1), drop(2));
  finishShot(match, hit(3), rail(3));
  match.sim.put(3, vec(match.cue.p.x + D + .05, match.cue.p.y));
  finishShot(match, hit(3), drop(3), drop(9));
  expect(match.winner).toBe(1);
  expect(rackScores(match.pocketRuns)).toEqual({ players: [275, 225], rack: 275 });
});
it('awards distance points in 20 cm steps up to 100 points', () => {
  expect([-.01, .199, .2, .4, 1.99, 2, 2.8].map(distanceBonus)).toEqual([0, 0, 10, 20, 90, 100, 100]);
});
it('uses the pre-shot gap to the first hit once per scoring shot, exempting the break and scratches', () => {
  const match = new Match('free', 2);
  match.sim.put(0, vec(-.7));
  match.sim.put(1, vec(.5 + D));
  finishShot(match, hit(1), drop(4));
  expect(scoreRun(match.pocketRuns[0])).toBe(100);

  match.sim.put(2, vec(-.7 + D + .05, .1));
  match.sim.put(3, vec(-.7 + D + .1, -.1));
  expect(match.prepare()).toBe(true);
  match.release({ angle: 0, power: 0, offset: vec() });
  match.sim.put(1, vec(-.45, .25));
  match.sim.balls[2].pocket = match.sim.balls[3].pocket = 0;
  match.sim.events.push(hit(1), hit(2), drop(3), drop(2));
  expect(match.tick()).toBe(true);
  const breakdown = scoreRunBreakdown(match.pocketRuns[0]);
  expect(breakdown.balls.map(({ ball, points }) => [ball, points])).toEqual([[4, 100], [3, 175], [2, 175]]);
  expect(breakdown.distance).toBe(60);
  expect(breakdown.total).toBe(510);

  match.sim.put(1, vec(.5 + D));
  finishShot(match, hit(1), drop(5), drop(0));
  expect(rackScores(match.pocketRuns).rack).toBe(510);
});
it('skips residual spin without moving balls or bypassing foul and turn rules', () => {
  const match = new Match('nine', 2);
  expect(match.skipSpin()).toBe(false);
  expect(match.place(match.suggest()!)).toBe(true);
  expect(match.prepare()).toBe(true);
  match.release({ angle: 0, power: 0, offset: vec() });
  const object = match.sim.balls[2];
  match.cue.w.z = 20;
  object.w.z = -4;
  object.v = vec(.1);
  match.sim.events.push(hit(2));
  expect(match.skipSpin()).toBe(false);
  expect(match.phase).toBe('moving');
  expect(match.cue.w.z).toBe(20);
  object.v = vec();
  const positions = match.sim.balls.map(ball => ball.p);
  expect(match.skipSpin()).toBe(true);
  expect(match.sim.balls.map(ball => ball.p)).toEqual(positions);
  expect(match.sim.settled).toBe(true);
  expect(match.message).toContain('Wrong ball first');
  expect(match.player).toBe(1);
  expect(match.phase).toBe('place');
  expect(match.skipSpin()).toBe(false);
});
it('ends free play only when all object balls are sunk, even with a final scratch', () => {
  const match = new Match('free', 2);
  finishShot(match, ...match.situation.onTable.filter(id => id !== 15).map(drop));
  expect(match.phase).toBe('aim');
  finishShot(match, drop(15), drop(0));
  expect(match.phase).toBe('over');
  expect(match.message).toBe('You Win!');
  expect(match.cue.pocket).toBeUndefined();
  expect(match.situation.onTable).toEqual([]);
  expect(match.prepare()).toBe(false);
});
it('tracks streaks by shooter and marks respotted balls in the history', () => {
  const match = new Match('eight', 2);
  expect(match.place(match.suggest()!)).toBe(true);
  finishShot(match, hit(1), drop(8));
  expect(match.activePocketRun).toEqual({ player: 0, scoring: true, balls: [{ ball: 8, respotted: true }] });
  expect(rackScores(match.pocketRuns).rack).toBe(0);
  finishShot(match, hit(1), drop(1), drop(0));
  expect(match.player).toBe(1);
  expect(match.place(match.suggest()!)).toBe(true);
  finishShot(match, hit(9), drop(9));
  expect(match.activePocketRun?.player).toBe(1);
  expect(match.pocketRuns.slice(1)).toEqual([
    { player: 0, scoring: false, balls: [{ ball: 1, respotted: false }] },
    { player: 1, scoring: true, balls: [{ ball: 9, respotted: false }], distanceBonus: 70 },
  ]);
  expect(rackScores(match.pocketRuns)).toEqual({ players: [0, 170], rack: 170 });
});
it('keeps the table after a legal solo miss and wins group clearance without clearing the other group', () => {
  const match = new Match('eight', 2, 'solo');
  expect(match.place(match.suggest()!)).toBe(true);
  finishShot(match, hit(15), drop(15));
  expect(match.groups).toEqual([undefined, undefined]);
  finishShot(match, hit(1), drop(1));
  expect(match.groups).toEqual(['solids', undefined]);
  finishShot(match, hit(2), rail(2));
  expect(match.phase).toBe('aim');
  expect(match.player).toBe(0);
  expect(match.activePocketRun).toBeUndefined();
  finishShot(match, hit(2), ...[2, 3, 4, 5, 6, 7].map(drop));
  expect(targets(match.situation)).toEqual([8]);
  finishShot(match, hit(8), drop(8));
  expect(match).toMatchObject({ phase: 'over', failed: false, winner: 0 });
  expect(match.situation.onTable).toContain(9);
});
it('requires both groups to clear before the 8 in full clearance', () => {
  const match = new Match('eight', 2, 'clearance');
  expect(match.place(match.suggest()!)).toBe(true);
  finishShot(match, hit(8), drop(8));
  expect(match.situation.onTable).toContain(8);
  finishShot(match, hit(1), ...[1, 2, 3, 4, 5, 6, 7].map(drop));
  expect(match.groups).toEqual([undefined, undefined]);
  expect(targets(match.situation)).toEqual([9, 10, 11, 12, 13, 14, 15]);
  expect(adjudicate(match.situation, [hit(9), drop(8)])).toMatchObject({ failed: true, message: 'Illegal 8-ball. Solo run over.' });
  finishShot(match, hit(9), ...[9, 10, 11, 12, 13, 14, 15].map(drop));
  expect(targets(match.situation)).toEqual([8]);
  finishShot(match, hit(8), drop(8));
  expect(match).toMatchObject({ phase: 'over', failed: false, winner: 0 });
});
it('ends a solo 9-ball on a foul without awarding points or erasing earlier points', () => {
  const match = new Match('nine', 2, 'solo');
  expect(match.place(match.suggest()!)).toBe(true);
  finishShot(match, hit(1), drop(1));
  expect(rackScores(match.pocketRuns).rack).toBe(100);
  finishShot(match, hit(3), drop(9));
  expect(match).toMatchObject({ phase: 'over', player: 0, failed: true, winner: undefined });
  expect(match.message).toContain('Wrong ball first');
  expect(rackScores(match.pocketRuns).rack).toBe(100);
  expect(adjudicate({ ...nine, format: 'solo' }, [hit(1), drop(9)])).toMatchObject({ winner: 0 });
  expect(adjudicate({ ...eight, format: 'solo', opening: true }, [hit(1)])).toMatchObject({ failed: true, foul: 'Illegal break' });
  expect(adjudicate({ ...eight, format: 'solo' }, [hit(1), drop(8)])).toMatchObject({ failed: true });
});
it('enforces match phases and respots without overlap', () => {
  const m = new Match('nine', 2);
  expect(m.prepare()).toBe(false); expect(m.place(vec(HEAD + .2))).toBe(false);
  expect(m.place(m.suggest()!)).toBe(true); expect(m.prepare()).toBe(true); expect(m.prepare()).toBe(false);
  m.release({ angle: 0, power: .4, offset: vec() });
  const nineBall = m.sim.balls.find(b => b.id === 9)!;
  nineBall.pocket = 1; m.cue.v = vec(); m.sim.events.push(hit(2), drop(9));
  m.sim.put(2, vec(FOOT));
  expect(m.tick()).toBe(true); expect(m.phase).toBe('place'); expect(m.player).toBe(1);
  const spotted = m.sim.balls.find(b => b.id === 9)!;
  expect(spotted.pocket).toBeUndefined(); expect(legalPlacement(spotted.p, m.sim.balls.filter(b => b.id !== 9).map(b => b.p))).toBe(true);
  expect(m.place(vec(FOOT))).toBe(false); expect(m.place(m.suggest()!)).toBe(true);
});
