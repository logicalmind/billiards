import { expect, it } from 'vitest';
import { D, add, length, pockets, scale, sub, unit, vec } from '../src/table/geometry';
import { adjudicate, Match, targets } from '../src/rules/match';
import { Simulation, type Shot } from '../src/physics/simulation';

function play(match: Match, shot: Shot) {
  expect(match.prepare()).toBe(true);
  match.release(shot);
  for (let i = 0; i < 4800 && match.phase === 'moving'; i++) match.tick();
  expect(match.phase).not.toBe('moving');
}

// Searching for playable shots runs many complete simulations on slower CI runners.
for (const mode of ['eight', 'nine'] as const) it(`completes a full seeded ${mode}-ball rack with real shots`, { timeout: 20_000 }, () => {
  const match = new Match(mode, 38);
  expect(match.place(match.suggest()!)).toBe(true);
  play(match, { angle: 0, power: 1, offset: vec() });
  let legalPots = 0;
  // Drive competitive state with legal placement and actual contacts, not injected events.
  // Use deliberate misses to produce ball-in-hand for deterministic test shots.
  for (let attempt = 0; attempt < 38 && match.phase !== 'over'; attempt++) {
    if (match.phase === 'aim') { play(match, { angle: Math.PI, power: .03, offset: vec() }); continue; }
    expect(match.phase).toBe('place');
    const balls = match.sim.balls.filter(b => b.id && b.pocket === undefined);
    const situation = match.situation;
    const legal = targets(situation);
    let chosen: { shot: Shot; start: ReturnType<typeof vec> } | undefined;
    search: for (const ball of balls.filter(b => legal.includes(b.id))) {
      for (const pocket of [...pockets].sort((a,b) => length(sub(a.center, ball.p)) - length(sub(b.center, ball.p)))) {
        for (const shift of [0, -.013, .013, -.027, .027]) {
          const target = add(pocket.throat, scale(vec(-pocket.out.y, pocket.out.x), shift));
          const u = unit(sub(target, ball.p)), start = sub(ball.p, scale(u, D + .008));
          if (!match.valid(start)) continue;
          for (const power of [.32, .47, .62, .82]) {
            const shot = { angle: Math.atan2(u.y, u.x), power, offset: vec() };
            const sim = new Simulation([{ id: 0, p: start }, ...balls]); sim.shoot(shot);
            for (let i = 0; i < 3600 && !sim.settled; i++) sim.step();
            const result = adjudicate(situation, sim.events);
            if (!result.foul && sim.events.some(e => e.kind === 'pocket' && e.ball === ball.id)) { chosen = { shot, start }; break search; }
          }
        }
      }
    }
    expect(chosen, `clear shot for ${mode}, remaining ${balls.map(b => b.id)}`).toBeDefined();
    expect(match.place(chosen!.start)).toBe(true);
    play(match, chosen!.shot); legalPots++;
  }
  expect(legalPots).toBeGreaterThan(4);
  expect(match.phase).toBe('over'); expect(match.winner).toBeDefined();
});
