// FOGCHART maze generation, gate/key placement and state-space solving.
// Pure logic, no DOM: the browser game and the seed simulation in Node
// import this same module, so the audited numbers describe the shipped game.

export function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Dense grids: many small cells so the explored parchment reads as a
// real maze (walls everywhere) even in a thumbnail, not empty rooms.
export const LEVELS = [
  { name: 'First Ink', w: 17, h: 12, gates: 1, wardens: 0, artifacts: 8, seed: 1005 },
  { name: 'The Sealed Stacks', w: 19, h: 13, gates: 1, wardens: 1, artifacts: 10, seed: 1019 },
  { name: 'Atlas of Embers', w: 21, h: 14, gates: 2, wardens: 2, artifacts: 12, seed: 1093 },
  { name: 'Warden\'s Margin', w: 23, h: 15, gates: 2, wardens: 3, artifacts: 14, seed: 1016 },
  { name: 'The Unmapped Deep', w: 25, h: 16, gates: 3, wardens: 4, artifacts: 16, seed: 1003 },
];

const DIRS = [
  { dx: 0, dy: -1, wall: 'n', opp: 's' },
  { dx: 1, dy: 0, wall: 'e', opp: 'w' },
  { dx: 0, dy: 1, wall: 's', opp: 'n' },
  { dx: -1, dy: 0, wall: 'w', opp: 'e' },
];

export const keyOf = (x, y) => x + ',' + y;
export const edgeKey = (x1, y1, x2, y2) =>
  (x1 < x2 || (x1 === x2 && y1 < y2)) ? `${x1},${y1}|${x2},${y2}` : `${x2},${y2}|${x1},${y1}`;

// Perfect maze (recursive backtracker): exactly one route between any two
// cells. A gate sealed across that unique route cannot be walked around —
// there is no loop to leak through. That is the anti-leak invariant the
// seed simulation audits.
function carveMaze(w, h, rng) {
  const cells = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++)
    cells.push({ x, y, walls: { n: true, e: true, s: true, w: true }, seen: false });
  const at = (x, y) => cells[y * w + x];
  const stack = [at(0, h - 1)];
  stack[0].seen = true;
  while (stack.length) {
    const cur = stack[stack.length - 1];
    const options = DIRS
      .map((d) => ({ d, nx: cur.x + d.dx, ny: cur.y + d.dy }))
      .filter(({ nx, ny }) => nx >= 0 && ny >= 0 && nx < w && ny < h && !at(nx, ny).seen);
    if (!options.length) { stack.pop(); continue; }
    const { d, nx, ny } = options[Math.floor(rng() * options.length)];
    cur.walls[d.wall] = false;
    at(nx, ny).walls[d.opp] = false;
    at(nx, ny).seen = true;
    stack.push(at(nx, ny));
  }
  return cells;
}

// Breadth-first distances over open passages. `blockedEdges` are sealed
// gate edges the walker may not cross.
export function bfsDistances(maze, sx, sy, blockedEdges = new Set()) {
  const { w, h, cells } = maze;
  const dist = new Map([[keyOf(sx, sy), 0]]);
  const prev = new Map();
  const queue = [{ x: sx, y: sy }];
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    const cell = cells[cur.y * w + cur.x];
    for (const d of DIRS) {
      if (cell.walls[d.wall]) continue;
      const nx = cur.x + d.dx, ny = cur.y + d.dy;
      if (blockedEdges.has(edgeKey(cur.x, cur.y, nx, ny))) continue;
      const k = keyOf(nx, ny);
      if (dist.has(k)) continue;
      dist.set(k, dist.get(keyOf(cur.x, cur.y)) + 1);
      prev.set(k, keyOf(cur.x, cur.y));
      queue.push({ x: nx, y: ny });
    }
  }
  return { dist, prev };
}

export function pathFromPrev(prev, sx, sy, tx, ty) {
  const path = [];
  let k = keyOf(tx, ty);
  const startK = keyOf(sx, sy);
  if (k !== startK && !prev.has(k)) return null;
  while (k) {
    const [x, y] = k.split(',').map(Number);
    path.push({ x, y });
    if (k === startK) break;
    k = prev.get(k);
  }
  return path.reverse();
}

// Build one level: maze + gates sealed across the unique solution route +
// one key per gate hidden in the region reachable before that gate opens.
export function buildLevel(spec, seedOverride) {
  const rng = makeRng(seedOverride ?? spec.seed);
  const { w, h } = spec;
  const cells = carveMaze(w, h, rng);
  const maze = { w, h, cells };
  const start = { x: 0, y: h - 1 };
  const exit = { x: w - 1, y: 0 };
  const { prev } = bfsDistances(maze, start.x, start.y);
  const solution = pathFromPrev(prev, start.x, start.y, exit.x, exit.y);

  // Seal gates across the solution route, spread along its length.
  const gates = [];
  const gateEdges = new Set();
  for (let i = 0; i < spec.gates; i++) {
    const idx = Math.floor(((i + 1) / (spec.gates + 1)) * (solution.length - 1));
    const a = solution[idx], b = solution[idx + 1];
    const edge = edgeKey(a.x, a.y, b.x, b.y);
    gates.push({ id: i, ax: a.x, ay: a.y, bx: b.x, by: b.y, edge, pathIndex: idx });
    gateEdges.add(edge);
  }

  // Key i lives in the region reachable with gates < i open and gate i
  // still sealed, as far off the solution route as the maze allows, so
  // fetching it is a real detour into the fog.
  const onSolution = new Set(solution.map((c) => keyOf(c.x, c.y)));
  const keys = [];
  const usedCells = new Set([keyOf(start.x, start.y), keyOf(exit.x, exit.y)]);
  for (let i = 0; i < spec.gates; i++) {
    const blocked = new Set(gates.slice(i).map((g) => g.edge));
    const { dist } = bfsDistances(maze, start.x, start.y, blocked);
    let best = null, bestScore = -Infinity;
    for (const cell of cells) {
      const k = keyOf(cell.x, cell.y);
      if (!dist.has(k) || usedCells.has(k)) continue;
      const deadEnd = Object.values(cell.walls).filter(Boolean).length === 3;
      const score = dist.get(k) + (deadEnd ? 14 : 0) + (onSolution.has(k) ? -30 : 0) + rng() * 4;
      if (score > bestScore) { bestScore = score; best = cell; }
    }
    keys.push({ id: i, x: best.x, y: best.y, forGate: i });
    usedCells.add(keyOf(best.x, best.y));
  }

  // Scatter the rest on free cells away from start.
  const { dist: distAll } = bfsDistances(maze, start.x, start.y);
  const freeCells = cells.filter((c) => !usedCells.has(keyOf(c.x, c.y)) && distAll.get(keyOf(c.x, c.y)) >= 4);
  const shuffled = [...freeCells].sort(() => rng() - 0.5);
  const take = (n) => shuffled.splice(0, n).map((c) => ({ x: c.x, y: c.y }));
  const artifacts = take(spec.artifacts);
  const flasks = take(2 + spec.gates);
  const checkpoints = take(2);
  const wardenStarts = shuffled
    .filter((c) => distAll.get(keyOf(c.x, c.y)) >= Math.floor(solution.length * 0.45))
    .slice(0, spec.wardens)
    .map((c) => ({ x: c.x, y: c.y }));

  const level = {
    spec, w, h, cells, start, exit, solution, gates, keys,
    artifacts, flasks, checkpoints, wardenStarts,
  };
  const solved = solveLevel(level);
  level.optimalMoves = solved ? solved.moves : null;
  level.optimalPath = solved ? solved.path : null;
  // Par calibration: optimal route from the state-space solver, padded by
  // a 1.3x human factor for fog exploration decisions. Par time assumes a
  // brisk 0.8 s per step including looking, deciding and warden dodging.
  level.parMoves = Math.ceil(level.optimalMoves * 1.3);
  level.parSeconds = Math.ceil(level.parMoves * 0.8);
  return level;
}

// State-space solver: (position, keys held, gates open). A key is consumed
// when its gate is opened. Returns the optimal move count and one optimal
// route, or null when the exit cannot be reached at all.
export function solveLevel(level) {
  const { w, cells, start, exit, gates, keys } = level;
  const keyAt = new Map(keys.map((k) => [keyOf(k.x, k.y), k.id]));
  const gateByEdge = new Map(gates.map((g) => [g.edge, g.id]));
  const startState = `${start.x},${start.y}|0|0`;
  const dist = new Map([[startState, 0]]);
  const prev = new Map();
  const queue = [{ x: start.x, y: start.y, held: 0, open: 0 }];
  const stateId = (s) => `${s.x},${s.y}|${s.held}|${s.open}`;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    const curId = stateId(cur);
    const d0 = dist.get(curId);
    if (cur.x === exit.x && cur.y === exit.y) {
      const path = [];
      let id = curId;
      while (id) {
        const [pos] = id.split('|');
        const [x, y] = pos.split(',').map(Number);
        path.push({ x, y });
        id = prev.get(id);
      }
      return { moves: d0, path: path.reverse() };
    }
    const cell = cells[cur.y * w + cur.x];
    for (const d of DIRS) {
      if (cell.walls[d.wall]) continue;
      const nx = cur.x + d.dx, ny = cur.y + d.dy;
      let held = cur.held, open = cur.open;
      const gateId = gateByEdge.get(edgeKey(cur.x, cur.y, nx, ny));
      if (gateId !== undefined && !(open & (1 << gateId))) {
        if (!(held & (1 << gateId))) continue; // sealed, no key: no leak
        held &= ~(1 << gateId);
        open |= 1 << gateId;
      }
      const keyId = keyAt.get(keyOf(nx, ny));
      if (keyId !== undefined && !(open & (1 << keyId))) held |= 1 << keyId;
      const next = { x: nx, y: ny, held, open };
      const nid = stateId(next);
      if (dist.has(nid)) continue;
      dist.set(nid, d0 + 1);
      prev.set(nid, curId);
      queue.push(next);
    }
  }
  return null;
}

// Can the exit be reached with every gate still sealed (no key ever used)?
export function exitReachableWithoutKeys(level) {
  const blocked = new Set(level.gates.map((g) => g.edge));
  const { dist } = bfsDistances(level, level.start.x, level.start.y, blocked);
  return dist.has(keyOf(level.exit.x, level.exit.y));
}

// Audit one tier over many seeds. This is the number Ban asked for:
// exit-without-keys must be 0%, solvable-with-keys must be 100%.
export function auditTier(spec, seedCount, seedBase = 900000) {
  let leaks = 0, solvable = 0, optimalSum = 0, parSum = 0;
  for (let i = 0; i < seedCount; i++) {
    const level = buildLevel(spec, seedBase + i * 7919);
    if (exitReachableWithoutKeys(level)) leaks++;
    if (level.optimalMoves !== null) {
      solvable++;
      optimalSum += level.optimalMoves;
      parSum += level.parMoves;
    }
  }
  return {
    tier: spec.name,
    seeds: seedCount,
    leakPct: (leaks / seedCount) * 100,
    solvablePct: (solvable / seedCount) * 100,
    avgOptimalMoves: Math.round((optimalSum / seedCount) * 10) / 10,
    avgParMoves: Math.round((parSum / seedCount) * 10) / 10,
  };
}
