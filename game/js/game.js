// FOGCHART game logic: step-by-step fog exploration, ink wardens,
// lantern oil, hearts, par scoring, win/lose endings, staged screenshots.
import { LEVELS, buildLevel, bfsDistances, pathFromPrev, keyOf, edgeKey } from './maze.js';
import { drawBoard, drawChart, boardGeometry } from './render.js';
import { sfx, setMuted, isMuted } from './audio.js';

const $ = (id) => document.getElementById(id);
const board = $('board');
const chart = $('chart');
const bctx = board.getContext('2d');
const cctx = chart.getContext('2d');

const SCORE = { key: 150, gate: 200, relic: 100, flask: 40, checkpoint: 50, clear: 500 };
const VISION_RADIUS = 4.3; // in cells; denser grid, same lantern pool
const OIL_PER_STEP = 0.20;

let levelIndex = 0;
let state = null;
let timer = null;
let wardenTimer = null;

function fmtTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function newState(index) {
  const level = buildLevel(LEVELS[index]);
  return {
    level,
    player: { ...level.start },
    respawn: { ...level.start },
    explored: new Set(),
    visible: new Set(),
    heldKeys: new Set(),
    collectedKeys: new Set(),
    openGates: new Set(),
    artifactsTaken: new Set(),
    flasksTaken: new Set(),
    checkpointsLit: new Set(),
    wardens: level.wardenStarts.map((w) => ({ ...w, alert: false })),
    hearts: 3,
    oil: 100,
    moves: 0,
    seconds: 0,
    parts: { keys: 0, gates: 0, relics: 0, flasks: 0, checkpoints: 0, clear: 0 },
    hintPath: null,
    hintUntil: 0,
    danger: false,
    status: 'playing', // playing | cleared | over | paused
    message: 'Step into the fog. The chart remembers.',
    invulnerableUntil: 0,
  };
}

function scoreOf(s) {
  return Object.values(s.parts).reduce((a, b) => a + b, 0);
}

// Line of sight: sample along the segment, blocked by any wall crossed.
function hasLineOfSight(level, x1, y1, x2, y2) {
  const steps = 24;
  let prevX = x1, prevY = y1;
  for (let i = 1; i <= steps; i++) {
    const fx = x1 + ((x2 - x1) * i) / steps;
    const fy = y1 + ((y2 - y1) * i) / steps;
    const cx = Math.round(fx), cy = Math.round(fy);
    if (cx !== prevX || cy !== prevY) {
      if (Math.abs(cx - prevX) + Math.abs(cy - prevY) > 1) return false;
      const cell = level.cells[prevY * level.w + prevX];
      const dir = cx > prevX ? 'e' : cx < prevX ? 'w' : cy > prevY ? 's' : 'n';
      if (cell.walls[dir]) return false;
      prevX = cx; prevY = cy;
    }
  }
  return true;
}

function updateVision(s) {
  s.visible = new Set();
  const { level, player } = s;
  const r = Math.ceil(VISION_RADIUS);
  for (let y = Math.max(0, player.y - r); y <= Math.min(level.h - 1, player.y + r); y++) {
    for (let x = Math.max(0, player.x - r); x <= Math.min(level.w - 1, player.x + r); x++) {
      const d = Math.hypot(x - player.x, y - player.y);
      if (d > VISION_RADIUS) continue;
      if (d > 1.01 && !hasLineOfSight(level, player.x, player.y, x, y)) continue;
      s.visible.add(keyOf(x, y));
      s.explored.add(keyOf(x, y));
    }
  }
}

function sealedGateEdges(s) {
  return new Set(s.level.gates.filter((g) => !s.openGates.has(g.id)).map((g) => g.edge));
}

function setMessage(s, text) { s.message = text; }

function collectAt(s) {
  const { level, player } = s;
  for (const key of level.keys) {
    if (key.x === player.x && key.y === player.y && !s.collectedKeys.has(key.id)) {
      s.collectedKeys.add(key.id);
      s.heldKeys.add(key.id);
      s.parts.keys += SCORE.key;
      setMessage(s, 'Ink key in hand — it unseals the next gate. The Dawn Gate stays shut without it.');
      sfx.key();
    }
  }
  level.artifacts.forEach((a, i) => {
    if (a.x === player.x && a.y === player.y && !s.artifactsTaken.has(i)) {
      s.artifactsTaken.add(i);
      s.parts.relics += SCORE.relic;
      setMessage(s, 'A relic of the old atlas. +100.');
      sfx.relic();
    }
  });
  level.flasks.forEach((f, i) => {
    if (f.x === player.x && f.y === player.y && !s.flasksTaken.has(i)) {
      s.flasksTaken.add(i);
      s.oil = Math.min(100, s.oil + 30);
      s.parts.flasks += SCORE.flask;
      setMessage(s, 'Lantern oil refilled. The fog pulls back.');
      sfx.flask();
    }
  });
  level.checkpoints.forEach((cp, i) => {
    if (cp.x === player.x && cp.y === player.y && !s.checkpointsLit.has(i)) {
      s.checkpointsLit.add(i);
      s.respawn = { x: cp.x, y: cp.y };
      s.parts.checkpoints += SCORE.checkpoint;
      setMessage(s, 'Checkpoint charted. If a warden takes you, you wake here.');
      sfx.flask();
    }
  });
}

function checkEnd(s) {
  const { level, player } = s;
  if (player.x === level.exit.x && player.y === level.exit.y) {
    if (s.openGates.size < level.gates.length) {
      // Unreachable by construction (gates seal the unique route), kept as
      // a guard so the Dawn Gate can never be entered unsealed.
      setMessage(s, 'The Dawn Gate is sealed. Every gate must open first.');
      return;
    }
    s.status = 'cleared';
    s.parts.clear = SCORE.clear + Math.round(s.oil) * 2;
    setMessage(s, 'The Dawn Gate opens. The chart is yours, cartographer.');
    sfx.clear();
    stopTimers();
    return;
  }
  if (s.oil <= 0) {
    s.oil = 0;
    s.status = 'over';
    s.overReason = 'Your lantern guttered out in the ink fog.';
    setMessage(s, s.overReason);
    sfx.over();
    stopTimers();
  } else if (s.hearts <= 0) {
    s.status = 'over';
    s.overReason = 'The ink wardens took your last heart.';
    setMessage(s, s.overReason);
    sfx.over();
    stopTimers();
  }
}

function tryStep(s, dx, dy) {
  if (s.status !== 'playing') return false;
  const { level, player } = s;
  const cell = level.cells[player.y * level.w + player.x];
  const dir = dx === 1 ? 'e' : dx === -1 ? 'w' : dy === 1 ? 's' : 'n';
  if (cell.walls[dir]) {
    setMessage(s, 'Ink wall. The fog hides another way.');
    sfx.bump();
    return false;
  }
  const nx = player.x + dx, ny = player.y + dy;
  const gate = level.gates.find((g) => g.edge === edgeKey(player.x, player.y, nx, ny));
  if (gate && !s.openGates.has(gate.id)) {
    if (!s.heldKeys.has(gate.id)) {
      setMessage(s, 'Sealed gate. It needs its ink key — there is no way around.');
      sfx.bump();
      return false;
    }
    s.heldKeys.delete(gate.id);
    s.openGates.add(gate.id);
    s.parts.gates += SCORE.gate;
    setMessage(s, 'The seal breaks. Ink runs like water — the way is open.');
    sfx.gate();
  }
  s.player = { x: nx, y: ny };
  s.moves++;
  s.oil -= OIL_PER_STEP;
  s.hintPath = null;
  collectAt(s);
  updateVision(s);
  if (s.status === 'playing') sfx.step();
  checkWardenCatch(s);
  checkEnd(s);
  return true;
}

function wardenSeesPlayer(s, warden) {
  const d = Math.hypot(warden.x - s.player.x, warden.y - s.player.y);
  return d <= 4.0 && hasLineOfSight(s.level, warden.x, warden.y, s.player.x, s.player.y);
}

function checkWardenCatch(s) {
  if (s.status !== 'playing' || performance.now() < s.invulnerableUntil) return;
  const caught = s.wardens.some((w) => w.x === s.player.x && w.y === s.player.y);
  if (!caught) return;
  s.hearts--;
  sfx.hurt();
  if (s.hearts <= 0) { checkEnd(s); return; }
  s.player = { ...s.respawn };
  s.invulnerableUntil = performance.now() + 2500;
  for (const w of s.wardens) w.alert = false;
  s.danger = false;
  setMessage(s, `An ink warden took a heart. You wake at your checkpoint — ${s.hearts} ${s.hearts === 1 ? 'heart' : 'hearts'} left.`);
  updateVision(s);
}

function moveWardens(s) {
  if (s.status !== 'playing') return;
  const { level } = s;
  let anyAlert = false;
  for (const warden of s.wardens) {
    const sees = wardenSeesPlayer(s, warden);
    warden.alert = sees;
    if (sees) {
      anyAlert = true;
      const { dist } = bfsDistances(level, s.player.x, s.player.y, sealedGateEdges(s));
      const cell = level.cells[warden.y * level.w + warden.x];
      let best = null, bestDist = Infinity;
      for (const [dx, dy, wall] of [[0, -1, 'n'], [1, 0, 'e'], [0, 1, 's'], [-1, 0, 'w']]) {
        if (cell.walls[wall]) continue;
        const nx = warden.x + dx, ny = warden.y + dy;
        if (sealedGateEdges(s).has(edgeKey(warden.x, warden.y, nx, ny))) continue;
        const d = dist.get(keyOf(nx, ny));
        if (d !== undefined && d < bestDist) { bestDist = d; best = { x: nx, y: ny }; }
      }
      if (best) { warden.x = best.x; warden.y = best.y; }
    } else if (Math.random() < 0.75) {
      const cell = level.cells[warden.y * level.w + warden.x];
      const options = [[0, -1, 'n'], [1, 0, 'e'], [0, 1, 's'], [-1, 0, 'w']]
        .filter(([, , wall]) => !cell.walls[wall])
        .map(([dx, dy]) => ({ x: warden.x + dx, y: warden.y + dy }))
        .filter((p) => !sealedGateEdges(s).has(edgeKey(warden.x, warden.y, p.x, p.y)));
      if (options.length) {
        const pick = options[Math.floor(Math.random() * options.length)];
        warden.x = pick.x; warden.y = pick.y;
      }
    }
  }
  if (anyAlert && !s.danger) sfx.danger();
  s.danger = anyAlert;
  checkWardenCatch(s);
  render();
}

function objectiveTarget(s) {
  const { level } = s;
  for (const gate of level.gates) {
    if (s.openGates.has(gate.id)) continue;
    if (!s.heldKeys.has(gate.id)) {
      const key = level.keys[gate.id];
      return { x: key.x, y: key.y, label: 'the ink key' };
    }
    return { x: gate.bx, y: gate.by, label: 'the sealed gate' };
  }
  return { ...level.exit, label: 'the Dawn Gate' };
}

function showHint(s) {
  if (s.status !== 'playing') return;
  if (s.oil <= 9) { setMessage(s, 'Too little oil for a hint. Find a flask.'); render(); return; }
  const target = objectiveTarget(s);
  const blocked = new Set(
    s.level.gates
      .filter((g) => !s.openGates.has(g.id) && !s.heldKeys.has(g.id))
      .map((g) => g.edge),
  );
  const { prev } = bfsDistances(s.level, s.player.x, s.player.y, blocked);
  s.hintPath = pathFromPrev(prev, s.player.x, s.player.y, target.x, target.y);
  s.oil -= 8;
  setMessage(s, `A thread of red ink runs toward ${target.label}. (−8 oil)`);
  render();
}

function starsFor(s) {
  const { level } = s;
  let stars = 1;
  if (s.moves <= level.parMoves) stars++;
  if (s.moves <= level.parMoves && s.seconds <= level.parSeconds) stars++;
  return stars;
}

function breakdownText(s) {
  const parts = [];
  if (s.parts.keys) parts.push(`Keys +${s.parts.keys}`);
  if (s.parts.gates) parts.push(`Gates +${s.parts.gates}`);
  if (s.parts.relics) parts.push(`Relics +${s.parts.relics}`);
  if (s.parts.flasks) parts.push(`Oil +${s.parts.flasks}`);
  if (s.parts.checkpoints) parts.push(`Checkpoints +${s.parts.checkpoints}`);
  if (s.parts.clear) parts.push(`Clear bonus +${s.parts.clear}`);
  return parts.length ? `Score <b>${scoreOf(s)}</b> = ${parts.join(' · ')}` : 'Score <b>0</b>';
}

function render() {
  const s = state;
  const { level } = s;
  drawBoard(bctx, s);
  drawChart(cctx, s);
  $('level-name').textContent = `Atlas ${['I', 'II', 'III', 'IV', 'V'][levelIndex]} · ${level.spec.name}`;
  const gatesLeft = level.gates.length - s.openGates.size;
  const gateProgress = level.gates.length > 1
    ? `gate ${s.openGates.size}/${level.gates.length} open · `
    : s.openGates.size ? 'the gate is open · ' : '';
  $('objective-text').textContent = s.status === 'cleared'
    ? 'The Dawn Gate is open · this atlas is charted'
    : s.status === 'over'
      ? 'Lost in the fog · press R to chart it again'
      : gatesLeft > 0
    ? `Chart the fog · ${gateProgress}${s.heldKeys.size ? 'unseal the next gate with your ink key' : 'find the next ink key'} · ${gatesLeft} sealed ${gatesLeft === 1 ? 'gate' : 'gates'} to the Dawn Gate`
    : 'Every gate is open · reach the Dawn Gate';
  $('hud-time').textContent = fmtTime(s.seconds);
  $('hud-moves').textContent = s.moves;
  $('hud-score').textContent = scoreOf(s);
  const pct = Math.round((s.explored.size / (level.w * level.h)) * 100);
  $('chart-pct').textContent = `${pct}% charted`;
  $('par-text').textContent = `par ${level.parMoves} moves · ${fmtTime(level.parSeconds)}`;
  $('oil-fill').style.width = `${Math.max(0, Math.min(100, s.oil))}%`;
  const hiddenKeys = level.keys.filter((k) => !s.collectedKeys.has(k.id)).length;
  $('stat-keys').textContent =
    `Keys ${s.heldKeys.size} held · ${hiddenKeys} hidden · Gates ${s.openGates.size}/${level.gates.length} open`;
  $('stat-artifacts').textContent = `Relics ${s.artifactsTaken.size} / ${level.artifacts.length} (+100 each)`;
  $('stat-hearts').textContent = `Hearts ${s.hearts} / 3`;
  $('score-breakdown').innerHTML = breakdownText(s);
  $('message').textContent = s.message;
  $('danger-banner').classList.toggle('hidden', !(s.danger && s.status === 'playing'));
  const overlay = $('overlay');
  if (s.status === 'cleared') {
    const stars = starsFor(s);
    overlay.innerHTML = `<div class="overlay-card">
      <h2>THE DAWN GATE OPENS</h2>
      <p>Atlas ${['I', 'II', 'III', 'IV', 'V'][levelIndex]} · ${level.spec.name} — charted</p>
      <p>Time ${fmtTime(s.seconds)} · Moves ${s.moves} · Relics ${s.artifactsTaken.size}/${level.artifacts.length}</p>
      <p><strong>Score ${scoreOf(s)}</strong> · par ${level.parMoves} moves · ${fmtTime(level.parSeconds)}</p>
      <div class="stars">${'★'.repeat(stars)}<span class="dim">${'★'.repeat(3 - stars)}</span></div>
      <p>Press N or click Next atlas for deeper fog.</p></div>`;
    overlay.classList.remove('hidden');
  } else if (s.status === 'over') {
    overlay.innerHTML = `<div class="overlay-card">
      <h2>LOST IN THE FOG</h2>
      <p>${s.overReason}</p>
      <p>Time ${fmtTime(s.seconds)} · Moves ${s.moves} · Charted ${pct}%</p>
      <p><strong>Score ${scoreOf(s)}</strong></p>
      <p>Press R to chart this atlas again.</p></div>`;
    overlay.classList.remove('hidden');
  } else if (s.status === 'paused') {
    overlay.innerHTML = `<div class="overlay-card"><h2>PAUSED</h2><p>The fog waits. Press Space to walk on.</p></div>`;
    overlay.classList.remove('hidden');
  } else {
    overlay.classList.add('hidden');
  }
}

function stopTimers() {
  if (timer) clearInterval(timer);
  if (wardenTimer) clearInterval(wardenTimer);
  timer = null; wardenTimer = null;
}

function startTimers() {
  stopTimers();
  timer = setInterval(() => {
    if (state.status !== 'playing') return;
    state.seconds += 0.25;
    state.oil -= 0.01; // the lantern burns even standing still
    if (state.hintPath && performance.now() > state.hintUntil) state.hintPath = null;
    checkEnd(state);
    render();
  }, 250);
  wardenTimer = setInterval(() => moveWardens(state), 680);
}

function loadLevel(index) {
  levelIndex = ((index % LEVELS.length) + LEVELS.length) % LEVELS.length;
  state = newState(levelIndex);
  updateVision(state);
  render();
  startTimers();
}

// --- Staged screenshots: real states reached by walking the optimal route.
function walkOptimal(s, steps) {
  const path = s.level.optimalPath;
  for (let i = 1; i <= Math.min(steps, path.length - 1); i++) {
    const dx = path[i].x - s.player.x;
    const dy = path[i].y - s.player.y;
    if (!tryStep(s, dx, dy)) break;
  }
  s.seconds = Math.round(s.moves * 0.92);
}

function stageShot(shot) {
  stopTimers();
  // Staged walks are real optimal-route walks, but a warden standing on
  // the route must not rewrite the staged state mid-walk.
  const stageInvulnerable = () => { state.invulnerableUntil = Infinity; };
  if (shot === 1) {
    loadLevelSilent(2); stageInvulnerable();
    walkOptimal(state, Math.floor(state.level.optimalPath.length * 0.38));
    const target = objectiveTarget(state);
    const blocked = new Set(state.level.gates.filter((g) => !state.openGates.has(g.id) && !state.heldKeys.has(g.id)).map((g) => g.edge));
    const { prev } = bfsDistances(state.level, state.player.x, state.player.y, blocked);
    state.hintPath = pathFromPrev(prev, state.player.x, state.player.y, target.x, target.y);
    setMessage(state, `A thread of red ink runs toward ${target.label}.`);
  } else if (shot === 2) {
    loadLevelSilent(1); stageInvulnerable();
    // Walk until the key is held and the sealed gate is the next crossing:
    // stop one step before the gate so key, gate and label share the frame.
    const path = state.level.optimalPath;
    for (let i = 1; i < path.length; i++) {
      const edge = edgeKey(state.player.x, state.player.y, path[i].x, path[i].y);
      const gateAhead = state.level.gates.some(
        (g) => g.edge === edge && !state.openGates.has(g.id));
      if (gateAhead && state.heldKeys.size > 0) break;
      if (!tryStep(state, path[i].x - state.player.x, path[i].y - state.player.y)) break;
      // Also stop as soon as the key is in hand with the gate in sight,
      // even if a corridor cell still sits between player and gate.
      const next = path[i + 1];
      if (next && state.heldKeys.size > 0) {
        const nextEdge = edgeKey(path[i].x, path[i].y, next.x, next.y);
        if (state.level.gates.some((g) => g.edge === nextEdge)) break;
      }
    }
    state.seconds = Math.round(state.moves * 0.92);
    setMessage(state, 'Ink key in hand — the sealed gate is just ahead, and there is no way around it.');
  } else if (shot === 3) {
    loadLevelSilent(3); stageInvulnerable();
    walkOptimal(state, Math.floor(state.level.optimalPath.length * 0.42));
    // Put a warden two cells away in plain sight, mid-chase.
    const near = state.level.cells
      .filter((c) => Math.abs(c.x - state.player.x) + Math.abs(c.y - state.player.y) === 2)
      .filter((c) => state.visible.has(keyOf(c.x, c.y)))
      // Prefer a cell beside/below the player so the warden is not
      // half-hidden behind the wall above the cartographer.
      .sort((a, b) => (b.y - a.y) || (Math.abs(b.x - state.player.x) - Math.abs(a.x - state.player.x)));
    if (near.length && state.wardens.length) {
      state.wardens[0].x = near[0].x;
      state.wardens[0].y = near[0].y;
      state.wardens[0].alert = true;
    }
    state.danger = true;
    setMessage(state, 'An ink warden has your scent — break its line of sight!');
  } else if (shot === 4) {
    loadLevelSilent(2); stageInvulnerable();
    walkOptimal(state, state.level.optimalPath.length);
    setMessage(state, 'The Dawn Gate opens. The chart is yours, cartographer.');
  }
  updateVision(state);
  render();
}

function loadLevelSilent(index) {
  levelIndex = index;
  state = newState(index);
  updateVision(state);
  render();
}

// --- Input: step by step only. Clicking a far cell never pathfinds.
const KEY_DIRS = {
  ArrowUp: [0, -1], KeyW: [0, -1],
  ArrowDown: [0, 1], KeyS: [0, 1],
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0],
};
window.addEventListener('keydown', (event) => {
  if (KEY_DIRS[event.code]) {
    event.preventDefault();
    const [dx, dy] = KEY_DIRS[event.code];
    tryStep(state, dx, dy);
    render();
  } else if (event.code === 'KeyH') showHint(state);
  else if (event.code === 'KeyR') loadLevel(levelIndex);
  else if (event.code === 'KeyN') loadLevel(levelIndex + 1);
  else if (event.code === 'KeyM') {
    setMuted(!isMuted());
    setMessage(state, isMuted() ? 'Sound off.' : 'Sound on.');
    render();
  } else if (event.code === 'Space') {
    event.preventDefault();
    if (state.status === 'playing') state.status = 'paused';
    else if (state.status === 'paused') state.status = 'playing';
    render();
  }
});

board.addEventListener('click', (event) => {
  const rect = board.getBoundingClientRect();
  const geo = boardGeometry(state.level, board);
  const cx = Math.floor(((event.clientX - rect.left) * (board.width / rect.width) - geo.ox) / geo.cell);
  const cy = Math.floor(((event.clientY - rect.top) * (board.height / rect.height) - geo.oy) / geo.cell);
  const dx = cx - state.player.x, dy = cy - state.player.y;
  if (Math.abs(dx) + Math.abs(dy) === 1) {
    tryStep(state, dx, dy);
  } else if (state.status === 'playing') {
    setMessage(state, 'Step by step, cartographer — click a neighbouring cell. The fog is not crossed by wishing.');
    sfx.bump();
  }
  render();
});

$('btn-hint').addEventListener('click', () => showHint(state));
$('btn-restart').addEventListener('click', () => loadLevel(levelIndex));
$('btn-next').addEventListener('click', () => loadLevel(levelIndex + 1));

const params = new URLSearchParams(location.search);
const shot = Number(params.get('shot') || 0);
if (shot >= 1 && shot <= 4) stageShot(shot);
else loadLevel(0);
