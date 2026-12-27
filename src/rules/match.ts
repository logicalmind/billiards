import { D, FOOT, HEAD, legalPlacement, length, placementNear, respot, sub, vec, type V2 } from '../table/geometry';
import { rack, type Mode } from '../table/rack';
import { Simulation, type Shot, type ShotEvent } from '../physics/simulation';
import { distanceBonus } from './scoring';

export type Group = 'solids' | 'stripes';
export type Player = 0 | 1;
export type MatchFormat = 'versus' | 'solo' | 'clearance';
export type Phase = 'place' | 'aim' | 'stroke' | 'moving' | 'over';
type Foul = 'Scratch' | 'No object ball contacted' | 'Wrong ball first' | 'Illegal break' | 'No rail or pocket after contact';
export type PocketRun = { player: Player; scoring: boolean; balls: { ball: number; respotted: boolean }[]; distanceBonus?: number };
export const group = (id: number): Group | undefined => id > 8 ? 'stripes' : id > 0 && id < 8 ? 'solids' : undefined;
const other = (player: Player): Player => player === 0 ? 1 : 0;
export function summarize(events: readonly ShotEvent[]) {
  let first: number | undefined;
  const made: number[] = [], railBalls = new Set<number>();
  let railAfter = false;
  for (const e of events) {
    if (e.kind === 'ball' && first === undefined && (e.a === 0 || e.b === 0)) first = e.a || e.b;
    if (e.kind === 'rail' && first !== undefined) { railBalls.add(e.ball); railAfter = true; }
    if (e.kind === 'pocket' && !made.includes(e.ball)) made.push(e.ball);
  }
  return { first, made, railAfter, objectRails: [...railBalls].filter(Boolean).length };
}
export interface Situation { mode: Mode; opening: boolean; player: Player; groups: [Group | undefined, Group | undefined]; onTable: number[]; format?: MatchFormat }
export function targets(s: Situation): number[] {
  if (s.mode === 'free' || (s.mode === 'eight' && s.opening)) return s.onTable;
  if (s.mode === 'nine') return s.onTable.length ? [Math.min(...s.onTable)] : [];
  const assigned = s.groups[s.player];
  if (s.format === 'clearance') {
    const remaining = s.onTable.filter(id => id !== 8);
    return remaining.length ? remaining : [8];
  }
  const legal = s.onTable.filter(id => group(id) && (!assigned || group(id) === assigned));
  return legal.length ? legal : [8];
}
export function adjudicate(s: Situation, events: readonly ShotEvent[]) {
  return resolveShot(s, summarize(events));
}
function resolveShot(s: Situation, { first, made, railAfter, objectRails }: ReturnType<typeof summarize>) {
  const scratch = made.includes(0), objectMade = made.filter(Boolean);
  const groups: Situation['groups'] = [...s.groups];
  const result: { player: Player; groups: typeof groups; place: boolean; spot?: number; winner?: Player; failed?: boolean; foul?: Foul; message: string } = {
    player: s.player, groups, place: scratch, message: scratch ? 'Scratch. Place the cue ball.' : objectMade.length ? 'Ball pocketed.' : 'Ready for the next shot.',
  };
  if (s.mode === 'free') return result;
  const legal = targets(s);
  const foul: Foul | undefined = scratch ? 'Scratch' : first === undefined ? 'No object ball contacted' : !legal.includes(first) ? 'Wrong ball first'
    : s.opening && !objectMade.length && objectRails < 4 ? 'Illegal break' : !s.opening && !objectMade.length && !railAfter ? 'No rail or pocket after contact' : undefined;
  result.foul = foul;
  result.place = !!foul;
  const eightMade = s.mode === 'eight' && made.includes(8), nineMade = s.mode === 'nine' && made.includes(9);
  const solo = s.format === 'solo' || s.format === 'clearance';
  const onEight = legal.length === 1 && legal[0] === 8 && (!!groups[s.player] || (solo && s.onTable.every(id => id === 8)));
  const illegalEight = eightMade && !s.opening && (!!foul || !onEight);
  if (solo && (foul || illegalEight)) {
    result.failed = true; result.place = false;
    result.message = `${foul ?? 'Illegal 8-ball'}. Solo run over.`;
    return result;
  }
  if (eightMade && !s.opening) result.winner = illegalEight ? other(s.player) : s.player;
  if (eightMade && s.opening) result.spot = 8;
  if (nineMade) { if (foul) result.spot = 9; else result.winner = s.player; }
  if (result.winner !== undefined) {
    result.place = false;
    result.message = solo ? 'You Win!' : `Player ${result.winner + 1} wins${illegalEight ? ' — illegal 8-ball' : ''}.`;
    return result;
  }
  if (foul) {
    result.player = other(s.player); result.message = `${foul}. Ball-in-hand for Player ${result.player + 1}.`;
  } else {
    if (s.mode === 'eight' && s.format !== 'clearance' && !s.opening && !groups[s.player]) {
      const chosen = objectMade.map(group).find(g => g !== undefined);
      if (chosen) {
        groups[s.player] = chosen;
        if (!solo) groups[other(s.player)] = chosen === 'solids' ? 'stripes' : 'solids';
      }
    }
    const ownGroup = groups[s.player];
    const keep = s.mode === 'nine' || s.opening ? objectMade.length > 0 : !!ownGroup && objectMade.some(id => group(id) === ownGroup);
    if (!solo && !keep) result.player = other(s.player);
    result.message = solo ? (objectMade.length ? 'Ball pocketed. Keep shooting.' : 'No ball pocketed. Ready for the next shot.')
      : keep ? `Player ${s.player + 1} stays at the table.` : `Player ${result.player + 1} to shoot.`;
  }
  if (result.spot !== undefined) result.message += ` The ${result.spot}-ball is respotted.`;
  return result;
}

export class Match {
  sim: Simulation;
  phase: Phase;
  opening: boolean;
  player: Player = 0;
  groups: Situation['groups'] = [undefined, undefined];
  winner?: Player;
  failed = false;
  message: string;
  readonly pocketRuns: PocketRun[] = [];
  private openRun?: PocketRun;
  get activePocketRun() { return this.openRun; }
  private before?: { situation: Situation; hitGaps: Map<number, number> };
  private firstShot = true;
  constructor(readonly mode: Mode, seed: number, readonly format: MatchFormat = 'versus') {
    this.sim = new Simulation(rack(mode, seed)); this.opening = mode !== 'free';
    this.phase = this.opening ? 'place' : 'aim';
    this.message = this.opening ? 'Place the cue ball behind the head string to break.' : 'Practice at your own pace.';
  }
  get solo() { return this.mode === 'free' || this.format !== 'versus'; }
  get situation(): Situation { return { mode: this.mode, format: this.format, opening: this.opening, player: this.player, groups: this.groups, onTable: this.sim.balls.filter(b => b.id && b.pocket === undefined).map(b => b.id) }; }
  get cue() { return this.sim.balls[0]; }
  private get occupied() { return this.sim.balls.filter(b => b.id && b.pocket === undefined).map(b => b.p); }
  valid(p: V2) { return legalPlacement(p, this.occupied, this.opening); }
  suggest() { return placementNear(vec(this.opening ? HEAD - .12 : -FOOT, 0), this.occupied, this.opening); }
  place(p: V2) {
    if (this.phase !== 'place' || !this.valid(p)) return false;
    this.sim.put(0, p); this.phase = 'aim'; this.message = this.opening ? 'Aim at the rack and break.' : 'Cue ball placed. Ready to shoot.'; return true;
  }
  prepare() {
    if (this.phase !== 'aim') return false;
    const situation = this.situation, hitGaps = new Map<number, number>();
    if (!this.firstShot) {
      const cue = this.cue.p;
      for (const ball of this.sim.balls) {
        if (ball.id && ball.pocket === undefined) hitGaps.set(ball.id, length(sub(cue, ball.p)) - D);
      }
    }
    this.before = { situation, hitGaps };
    this.phase = 'stroke'; return true;
  }
  release(shot: Shot) {
    if (this.phase !== 'stroke') return;
    this.sim.shoot(shot); this.phase = 'moving';
  }
  tick() {
    if (this.phase !== 'moving') return false;
    this.sim.step();
    return this.sim.settled && this.finishShot();
  }
  skipSpin() {
    if (this.phase !== 'moving' || !this.sim.spinWait) return false;
    for (const ball of this.sim.balls) {
      if (ball.pocket !== undefined) continue;
      ball.v = vec();
      ball.w = { x: 0, y: 0, z: 0 };
    }
    return this.finishShot();
  }
  private finishShot() {
    const { situation: before, hitGaps } = this.before!, summary = summarize(this.sim.events);
    const result = resolveShot(before, summary);
    const shooter = before.player, pocketed = summary.made.filter(ball => ball !== 0);
    const scored = pocketed.length > 0 && !summary.made.includes(0) && !result.foul && !result.failed && (result.winner === undefined || result.winner === shooter);
    let run = scored && this.openRun?.player === shooter ? this.openRun : undefined;
    if (pocketed.length) {
      if (!run) {
        run = { player: shooter, scoring: scored, balls: [] };
        this.pocketRuns.push(run);
      }
      for (const ball of pocketed) run.balls.push({ ball, respotted: ball === result.spot });
      // Use the starting gap to the first ball actually hit, not the eventual pot or cue path length.
      const gap = summary.first === undefined ? undefined : hitGaps.get(summary.first);
      if (scored && gap !== undefined && pocketed.some(ball => ball !== result.spot)) {
        const bonus = distanceBonus(gap);
        if (bonus) run.distanceBonus = (run.distanceBonus ?? 0) + bonus;
      }
    }
    this.openRun = scored && result.player === shooter ? run : undefined;
    this.player = result.player; this.groups = result.groups; this.winner = result.winner; this.failed = !!result.failed;
    if (result.spot !== undefined) this.sim.put(result.spot, respot(this.occupied));
    const cleared = this.mode === 'free' && this.sim.balls.every(b => b.id === 0 || b.pocket !== undefined);
    this.opening = this.firstShot = false; this.message = cleared ? 'You Win!' : result.message;
    this.phase = cleared || this.failed || result.winner !== undefined ? 'over' : result.place ? 'place' : 'aim';
    if (this.phase === 'over' && this.cue.pocket !== undefined) this.sim.put(0, this.suggest() ?? vec(-FOOT));
    return true;
  }
}
