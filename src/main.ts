import './styles.css';
import { ShotSounds } from './audio/shot-sounds';
import { TableScene } from './render/table-scene';
import { ballColor, ballStyleIds, ballStylePreference, ballStyles, randomBallStyle, type BallStyle } from './render/ball-styles';
import { randomTableStyle, tableStyleIds, tableStylePreference, tableStyles } from './render/table-styles';
import { Match, targets, type MatchFormat } from './rules/match';
import { BALL_POINTS, RUN_BONUS, SEQUENCE_BONUS, DISTANCE_STEP_CM, DISTANCE_STEP_POINTS, MAX_DISTANCE_BONUS, rackScores, scoreRunBreakdown } from './rules/scoring';
import { FixedClock, type Shot } from './physics/simulation';
import { spinContactSpeed } from './physics/cloth';
import { aimAt, autoAim, boundPlacement, dragSurface, spinControl } from './input/shot-controls';
import { add, length, vec } from './table/geometry';
import type { Mode } from './table/rack';

const app = document.querySelector<HTMLElement>('#app')!;
app.innerHTML = `
<header class="site-header"><div class="brand"><span class="brand-ball" aria-hidden="true">8</span><div>BILLIARDS SIMULATOR<small>EST. FOR THE LOVE OF POOL</small></div></div><span class="header-tag"><i></i> THE PRACTICE ROOM</span></header>
<div class="play-shell"><section class="intro"><div><p class="eyebrow"><span></span> THE BILLIARDS CLUB</p><h1>Room to <em>play.</em></h1><p class="lede">A proper table, a steady cue, and all the time you need.</p></div>
<div class="match-options"><nav class="modes" aria-label="Game mode"><button data-mode="eight" type="button"><b>8</b> 8-Ball</button><button data-mode="nine" type="button"><b>9</b> 9-Ball</button><button data-mode="free" type="button"><b>∞</b> Free play</button></nav>
<div class="appearance-field" id="format-field" hidden><label for="match-format">Match format</label><select id="match-format" name="matchFormat" aria-describedby="format-help"></select>
<p id="format-help">Any foul ends a solo run. Your points stay on the scoreboard.</p></div></div></section>
<div class="workspace">
<section class="table-panel" aria-label="Billiards table"><header class="table-header"><div><p class="eyebrow appearance-labels"><b id="table-label" role="status"></b><i aria-hidden="true"> · </i><b id="ball-label" role="status"></b></p><h2 id="match-title" tabindex="-1">Free play</h2></div><div class="table-header-tools"><div class="tag" id="target"></div><div class="table-view-controls"><label class="width-toggle" for="full-width"><input type="checkbox" id="full-width"> Full width</label><button class="quiet view-reset" id="reset-view" type="button">Reset view</button><div class="compact-tools"><button type="button" data-panel="settings-panel">Settings</button><button type="button" data-panel="history-panel">Balls sunk</button></div></div><div id="appearance-home"><div id="appearance-options"><div class="appearance-field"><label for="table-style">Table style</label><select id="table-style" name="tableStyle">
${tableStyleIds.map(id => `<option value="${id}">${tableStyles[id].name}</option>`).join('')}<option value="random">Random per rack</option></select></div><div class="appearance-field"><label for="ball-style">Ball style</label><select id="ball-style" name="ballStyle">
${ballStyleIds.map(id => `<option value="${id}">${ballStyles[id].name}</option>`).join('')}<option value="random">Random per rack</option></select></div></div></div></div></header>
<div class="table-stage" id="stage"><p id="graphics-error" hidden role="alert">This table needs WebGL 2. Try a current browser with hardware acceleration enabled.</p></div>
<footer class="table-footer">
<div class="shot-status"><p role="status" id="status"><svg class="spin-indicator" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10a8 8 0 1 0-1.8 7.1M20 4v6h-6"/></svg><span id="status-text"></span></p></div>
<div class="stop-spin-slot"><button type="button" id="stop-spin" hidden>Stop spin</button></div>
<div class="shot-action"><div class="shot-row">
<button type="button" class="aim-arrow" id="left" aria-label="Aim left">←</button>
<button id="shoot" class="shoot" type="button"><span>Take shot</span><span aria-hidden="true">↗</span></button>
<button type="button" class="aim-arrow" id="right" aria-label="Aim right">→</button>
</div><div id="place-arrows" hidden><button type="button" class="aim-arrow" id="up" aria-label="Move cue ball up">↑</button><button type="button" class="aim-arrow" id="down" aria-label="Move cue ball down">↓</button></div>
<div class="aim-feedback"><output id="fine-aim" for="left right" hidden>Fine aim: <span>0.000°</span></output></div>
<p class="hint" id="hint">Click, tap, or drag on the table to aim.</p></div>
<div id="compact-power"><button id="spin-toggle" type="button" aria-controls="spin-dock" aria-expanded="false">Spin</button></div></footer>
<section id="spin-dock" aria-label="Spin" hidden></section>
<div class="scoreboard">
<h3>Scoring</h3>
<div role="status" aria-atomic="true"><dl class="score-totals">
<div><dt>Current score</dt><dd id="rack-score">0</dd></div>
<div><dt id="best-score-label">Free play best</dt><dd id="best-score">0</dd></div>
</dl><p id="player-scores" hidden></p><div id="score-comparison-home"><p id="score-comparison"></p></div></div>
<div id="score-help-home"><details class="score-help" id="score-help"><summary>How scoring works</summary>
<p>Earn ${BALL_POINTS} points for each legally sunk object ball, plus ${RUN_BONUS} for each additional ball in the same run. Add ${SEQUENCE_BONUS} more each time the next ball is one number higher or lower (like 3–4–5 or 5–4–3). Combo shots count in pocket order. A miss, foul, or change of turn ends the run. Respotted balls earn no points.</p>
<p><strong>Distance bonus:</strong> After the break, a legal shot that sinks a ball earns ${DISTANCE_STEP_POINTS} extra points per full ${DISTANCE_STEP_CM} cm of starting gap between the cue ball and the first ball it hits, up to ${MAX_DISTANCE_BONUS}. The bonus counts once per shot, even on combos.</p>
<p>Scores update after each shot. In two-player games, the current score is the higher of the two scores. Each game mode and solo challenge saves a separate best score in this browser.</p></details></div>
</div>
<div id="history-home"><div class="pocket-history" id="pocket-history"><div class="pocket-history-header"><h3 id="pocket-title">Balls sunk</h3><p id="streaks" class="streaks" role="status"></p></div>
<p class="pocket-empty" id="pocket-empty">No balls sunk yet.</p><ol class="pocket-runs" id="pocket-list" role="list" aria-labelledby="pocket-title" hidden></ol></div></div></section>
<aside class="console" aria-label="Shot controls"><header><p class="eyebrow">AT THE TABLE</p><h2>Shot controls</h2></header>
<div id="power-home"><div class="control-block power-block" id="power-block"><div class="row"><label for="power">Power</label><output id="power-value" for="power">100%</output></div><input id="power" type="range" min="3" max="100" value="100"><div class="scale-labels"><span>SOFT</span><span>BREAK</span></div></div></div>
<div id="spin-home"><div class="control-block" id="spin-block"><div class="row"><span>Tip position</span><button id="center-tip" class="quiet" type="button">Center</button></div>
<div class="tip-layout"><div class="face" id="face" aria-hidden="true"><i class="face-grid"></i><i class="tip-dot"></i></div><div class="spin-ranges"><label for="side">Side spin</label><input type="range" min="-100" max="100" value="0" id="side"><label for="height">Follow / draw</label><input type="range" min="-100" max="100" value="0" id="height"></div></div></div></div>
<div id="settings-home"><div id="guide-options"><div class="control-block aim-block"><p class="row">Aim guides</p>
<label class="guide-toggle" for="guide"><input type="checkbox" id="guide" checked> Show aim guide</label>
<div class="row"><label for="guide-length">Aim line length</label><output id="guide-length-value" for="guide-length">55 cm</output></div>
<input id="guide-length" type="range" min="10" max="300" step="5" value="55">
<label class="guide-toggle" for="collision-pointer"><input type="checkbox" id="collision-pointer" aria-describedby="collision-help"> Show collision pointer</label>
<p class="guide-help" id="collision-help">Previews the first ball’s direction on a direct hit, including English. Its line fills the aim line length the cue path did not use.</p>
<label class="guide-toggle extended-preview" for="cue-ricochet"><input type="checkbox" id="cue-ricochet" aria-describedby="ricochet-help"> Show cue ball ricochet</label>
<p class="guide-help" id="ricochet-help">A tan ring marks the cue ball at impact. The dotted line shows where it rolls next, if it keeps moving.</p>
<label class="guide-toggle extended-preview" for="all-collisions"><input type="checkbox" id="all-collisions" aria-describedby="all-collisions-help"> Show all-ball collisions</label>
<p class="guide-help" id="all-collisions-help">Purple paths show moving object balls. Rings mark predicted ball-to-ball impacts.</p></div>
<div class="control-block aim-block"><label class="guide-toggle" for="sound-effects"><input type="checkbox" id="sound-effects" checked> Sound effects</label></div></div></div>
</aside></div></div>
${[['settings-panel', 'Settings'], ['history-panel', 'Rack history']].map(([id, title]) => `
<dialog class="compact-panel" id="${id}" closedby="any" aria-labelledby="${id}-title"><header><h2 id="${id}-title">${title}</h2><form method="dialog"><button type="submit" autofocus>Close</button></form></header><div id="${id}-content"></div></dialog>`).join('')}
<dialog id="victory" closedby="any" aria-labelledby="victory-title" aria-describedby="victory-result victory-score">
<div class="victory-emblem" id="victory-emblem" aria-hidden="true">✦</div>
<p class="eyebrow">Rack complete</p><h1 id="victory-title"></h1>
<p id="victory-result" hidden></p><p id="victory-score"></p>
<form class="victory-actions" method="dialog">
<button class="victory-primary" type="submit" value="rerack" autofocus>Re-rack</button>
<button type="submit" value="close">Close</button>
</form>
<div class="victory-recap"><h2 id="recap-title">Balls sunk &amp; points</h2><p id="recap-players" hidden></p>
<p class="pocket-empty" id="recap-empty">No object balls were pocketed.</p><ol class="pocket-runs" id="recap-list" role="list" aria-labelledby="recap-title" hidden></ol></div>
</dialog>
<footer class="site-footer"><button id="rack" class="rack-button" type="button"><span aria-hidden="true">↻</span> New rack</button><details><summary>How to play</summary><div class="help"><p><strong>Aim</strong> by clicking, tapping, or dragging on the table, or use the fine-aim buttons. Your aim stays put when you move to the shot controls. Scroll over the table to zoom. While zoomed in, hold the right mouse button and drag to move around. Select Reset view to return to the whole table. Set Power and choose a tip position for sidespin, follow, or draw. Then take the shot.</p><p><strong>8-ball:</strong> The break leaves groups open. The first group ball pocketed on a legal shot assigns groups. Clear your group before pocketing the 8. The break 8 is respotted. No called pockets.</p><p><strong>9-ball:</strong> Hit the lowest ball first. A legal 9 wins. No push-outs or three-foul loss.</p><p><strong>Solo challenges:</strong> In 8-Ball, clear one group or all 14 balls before sinking the 8, depending on the format. Solo 9-Ball uses the same lowest-ball-first rule as two-player 9-Ball. A foul ends the solo run; a legal miss only ends the streak.</p><p><strong>Match fouls:</strong> Scratches, wrong first contact, and no pocket or rail after contact give the other player ball-in-hand in two-player games. A dry break needs four distinct object balls to reach a rail.</p><p><strong>Free play:</strong> Practice solo without fouls. After a scratch, place the cue ball anywhere legal.</p></div></details></footer>`;
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const input = (id: string) => el<HTMLInputElement>(id);
const button = (id: string) => el<HTMLButtonElement>(id);
const modeButtons = Array.from(app.querySelectorAll<HTMLButtonElement>('[data-mode]'));
const modes: Record<Mode, string> = { eight: '8-Ball', nine: '9-Ball', free: 'Free play' };
const formatSelect = el<HTMLSelectElement>('match-format');
const formats: Record<Mode, MatchFormat> = { free: 'versus', eight: 'versus', nine: 'versus' };
function matchName(game: Match) {
  if (game.format === 'clearance') return '8-Ball Full Clearance';
  if (game.format === 'solo') return game.mode === 'eight' ? '8-Ball Solo Group' : '9-Ball Solo';
  return modes[game.mode];
}
let match = new Match('free', 13), seed = 13;
let aim = { base: 0, steps: 0 }, beforeAim = { ...aim };
let offset = vec(), placement = match.suggest()!, beforeDrag = placement;
const FINE_AIM_DEGREES = .025;
const fineAim = el<HTMLOutputElement>('fine-aim'), fineAimValue = fineAim.querySelector('span')!;
function aimAngle() { return aim.base + aim.steps * FINE_AIM_DEGREES * Math.PI / 180; }
function syncFineAim() {
  const visible = match.phase === 'aim' && !!scene;
  fineAim.hidden = !visible;
  if (!visible) return;
  const degrees = aim.steps * FINE_AIM_DEGREES;
  setText(fineAimValue, `${degrees > 0 ? '+' : ''}${degrees.toFixed(3)}°`);
}
function resetFineAim(base: number) { aim = { base, steps: 0 }; syncFineAim(); }
let scene: TableScene | undefined;
const stage = el('stage'), styleSelect = el<HTMLSelectElement>('table-style'), tableLabel = el('table-label');
const ballSelect = el<HTMLSelectElement>('ball-style'), ballLabel = el('ball-label'), pocketList = el('pocket-list');
function readPreference(key: string) {
  try { return localStorage.getItem(`billiards.${key}`); } catch { return null; }
}
let stylePreference = tableStylePreference(readPreference('tableStyle'));
let ballPreference = ballStylePreference(readPreference('ballStyle'));
styleSelect.value = stylePreference; ballSelect.value = ballPreference;
let activeStyle = stylePreference === 'random' ? randomTableStyle() : stylePreference;
let activeBallStyle = ballPreference === 'random' ? randomBallStyle() : ballPreference;
try { scene = new TableScene(stage, activeStyle, activeBallStyle); } catch (error) {
  console.warn('Unable to initialize table renderer:', error); el('graphics-error').hidden = false;
  styleSelect.disabled = ballSelect.disabled = true;
}
function applyTableStyle() {
  scene?.setStyle(activeStyle);
  const name = tableStyles[activeStyle].name;
  if (tableLabel.textContent !== name) tableLabel.textContent = name;
}
function applyBallStyle() {
  scene?.setBallStyle(activeBallStyle);
  const style: BallStyle = ballStyles[activeBallStyle];
  const css = app.style;
  if (ballLabel.textContent !== style.name) ballLabel.textContent = style.name;
  for (let id = 1; id <= 15; id++) css.setProperty(`--ball-${id}`, ballColor(style, id));
  css.setProperty('--ball-cap', style.cap);
  css.setProperty('--ball-stripe-inset', `${style.stripeInset * 100}%`);
  css.setProperty('--ball-stripe-edge', style.stripeEdge ?? style.cap);
  css.setProperty('--ball-badge', style.badge);
  css.setProperty('--ball-ink', style.ink);
  css.setProperty('--ball-font', style.serif ? 'Georgia, serif' : 'inherit');
}
applyTableStyle(); applyBallStyle();
const power = input('power'), shoot = button('shoot'), side = input('side'), height = input('height');
const victory = el<HTMLDialogElement>('victory');
if (!('closedBy' in HTMLDialogElement.prototype)) {
  app.querySelectorAll<HTMLDialogElement>('dialog[closedby="any"]').forEach(dialog => {
    const onBackdrop = (event: MouseEvent) => {
      if (event.target !== dialog) return false;
      const { top, right, bottom, left } = dialog.getBoundingClientRect();
      return event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom;
    };
    let startedOnBackdrop = false;
    dialog.addEventListener('pointerdown', event => { startedOnBackdrop = onBackdrop(event); });
    dialog.addEventListener('click', event => {
      if (startedOnBackdrop && onBackdrop(event)) dialog.close();
      startedOnBackdrop = false;
    });
  });
}
const spin = spinControl(el('face'), side, height, button('center-tip'), p => { offset = p; });
const clock = new FixedClock();
let previous = new Map(match.sim.balls.map(b => [b.id, b.p]));
let pending: Shot | undefined, strokeTime = 0;
const status = el('status'), statusText = el('status-text'), stopSpin = button('stop-spin');
function syncShotStatus(spinning?: 'cue' | 'object') {
  const message = spinning === 'cue' ? 'Cue ball still spinning…' : spinning === 'object' ? 'Waiting for spin to stop…'
    : match.phase === 'stroke' || match.phase === 'moving' ? 'Shot in progress…' : match.message;
  if (statusText.textContent !== message) statusText.textContent = message;
  const waiting = spinning !== undefined;
  status.toggleAttribute('data-spin-wait', waiting);
  stopSpin.toggleAttribute('hidden', !waiting);
}
function sync() {
  const place = match.phase === 'place', aim = match.phase === 'aim', moving = match.phase === 'stroke' || match.phase === 'moving';
  stage.dataset.phase = match.phase;
  modeButtons.forEach(b => { b.setAttribute('aria-pressed', String(b.dataset.mode === match.mode)); b.disabled = moving; });
  const name = matchName(match);
  el('match-title').textContent = match.solo ? name : `${name} · Player ${(match.winner ?? match.player) + 1}`;
  el('format-field').hidden = match.mode === 'free';
  if (match.mode !== 'free') {
    if (formatSelect.dataset.optionsFor !== match.mode) {
      formatSelect.replaceChildren(new Option('Two players', 'versus'), new Option(match.mode === 'eight' ? 'Solo — one group' : 'Solo challenge', 'solo'));
      if (match.mode === 'eight') formatSelect.add(new Option('Solo — full clearance', 'clearance'));
      formatSelect.dataset.optionsFor = match.mode;
    }
    formatSelect.value = match.format;
    formatSelect.disabled = moving;
  }
  const legal = targets(match.situation);
  const onEight = legal.length === 1 && legal[0] === 8;
  const target = match.phase === 'over' ? 'RACK COMPLETE' : match.mode === 'free' ? 'SOLO PRACTICE' : match.opening ? 'BREAK SHOT' : match.mode === 'nine' ? `FIRST HIT · ${legal[0] ?? '—'}` : onEight ? 'ON THE 8-BALL' : match.format === 'clearance' ? `CLEAR ${legal.length} BEFORE THE 8` : match.groups[match.player]?.toUpperCase() ?? 'OPEN TABLE';
  el('target').textContent = target;
  syncShotStatus();
  el('hint').textContent = place ? 'Click or tap the table to position the cue ball.' : aim ? 'Click, tap, or drag on the table to aim.' : match.phase === 'over' ? 'Start a new rack to play again.' : 'Wait for the balls to settle.';
  shoot.firstElementChild!.textContent = place ? 'Place cue ball' : 'Take shot';
  shoot.disabled = !scene || (!aim && !place) || (place && !match.valid(placement));
  power.disabled = side.disabled = height.disabled = button('center-tip').disabled = !scene || !aim;
  button('rack').disabled = !scene || moving;
  for (const id of ['left','right','up','down']) button(id).disabled = !scene || !(aim || place);
  button('left').ariaLabel = place ? 'Move cue ball left' : 'Aim left'; button('right').ariaLabel = place ? 'Move cue ball right' : 'Aim right';
  el('place-arrows').hidden = !place;
  syncFineAim();
}
const bestScoreKey = (game: Match) => `bestScore.${game.mode}${game.format === 'versus' ? '' : `.${game.format}`}`;
const bestScores = new Map<string, number>();
const pointsFormat = new Intl.NumberFormat('en');
const formatPoints = (value: number) => pointsFormat.format(value);
function readBestScore(key: string) {
  const value = Number(readPreference(key));
  return Number.isSafeInteger(value) && value > 0 ? value : 0;
}
let newBestThisRack = false;
function setText(node: HTMLElement, text: string) {
  if (node.textContent !== text) node.textContent = text;
}
function syncScoreboard() {
  const { players, rack } = rackScores(match.pocketRuns);
  const key = bestScoreKey(match);
  let bestScore = Math.max(bestScores.get(key) ?? 0, readBestScore(key));
  if (rack > bestScore) {
    bestScore = rack;
    newBestThisRack = true;
    savePreference(key, String(bestScore));
  }
  bestScores.set(key, bestScore);
  setText(el('rack-score'), formatPoints(rack));
  setText(el('best-score-label'), `${matchName(match)} best`);
  setText(el('best-score'), formatPoints(bestScore));
  const scores = el('player-scores'), solo = match.solo;
  scores.hidden = solo;
  if (!solo) setText(scores, `Player 1: ${formatPoints(players[0])} · Player 2: ${formatPoints(players[1])}`);
  const comparison = bestScore === 0 ? 'Set your first personal best.'
    : rack < bestScore ? `${formatPoints(bestScore - rack)} points behind your best.`
    : newBestThisRack ? 'New personal best!' : 'Personal best matched.';
  setText(el('score-comparison'), comparison);
  return { players, rack, bestScore, comparison };
}
function renderPocketRuns(list: HTMLElement, empty: HTMLElement, itemized = false) {
  const solo = match.solo;
  list.hidden = match.pocketRuns.length === 0;
  empty.hidden = !list.hidden;
  list.replaceChildren(...match.pocketRuns.map((run, index) => {
    const { player, scoring } = run;
    const { balls, distance, total } = scoreRunBreakdown(run);
    const group = document.createElement('li'), label = document.createElement('p'), order = document.createElement('ol');
    const streak = scoring && balls.length > 1;
    group.className = streak ? 'pocket-run is-streak' : 'pocket-run';
    label.id = `${list.id}-run-${index}`;
    label.textContent = `${solo ? '' : `Player ${player + 1} · `}${streak ? `${balls.length} in a row` : scoring ? '1 ball' : 'No streak credit'}`;
    order.className = 'pocket-run-balls';
    order.setAttribute('role', 'list');
    order.setAttribute('aria-labelledby', label.id);
    for (const { ball, respotted, points } of balls) {
      const entry = document.createElement('li'), chip = document.createElement('span'), number = document.createElement('b');
      chip.className = ball > 8 ? 'pocket-ball stripe' : 'pocket-ball';
      chip.style.setProperty('--ball-color', `var(--ball-${ball})`);
      number.textContent = String(ball);
      chip.append(number); entry.append(chip);
      if (respotted || itemized) {
        const note = document.createElement('small');
        note.textContent = respotted ? 'Respotted' : `${points ? '+' : ''}${formatPoints(points)} pts`;
        entry.append(note);
      }
      order.append(entry);
    }
    const points = document.createElement('span');
    points.className = 'run-points';
    points.textContent = `${formatPoints(total)} pts${distance ? ` · +${formatPoints(distance)} for distance` : ''}`;
    group.append(label, order, points);
    return group;
  }));
}
function syncPocketHistory() {
  renderPocketRuns(pocketList, el('pocket-empty'));
  const badge = el('streaks'), active = match.activePocketRun;
  const text = active && active.balls.length > 1 ? `${match.solo ? '' : `Player ${active.player + 1}: `}${active.balls.length}-ball streak` : '';
  if (badge.textContent !== text) badge.textContent = text;
}
function restart(mode: Mode) {
  if (stylePreference === 'random') {
    activeStyle = randomTableStyle(activeStyle);
    applyTableStyle();
  }
  if (ballPreference === 'random') {
    activeBallStyle = randomBallStyle(activeBallStyle);
    applyBallStyle();
  }
  match = new Match(mode, ++seed, formats[mode]); previous = new Map(match.sim.balls.map(b => [b.id, b.p]));
  newBestThisRack = false;
  clock.reset(); pending = undefined; resetFineAim(0); placement = match.suggest()!; spin.reset(); sync(); syncPocketHistory(); syncScoreboard();
}
for (const b of modeButtons) b.onclick = () => { if (b.dataset.mode !== match.mode) restart(b.dataset.mode as Mode); };
formatSelect.onchange = () => {
  const value = formatSelect.value, mode = match.mode;
  if (mode === 'free' || value === match.format || formatSelect.disabled) return;
  if (value === 'versus' || value === 'solo' || (value === 'clearance' && mode === 'eight')) {
    formats[mode] = value;
    restart(mode);
  }
};
button('rack').onclick = () => {
  restart(match.mode);
  (shoot.disabled ? el('match-title') : shoot).focus();
};
victory.addEventListener('close', () => {
  const rerack = victory.returnValue === 'rerack';
  victory.returnValue = '';
  if (rerack) restart(match.mode);
  // A completed shot may have disabled the previously focused control.
  if (document.activeElement === document.body) (rerack ? shoot : el('match-title')).focus({ preventScroll: true });
});
power.oninput = () => { el('power-value').textContent = `${power.value}%`; power.setAttribute('aria-valuetext', `${power.value}% power`); }; power.dispatchEvent(new Event('input'));
const guide = input('guide'), guideLength = input('guide-length'), collisionPointer = input('collision-pointer');
const guideLengthValue = el('guide-length-value'), soundToggle = input('sound-effects'), widthToggle = input('full-width');
const sounds = new ShotSounds();
const cueRicochet = input('cue-ricochet'), allCollisions = input('all-collisions');
const previewToggles = { collisionPointer, cueRicochet, allCollisions };
try {
  widthToggle.checked = localStorage.getItem('billiards.fullWidth') === 'true';
  sounds.enabled = soundToggle.checked = localStorage.getItem('billiards.soundEffects') !== 'false';
  const savedLength = localStorage.getItem('billiards.guideLength');
  if (savedLength && Number.isFinite(Number(savedLength))) guideLength.value = savedLength;
  for (const [key, toggle] of Object.entries(previewToggles)) toggle.checked = localStorage.getItem(`billiards.${key}`) === 'true';
} catch { /* Preferences are optional when storage is unavailable. */ }
function savePreference(key: string, value: string) {
  try { localStorage.setItem(`billiards.${key}`, value); } catch { /* Keep the in-page value. */ }
}
styleSelect.addEventListener('change', () => {
  stylePreference = tableStylePreference(styleSelect.value);
  activeStyle = stylePreference === 'random' ? randomTableStyle(activeStyle) : stylePreference;
  applyTableStyle();
  savePreference('tableStyle', stylePreference);
});
ballSelect.addEventListener('change', () => {
  ballPreference = ballStylePreference(ballSelect.value);
  activeBallStyle = ballPreference === 'random' ? randomBallStyle(activeBallStyle) : ballPreference;
  applyBallStyle();
  savePreference('ballStyle', ballPreference);
});
const compactControls = [
  ['power-block', 'power-home', 'compact-power'], ['spin-block', 'spin-home', 'spin-dock'],
  ['appearance-options', 'appearance-home', 'settings-panel-content'], ['guide-options', 'settings-home', 'settings-panel-content'],
  ['pocket-history', 'history-home', 'history-panel-content'], ['score-comparison', 'score-comparison-home', 'history-panel-content'],
  ['score-help', 'score-help-home', 'history-panel-content'],
];
const spinDock = el('spin-dock'), spinToggle = button('spin-toggle'), resetView = button('reset-view');
function setSpinDock(open: boolean) {
  spinDock.hidden = !open;
  spinToggle.setAttribute('aria-expanded', String(open));
}
spinToggle.onclick = () => setSpinDock(spinDock.hidden);
resetView.disabled = !scene;
resetView.onclick = () => scene?.resetZoom();
function syncWidth() {
  const compact = widthToggle.checked;
  if (!compact) setSpinDock(false);
  app.toggleAttribute('data-full-width', compact);
  for (const [id, home, destination] of compactControls) {
    const container = el(compact ? destination : home);
    if (id === 'power-block') container.prepend(el(id));
    else container.append(el(id));
  }
}
app.querySelectorAll<HTMLButtonElement>('[data-panel]').forEach(trigger => {
  const panel = el<HTMLDialogElement>(trigger.dataset.panel!);
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.onclick = () => {
    // Safari doesn't focus buttons on pointer activation; set the return target explicitly.
    trigger.focus({ preventScroll: true });
    panel.showModal();
  };
});
syncWidth();
widthToggle.addEventListener('change', () => {
  syncWidth();
  savePreference('fullWidth', String(widthToggle.checked));
});
function syncGuideLength() {
  guideLengthValue.textContent = `${guideLength.value} cm`;
  guideLength.setAttribute('aria-valuetext', `${guideLength.value} centimeters`);
  guideLength.disabled = !guide.checked;
}
guide.onchange = syncGuideLength;
guideLength.oninput = syncGuideLength;
guideLength.onchange = () => savePreference('guideLength', guideLength.value);
for (const [key, toggle] of Object.entries(previewToggles)) toggle.onchange = () => savePreference(key, String(toggle.checked));
syncGuideLength();
soundToggle.addEventListener('change', () => {
  sounds.enabled = soundToggle.checked;
  if (sounds.enabled) sounds.unlock();
  else sounds.updateSpin(0);
  savePreference('soundEffects', String(sounds.enabled));
});
const currentShot = (): Shot => ({ angle: aimAngle(), offset, power: power.valueAsNumber / 100 });
shoot.onclick = () => {
  if (!scene) return;
  if (match.phase === 'place') {
    if (match.place(placement)) {
      previous.set(0, match.cue.p);
      resetFineAim(autoAim(match, aimAngle()));
      sync();
    }
  } else if (match.prepare()) { sounds.unlock(); pending = currentShot(); strokeTime = 0; sync(); }
};
function nudge(dx: number, dy = 0) {
  if (match.phase === 'place') { placement = boundPlacement(add(placement, vec(dx * .012, dy * .012))); sync(); }
  else if (match.phase === 'aim') { aim.steps += dx; syncFineAim(); }
}
button('left').onclick = () => nudge(-1); button('right').onclick = () => nudge(1);
button('up').onclick = () => nudge(0, -1); button('down').onclick = () => nudge(0, 1);
let crosshair: { x: number; y: number } | undefined;
if (scene) {
  const table = scene, { canvas } = table;
  canvas.addEventListener('wheel', e => {
    if (match.phase === 'moving' || e.ctrlKey || e.metaKey || !e.cancelable) return;
    const units = e.deltaMode, { deltaX, deltaY } = e;
    if (Math.abs(deltaY) <= Math.abs(deltaX)) return;
    const pixels = deltaY * (units === WheelEvent.DOM_DELTA_LINE ? 16 : units === WheelEvent.DOM_DELTA_PAGE ? canvas.clientHeight : 1);
    if (table.wheelZoom(e.clientX, e.clientY, pixels)) e.preventDefault();
  }, { passive: false });
  let pan: { id: number; x: number; y: number } | undefined;
  const endPan = () => {
    if (!pan) return;
    const { id } = pan;
    pan = undefined;
    canvas.removeAttribute('data-panning');
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  };
  canvas.addEventListener('contextmenu', e => { if (e.button === 2) e.preventDefault(); });
  canvas.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse' || e.button !== 2 || e.buttons !== 2 || !table.isZoomed) return;
    pan = { id: e.pointerId, x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
    canvas.setAttribute('data-panning', '');
  });
  canvas.addEventListener('pointermove', e => {
    if (pan?.id !== e.pointerId) return;
    // Releasing the right button while another button is held may not fire pointerup.
    if (!(e.buttons & 2)) { endPan(); return; }
    table.panBy(e.clientX - pan.x, e.clientY - pan.y);
    pan.x = e.clientX; pan.y = e.clientY;
  });
  const stopPan = (e: PointerEvent) => { if (pan?.id === e.pointerId) endPan(); };
  canvas.addEventListener('pointerup', stopPan);
  canvas.addEventListener('pointercancel', stopPan);
  canvas.addEventListener('lostpointercapture', stopPan);
  const trackCrosshair = (e: PointerEvent) => {
    if (e.isPrimary) crosshair = { x: e.clientX, y: e.clientY };
  };
  const clearCrosshair = (e: PointerEvent) => { if (e.isPrimary) crosshair = undefined; };
  canvas.addEventListener('pointerenter', trackCrosshair);
  canvas.addEventListener('pointermove', trackCrosshair);
  canvas.addEventListener('pointerdown', trackCrosshair);
  canvas.addEventListener('pointerleave', clearCrosshair);
  canvas.addEventListener('pointercancel', clearCrosshair);
  canvas.addEventListener('pointerup', e => { if (e.pointerType === 'touch') clearCrosshair(e); });
  window.addEventListener('blur', () => { endPan(); crosshair = undefined; });
  dragSurface(canvas, (x,y) => {
    const point = scene!.world(x,y);
    if (match.phase === 'aim') {
      const base = aimAt(match.cue.p, point);
      if (base !== undefined) resetFineAim(base);
    }
    if (match.phase === 'place') { placement = boundPlacement(point); sync(); }
  }, { enabled: () => match.phase === 'place' || match.phase === 'aim', start: () => { beforeDrag = placement; beforeAim = { ...aim }; }, cancel: () => { placement = beforeDrag; aim = beforeAim; sync(); } });
}
stopSpin.addEventListener('click', () => { if (match.skipSpin()) shotEnded(); });
function shotEnded() {
  const moveFocus = document.activeElement === stopSpin;
  sounds.updateSpin(0);
  if (match.phase === 'place') placement = match.suggest() ?? vec();
  else if (match.phase === 'aim') resetFineAim(autoAim(match, aimAngle()));
  sync(); syncPocketHistory();
  const { players, rack, bestScore, comparison } = syncScoreboard();
  if (match.phase === 'over') {
    el('victory-title').textContent = match.failed ? 'Solo Run Over' : match.solo || match.winner === undefined ? 'You Win!' : `Player ${match.winner + 1} Wins!`;
    el('victory-emblem').hidden = match.failed;
    const result = el('victory-result');
    result.textContent = match.failed ? match.message : '';
    result.hidden = !match.failed;
    el('victory-score').textContent = `Rack score: ${formatPoints(rack)} · ${matchName(match)} best: ${formatPoints(bestScore)}. ${comparison}`;
    const recapPlayers = el('recap-players');
    recapPlayers.hidden = match.solo;
    if (!match.solo) recapPlayers.textContent = `Player 1: ${formatPoints(players[0])} pts · Player 2: ${formatPoints(players[1])} pts`;
    renderPocketRuns(el('recap-list'), el('recap-empty'), true);
    victory.showModal();
    if (!match.failed) sounds.celebrate();
  } else if (moveFocus) {
    (shoot.disabled ? button('rack') : shoot).focus({ preventScroll: true });
  }
}
let last: number | undefined, alpha = 1;
document.addEventListener('visibilitychange', () => {
  last = undefined;
  if (document.hidden) sounds.updateSpin(0);
});
function frame(now: number) {
  requestAnimationFrame(frame);
  if (document.hidden || !scene) return;
  const dt = Math.min(.10, last === undefined ? 0 : (now - last) / 1000); last = now;
  if (pending) {
    strokeTime += dt;
    if (strokeTime >= .29) {
      match.release(pending);
      sounds.cue(pending.power);
      pending = undefined; clock.reset(); sync();
    }
  }
  if (match.phase === 'moving') {
    const firstEvent = match.sim.events.length;
    alpha = clock.advance(dt, () => {
      if (match.phase !== 'moving') return;
      previous = new Map(match.sim.balls.map(b => [b.id, b.p]));
      if (match.tick()) shotEnded();
    });
    for (let i = firstEvent; i < match.sim.events.length; i++) sounds.contact(match.sim.events[i]);
  }
  if (match.phase !== 'moving') alpha = 1;
  const spinWait = match.phase === 'moving' ? match.sim.spinWait : undefined;
  if (match.phase === 'moving') syncShotStatus(spinWait && (spinWait.cue ? 'cue' : 'object'));
  const cueBall = match.cue;
  const rubSpeed = match.phase === 'moving' && cueBall.pocket === undefined ? spinContactSpeed(cueBall) : 0;
  sounds.updateSpin(rubSpeed, length(cueBall.v));
  const cue = pending ?? (match.phase === 'aim' ? currentShot() : undefined);
  const pull = pending ? (.022 + .20 * pending.power) * (strokeTime < .19 ? .20 + .80 * strokeTime / .19 : Math.max(0, (.29 - strokeTime) / .10)) : .025 + power.valueAsNumber * .00075;
  // Preview spin live in the dock without changing the saved guide settings.
  const spinPreview = !spinDock.hidden;
  const guides = match.phase === 'aim' ? {
    length: guide.checked ? guideLength.valueAsNumber / 100 : 0,
    collision: spinPreview || collisionPointer.checked, ricochet: spinPreview || cueRicochet.checked, allCollisions: allCollisions.checked,
    minCollisionReach: spinPreview ? .2 : 0,
  } : undefined;
  const aimPoint = match.phase === 'aim' && crosshair ? scene.world(crosshair.x, crosshair.y) : undefined;
  // Clear the finished table visually without altering the pocket history or result.
  const visibleBalls = match.phase === 'over' ? [match.cue] : match.sim.balls;
  scene.render(visibleBalls, previous, alpha, dt, cue, pull, guides, match.phase === 'place' ? { p: placement, valid: match.valid(placement) } : undefined, match.phase === 'moving' || !!pending, aimPoint);
}
window.addEventListener('storage', event => {
  if (event.key === `billiards.${bestScoreKey(match)}`) syncScoreboard();
});
sync(); syncScoreboard(); requestAnimationFrame(frame);
