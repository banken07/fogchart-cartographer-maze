// Canvas rendering: fog-of-war board + parchment chart minimap.
import { keyOf, edgeKey } from './maze.js';

const INK = '#232a4a';
const FOG = '#131a3d';
const FOG2 = '#0d1230';

function hash2(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function boardGeometry(level, canvas) {
  const pad = 26;
  const cw = (canvas.width - pad * 2) / level.w;
  const ch = (canvas.height - pad * 2) / level.h;
  const cell = Math.min(cw, ch);
  const ox = (canvas.width - cell * level.w) / 2;
  const oy = (canvas.height - cell * level.h) / 2;
  return { cell, ox, oy };
}

function drawCellBase(ctx, state, cell, x, y, px, py, size) {
  const k = keyOf(x, y);
  const explored = state.explored.has(k);
  const visible = state.visible.has(k);
  if (!explored) {
    const g = ctx.createLinearGradient(px, py, px + size, py + size);
    g.addColorStop(0, FOG);
    g.addColorStop(1, FOG2);
    ctx.fillStyle = g;
    ctx.fillRect(px, py, size + 1, size + 1);
    // Soft ink-cloud banks drifting in the fog.
    if (hash2(x * 7, y * 11) > 0.45) {
      ctx.fillStyle = 'rgba(96,116,190,0.07)';
      ctx.beginPath();
      ctx.ellipse(px + size * (0.25 + hash2(x, y * 5) * 0.5), py + size * (0.3 + hash2(x * 5, y) * 0.4),
        size * 0.55, size * 0.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Ink-fog stars, deterministic per cell.
    ctx.fillStyle = 'rgba(200,214,255,0.5)';
    for (let i = 0; i < 3; i++) {
      const sx = px + hash2(x * 3 + i, y) * size;
      const sy = py + hash2(x, y * 3 + i) * size;
      ctx.beginPath(); ctx.arc(sx, sy, 1.3, 0, Math.PI * 2); ctx.fill();
    }
    return;
  }
  const checker = (x + y) % 2 === 0;
  ctx.fillStyle = visible
    ? (checker ? '#f8ecd0' : '#f1dfba')
    : (checker ? '#cbb98f' : '#bfa87c');
  ctx.fillRect(px, py, size + 1, size + 1);
  if (visible) {
    ctx.fillStyle = 'rgba(246,196,83,0.13)';
    ctx.fillRect(px, py, size + 1, size + 1);
  }
}

function drawWalls(ctx, state, cell, x, y, px, py, size) {
  const k = keyOf(x, y);
  const explored = state.explored.has(k);
  if (!explored) return; // fog hides the maze itself, not just its colours
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(3, size * 0.09);
  ctx.lineCap = 'round';
  const seg = (x1, y1, x2, y2) => { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); };
  if (cell.walls.n) seg(px, py, px + size, py);
  if (cell.walls.s) seg(px, py + size, px + size, py + size);
  if (cell.walls.w) seg(px, py, px, py + size);
  if (cell.walls.e) seg(px + size, py, px + size, py + size);
}

function drawKey(ctx, cx, cy, s) {
  ctx.save();
  ctx.strokeStyle = '#b8862e'; ctx.fillStyle = '#f6c453'; ctx.lineWidth = s * 0.09;
  ctx.beginPath(); ctx.arc(cx - s * 0.16, cy - s * 0.1, s * 0.17, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.04, cy + s * 0.02);
  ctx.lineTo(cx + s * 0.3, cy + s * 0.3);
  ctx.moveTo(cx + s * 0.16, cy + s * 0.16); ctx.lineTo(cx + s * 0.28, cy + s * 0.05);
  ctx.moveTo(cx + s * 0.26, cy + s * 0.26); ctx.lineTo(cx + s * 0.38, cy + s * 0.15);
  ctx.stroke();
  ctx.restore();
}

function drawGate(ctx, state, gate, geo) {
  if (state.openGates.has(gate.id)) return;
  const { cell, ox, oy } = geo;
  const mx = ox + ((gate.ax + gate.bx) / 2 + 0.5) * cell;
  const my = oy + ((gate.ay + gate.by) / 2 + 0.5) * cell;
  const vertical = gate.ax !== gate.bx; // gate across a vertical boundary
  const explored = state.explored.has(keyOf(gate.ax, gate.ay)) || state.explored.has(keyOf(gate.bx, gate.by));
  if (!explored) return;
  ctx.save();
  ctx.translate(mx, my);
  if (!vertical) ctx.rotate(Math.PI / 2);
  const gw = cell * 0.34, gh = cell * 0.92;
  ctx.fillStyle = '#6d4420';
  ctx.strokeStyle = '#3d2610'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(-gw / 2, -gh / 2, gw, gh, 5); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  for (const fx of [-0.25, 0, 0.25]) {
    ctx.beginPath(); ctx.moveTo(gw * fx, -gh / 2 + 3); ctx.lineTo(gw * fx, gh / 2 - 3); ctx.stroke();
  }
  // Golden keyhole, big enough to read at thumbnail size.
  ctx.fillStyle = '#f6c453';
  ctx.beginPath(); ctx.arc(0, -gh * 0.08, cell * 0.085, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-cell * 0.045, -gh * 0.02); ctx.lineTo(cell * 0.045, -gh * 0.02);
  ctx.lineTo(cell * 0.075, gh * 0.2); ctx.lineTo(-cell * 0.075, gh * 0.2);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  // GATE label chip beside the door.
  ctx.save();
  ctx.font = `bold ${Math.max(10, cell * 0.26)}px Georgia, serif`;
  const label = 'GATE';
  const tw = ctx.measureText(label).width + 10;
  const lx = Math.min(Math.max(mx - tw / 2, 4), ctx.canvas.width - tw - 4);
  const ly = my + cell * 0.52;
  ctx.fillStyle = '#2b2110';
  ctx.beginPath(); ctx.roundRect(lx, ly, tw, cell * 0.34, 6); ctx.fill();
  ctx.fillStyle = '#f6c453'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, lx + tw / 2, ly + cell * 0.18);
  ctx.restore();
}

function drawExit(ctx, state, geo) {
  const { cell, ox, oy } = geo;
  const { exit } = state.level;
  const cx = ox + (exit.x + 0.5) * cell;
  const cy = oy + (exit.y + 0.5) * cell;
  // Dawn beacon glow: visible through fog, the way out is always marked.
  const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, cell * 1.7);
  glow.addColorStop(0, 'rgba(255,214,110,0.85)');
  glow.addColorStop(0.45, 'rgba(246,150,60,0.35)');
  glow.addColorStop(1, 'rgba(246,150,60,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(cx, cy, cell * 1.7, 0, Math.PI * 2); ctx.fill();
  // Sun arch.
  ctx.save();
  ctx.strokeStyle = '#b8862e'; ctx.lineWidth = Math.max(3, cell * 0.09);
  ctx.beginPath(); ctx.arc(cx, cy + cell * 0.22, cell * 0.34, Math.PI, 0); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - cell * 0.34, cy + cell * 0.22); ctx.lineTo(cx - cell * 0.34, cy + cell * 0.42);
  ctx.moveTo(cx + cell * 0.34, cy + cell * 0.22); ctx.lineTo(cx + cell * 0.34, cy + cell * 0.42);
  ctx.stroke();
  ctx.fillStyle = '#ffb347';
  ctx.beginPath(); ctx.arc(cx, cy + cell * 0.05, cell * 0.19, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#e8762d'; ctx.lineWidth = 2.4;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * cell * 0.24, cy + cell * 0.05 + Math.sin(a) * cell * 0.24);
    ctx.lineTo(cx + Math.cos(a) * cell * 0.33, cy + cell * 0.05 + Math.sin(a) * cell * 0.33);
    ctx.stroke();
  }
  ctx.restore();
  // EXIT label chip.
  ctx.save();
  ctx.font = `bold ${Math.max(11, cell * 0.3)}px Georgia, serif`;
  const label = 'EXIT · DAWN GATE';
  const tw = ctx.measureText(label).width + 16;
  const lx = Math.min(cx - tw / 2, ctx.canvas.width - tw - 6);
  const ly = Math.max(cy - cell * 0.95, 6);
  ctx.fillStyle = '#7a4d12';
  ctx.beginPath(); ctx.roundRect(lx, ly, tw, cell * 0.42, 8); ctx.fill();
  ctx.strokeStyle = '#f6c453'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.fillStyle = '#fff3d6'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, lx + tw / 2, ly + cell * 0.22);
  ctx.restore();
}

function drawPlayer(ctx, cx, cy, s) {
  ctx.save();
  // Lantern glow ring so the cartographer is found at a glance.
  const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, s * 0.85);
  glow.addColorStop(0, 'rgba(255,224,150,0.75)');
  glow.addColorStop(1, 'rgba(255,224,150,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(cx, cy, s * 0.85, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#fff3d6'; ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.arc(cx, cy, s * 0.42, 0, Math.PI * 2); ctx.stroke();
  // Cloak.
  ctx.fillStyle = '#a63d40';
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.26, cy + s * 0.34);
  ctx.quadraticCurveTo(cx, cy - s * 0.05, cx + s * 0.26, cy + s * 0.34);
  ctx.closePath(); ctx.fill();
  // Face + wide cartographer hat, brim high so the face reads clearly.
  ctx.fillStyle = '#f2c99a';
  ctx.beginPath(); ctx.arc(cx, cy - s * 0.06, s * 0.18, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#5d4326';
  ctx.beginPath(); ctx.ellipse(cx, cy - s * 0.22, s * 0.32, s * 0.09, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(cx, cy - s * 0.23, s * 0.17, Math.PI, 0); ctx.fill();
  ctx.fillStyle = '#f6c453';
  ctx.fillRect(cx - s * 0.17, cy - s * 0.25, s * 0.34, s * 0.05);
  ctx.fillStyle = '#2b2110';
  ctx.beginPath(); ctx.arc(cx - s * 0.07, cy - s * 0.1, s * 0.028, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(cx + s * 0.07, cy - s * 0.1, s * 0.028, 0, Math.PI * 2); ctx.fill();
  // Lantern in hand.
  ctx.fillStyle = '#f6c453';
  ctx.beginPath(); ctx.roundRect(cx + s * 0.24, cy + s * 0.08, s * 0.17, s * 0.24, 3); ctx.fill();
  ctx.strokeStyle = '#7a4d12'; ctx.lineWidth = 1.8; ctx.stroke();
  ctx.restore();
}

function drawWarden(ctx, cx, cy, s, alert) {
  ctx.save();
  if (alert) {
    ctx.fillStyle = 'rgba(255,60,80,0.22)';
    ctx.beginPath(); ctx.arc(cx, cy, s * 0.55, 0, Math.PI * 2); ctx.fill();
  }
  // Ink ghost body with a ragged hem.
  ctx.fillStyle = '#1c2140';
  ctx.strokeStyle = '#05081a'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy - s * 0.08, s * 0.3, Math.PI, 0);
  ctx.lineTo(cx + s * 0.3, cy + s * 0.34);
  for (let i = 0; i < 4; i++) {
    const x = cx + s * 0.3 - (i + 0.5) * s * 0.15;
    ctx.lineTo(x, cy + s * 0.2);
    ctx.lineTo(x - s * 0.075, cy + s * 0.34);
  }
  ctx.closePath(); ctx.fill(); ctx.stroke();
  // Red eyes + angry brow.
  ctx.fillStyle = '#ff4757';
  ctx.beginPath(); ctx.arc(cx - s * 0.12, cy - s * 0.12, s * 0.055, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(cx + s * 0.12, cy - s * 0.12, s * 0.055, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#ff4757'; ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.22, cy - s * 0.3); ctx.lineTo(cx - s * 0.03, cy - s * 0.2);
  ctx.moveTo(cx + s * 0.22, cy - s * 0.3); ctx.lineTo(cx + s * 0.03, cy - s * 0.2);
  ctx.stroke();
  if (alert) {
    ctx.fillStyle = '#ff4757';
    ctx.font = `bold ${s * 0.5}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.fillText('!', cx + s * 0.36, cy - s * 0.3);
  }
  ctx.restore();
}

export function drawBoard(ctx, state) {
  const { level } = state;
  const geo = boardGeometry(level, ctx.canvas);
  const { cell, ox, oy } = geo;
  ctx.fillStyle = FOG2;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  for (const c of level.cells)
    drawCellBase(ctx, state, c, c.x, c.y, ox + c.x * cell, oy + c.y * cell, cell);
  // Lantern light pool around the player.
  const pcx = ox + (state.player.x + 0.5) * cell;
  const pcy = oy + (state.player.y + 0.5) * cell;
  const pool = ctx.createRadialGradient(pcx, pcy, cell * 0.4, pcx, pcy, cell * 3.4);
  pool.addColorStop(0, 'rgba(255,220,150,0.34)');
  pool.addColorStop(1, 'rgba(255,220,150,0)');
  ctx.fillStyle = pool;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  for (const c of level.cells)
    drawWalls(ctx, state, c, c.x, c.y, ox + c.x * cell, oy + c.y * cell, cell);

  const center = (x, y) => [ox + (x + 0.5) * cell, oy + (y + 0.5) * cell];
  const seen = (x, y) => state.explored.has(keyOf(x, y));

  // Hint ink thread.
  if (state.hintPath && state.hintPath.length > 1) {
    ctx.save();
    ctx.strokeStyle = '#c0392b'; ctx.lineWidth = 3; ctx.setLineDash([2, 7]); ctx.lineCap = 'round';
    ctx.beginPath();
    state.hintPath.forEach((p, i) => {
      const [hx, hy] = center(p.x, p.y);
      if (i === 0) ctx.moveTo(hx, hy); else ctx.lineTo(hx, hy);
    });
    ctx.stroke();
    ctx.restore();
  }

  // Start marker.
  if (seen(level.start.x, level.start.y)) {
    const [sx, sy] = center(level.start.x, level.start.y);
    ctx.save();
    ctx.font = `bold ${Math.max(10, cell * 0.27)}px Georgia, serif`;
    const tw = ctx.measureText('START').width + 12;
    ctx.fillStyle = '#2b2110';
    ctx.beginPath(); ctx.roundRect(sx - tw / 2, sy + cell * 0.3, tw, cell * 0.34, 7); ctx.fill();
    ctx.fillStyle = '#f3e9d2'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('START', sx, sy + cell * 0.48);
    ctx.restore();
  }

  level.checkpoints.forEach((cp, i) => {
    if (!seen(cp.x, cp.y)) return;
    const [cx, cy] = center(cp.x, cp.y);
    ctx.save();
    ctx.strokeStyle = '#5d4326'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(cx, cy + cell * 0.3); ctx.lineTo(cx, cy - cell * 0.3); ctx.stroke();
    ctx.fillStyle = state.checkpointsLit.has(i) ? '#4fe3c1' : '#9aa7c7';
    ctx.beginPath();
    ctx.moveTo(cx, cy - cell * 0.3); ctx.lineTo(cx + cell * 0.3, cy - cell * 0.18); ctx.lineTo(cx, cy - cell * 0.05);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  });
  level.artifacts.forEach((a, i) => {
    if (state.artifactsTaken.has(i) || !seen(a.x, a.y)) return;
    const [cx, cy] = center(a.x, a.y);
    ctx.save();
    ctx.fillStyle = '#f28bb4'; ctx.strokeStyle = '#a63d6e'; ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(cx, cy - cell * 0.24); ctx.lineTo(cx + cell * 0.17, cy);
    ctx.lineTo(cx, cy + cell * 0.24); ctx.lineTo(cx - cell * 0.17, cy);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath(); ctx.arc(cx - cell * 0.05, cy - cell * 0.07, cell * 0.045, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  });
  level.flasks.forEach((f, i) => {
    if (state.flasksTaken.has(i) || !seen(f.x, f.y)) return;
    const [cx, cy] = center(f.x, f.y);
    ctx.save();
    ctx.fillStyle = '#e8762d'; ctx.strokeStyle = '#7a3c10'; ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(cx, cy - cell * 0.28);
    ctx.quadraticCurveTo(cx + cell * 0.2, cy + cell * 0.05, cx + cell * 0.13, cy + cell * 0.22);
    ctx.quadraticCurveTo(cx, cy + cell * 0.34, cx - cell * 0.13, cy + cell * 0.22);
    ctx.quadraticCurveTo(cx - cell * 0.2, cy + cell * 0.05, cx, cy - cell * 0.28);
    ctx.fill(); ctx.stroke();
    ctx.restore();
  });
  level.keys.forEach((k) => {
    if (state.collectedKeys.has(k.id) || !seen(k.x, k.y)) return;
    const [cx, cy] = center(k.x, k.y);
    const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, cell * 0.7);
    glow.addColorStop(0, 'rgba(246,196,83,0.55)');
    glow.addColorStop(1, 'rgba(246,196,83,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(cx, cy, cell * 0.7, 0, Math.PI * 2); ctx.fill();
    drawKey(ctx, cx, cy, cell);
  });
  for (const gate of level.gates) drawGate(ctx, state, gate, geo);
  drawExit(ctx, state, geo);
  for (const warden of state.wardens) {
    if (!state.visible.has(keyOf(warden.x, warden.y)) && !warden.alert) continue;
    const [cx, cy] = center(warden.x, warden.y);
    drawWarden(ctx, cx, cy, cell, warden.alert);
  }
  drawPlayer(ctx, pcx, pcy, cell);
}

export function drawChart(ctx, state) {
  const { level } = state;
  const W = ctx.canvas.width, H = ctx.canvas.height;
  ctx.clearRect(0, 0, W, H);
  // Faint latitude lines on the parchment.
  ctx.strokeStyle = 'rgba(150,118,70,0.35)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(6, (H / 6) * i);
    ctx.bezierCurveTo(W * 0.3, (H / 6) * i - 5, W * 0.7, (H / 6) * i + 5, W - 6, (H / 6) * i);
    ctx.stroke();
  }
  const pad = 14;
  const cell = Math.min((W - pad * 2) / level.w, (H - pad * 2) / level.h);
  const ox = (W - cell * level.w) / 2;
  const oy = (H - cell * level.h) / 2;
  for (const c of level.cells) {
    const px = ox + c.x * cell, py = oy + c.y * cell;
    const explored = state.explored.has(keyOf(c.x, c.y));
    ctx.fillStyle = explored ? '#fff8e6' : 'rgba(190,160,110,0.30)';
    ctx.fillRect(px, py, cell - 0.6, cell - 0.6);
    if (!explored) continue;
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1.4, cell * 0.14);
    ctx.beginPath();
    if (c.walls.n) { ctx.moveTo(px, py); ctx.lineTo(px + cell, py); }
    if (c.walls.s) { ctx.moveTo(px, py + cell); ctx.lineTo(px + cell, py + cell); }
    if (c.walls.w) { ctx.moveTo(px, py); ctx.lineTo(px, py + cell); }
    if (c.walls.e) { ctx.moveTo(px + cell, py); ctx.lineTo(px + cell, py + cell); }
    ctx.stroke();
  }
  // Gates on the chart, keys where charted, exit sun, player dot.
  for (const gate of level.gates) {
    if (state.openGates.has(gate.id)) continue;
    const mx = ox + ((gate.ax + gate.bx) / 2 + 0.5) * cell;
    const my = oy + ((gate.ay + gate.by) / 2 + 0.5) * cell;
    ctx.fillStyle = '#8f5a1d';
    ctx.fillRect(mx - cell * 0.22, my - cell * 0.22, cell * 0.44, cell * 0.44);
  }
  for (const k of level.keys) {
    if (state.collectedKeys.has(k.id) || !state.explored.has(keyOf(k.x, k.y))) continue;
    ctx.fillStyle = '#b8862e';
    ctx.beginPath();
    ctx.arc(ox + (k.x + 0.5) * cell, oy + (k.y + 0.5) * cell, Math.max(2.4, cell * 0.2), 0, Math.PI * 2);
    ctx.fill();
  }
  const ex = ox + (level.exit.x + 0.5) * cell, ey = oy + (level.exit.y + 0.5) * cell;
  ctx.fillStyle = '#e8762d';
  ctx.beginPath(); ctx.arc(ex, ey, Math.max(3.4, cell * 0.3), 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#b8862e'; ctx.lineWidth = 1.6;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(ex + Math.cos(a) * cell * 0.36, ey + Math.sin(a) * cell * 0.36);
    ctx.lineTo(ex + Math.cos(a) * cell * 0.52, ey + Math.sin(a) * cell * 0.52);
    ctx.stroke();
  }
  ctx.font = 'bold 10px Georgia, serif';
  ctx.fillStyle = '#7a4d12'; ctx.textAlign = 'right';
  ctx.fillText('DAWN GATE', Math.min(ex + 34, W - 4), Math.max(ey - cell * 0.62, 11));
  const px = ox + (state.player.x + 0.5) * cell, py = oy + (state.player.y + 0.5) * cell;
  ctx.fillStyle = '#c0392b';
  ctx.strokeStyle = '#fff8e6'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(px, py, Math.max(3.2, cell * 0.28), 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  // Compass.
  ctx.fillStyle = '#7a4d12';
  ctx.font = 'bold 11px Georgia, serif'; ctx.textAlign = 'center';
  ctx.fillText('N', W - 18, H - 26);
  ctx.beginPath();
  ctx.moveTo(W - 18, H - 22); ctx.lineTo(W - 13, H - 8); ctx.lineTo(W - 23, H - 8);
  ctx.closePath(); ctx.fill();
}

export { edgeKey };
