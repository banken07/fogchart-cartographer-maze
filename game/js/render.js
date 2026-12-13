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
    // Layered ink fog: deep gradient, drifting cloud banks at several
    // depths, ink specks and stars. No wall geometry is ever drawn here.
    const g = ctx.createLinearGradient(px - size, py, px + size * 2, py + size * 2);
    g.addColorStop(0, '#1a2350');
    g.addColorStop(0.55, FOG);
    g.addColorStop(1, FOG2);
    ctx.fillStyle = g;
    ctx.fillRect(px, py, size + 1, size + 1);
    for (let layer = 0; layer < 3; layer++) {
      const h = hash2(x * (7 + layer * 3), y * (11 + layer * 5));
      if (h < 0.3) continue;
      ctx.fillStyle = `rgba(${86 + layer * 22},${108 + layer * 20},${196 + layer * 14},${0.028 + layer * 0.02})`;
      ctx.beginPath();
      ctx.ellipse(
        px + size * (0.15 + hash2(x + layer, y * 5) * 0.75),
        py + size * (0.2 + hash2(x * 5, y + layer) * 0.65),
        size * (0.42 + layer * 0.16), size * (0.14 + layer * 0.05),
        (h - 0.5) * 0.7, 0, Math.PI * 2);
      ctx.fill();
    }
    // Ink specks + stars, deterministic per cell, varied brightness.
    for (let i = 0; i < 5; i++) {
      const sx = px + hash2(x * 3 + i * 7, y + i) * size;
      const sy = py + hash2(x + i, y * 3 + i * 5) * size;
      const bright = hash2(x * 13 + i, y * 17);
      ctx.fillStyle = bright > 0.8
        ? 'rgba(235,242,255,0.9)' : `rgba(190,206,255,${0.25 + bright * 0.4})`;
      ctx.beginPath(); ctx.arc(sx, sy, bright > 0.8 ? 1.7 : 1.1, 0, Math.PI * 2); ctx.fill();
      if (bright > 0.88) { // four-point sparkle
        ctx.strokeStyle = 'rgba(220,232,255,0.55)'; ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(sx - 4, sy); ctx.lineTo(sx + 4, sy);
        ctx.moveTo(sx, sy - 4); ctx.lineTo(sx, sy + 4);
        ctx.stroke();
      }
    }
    return;
  }
  // Parchment floor: warm lit paper inside the lantern radius, cooler
  // dim memory outside it. Texture (fibres, stains, survey dots, faint
  // contour arcs) keeps it from reading as empty checkerboard rooms.
  const tone = hash2(x * 3, y * 7) * 0.5 + ((x + y) % 2) * 0.5;
  ctx.fillStyle = visible
    ? (tone > 0.5 ? '#f9eecf' : '#f4e2b8')
    : (tone > 0.5 ? '#cdbb90' : '#c0ab7e');
  ctx.fillRect(px, py, size + 1, size + 1);
  if (visible) {
    ctx.fillStyle = 'rgba(246,196,83,0.16)';
    ctx.fillRect(px, py, size + 1, size + 1);
  } else {
    ctx.fillStyle = 'rgba(38,48,92,0.13)'; // memory cools toward the fog
    ctx.fillRect(px, py, size + 1, size + 1);
  }
  // Paper fibres + age stains.
  ctx.strokeStyle = visible ? 'rgba(160,124,66,0.20)' : 'rgba(90,72,40,0.22)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 3; i++) {
    const fx = px + hash2(x * 9 + i, y) * size;
    const fy = py + hash2(x, y * 9 + i) * size;
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx + (hash2(x + i, y * 3) - 0.5) * size * 0.5, fy + (hash2(x * 3, y + i) - 0.5) * size * 0.3);
    ctx.stroke();
  }
  if (hash2(x * 19, y * 23) > 0.72) {
    ctx.fillStyle = visible ? 'rgba(184,138,62,0.13)' : 'rgba(110,84,44,0.16)';
    ctx.beginPath();
    ctx.ellipse(px + size * hash2(x, y), py + size * hash2(y, x),
      size * 0.3, size * 0.18, hash2(x * 2, y * 2) * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // Surveyor's dot grid + occasional contour arc, inked on the chart.
  ctx.fillStyle = visible ? 'rgba(122,84,32,0.35)' : 'rgba(70,56,32,0.35)';
  ctx.beginPath(); ctx.arc(px + size / 2, py + size / 2, Math.max(1.2, size * 0.035), 0, Math.PI * 2); ctx.fill();
  if (hash2(x * 29, y * 31) > 0.78) {
    ctx.strokeStyle = visible ? 'rgba(150,108,52,0.30)' : 'rgba(84,66,38,0.30)';
    ctx.beginPath();
    ctx.arc(px + size * hash2(x * 4, y), py + size * hash2(x, y * 4), size * 0.42,
      hash2(x, y * 6) * 6.28, hash2(x, y * 6) * 6.28 + 2.2);
    ctx.stroke();
  }
  // Soft inner edge so each charted cell reads as inked parchment.
  ctx.strokeStyle = visible ? 'rgba(150,116,60,0.16)' : 'rgba(60,52,40,0.20)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, size - 1, size - 1);
}

function drawWalls(ctx, state, cell, x, y, px, py, size) {
  const k = keyOf(x, y);
  const explored = state.explored.has(k);
  if (!explored) return; // fog hides the maze itself, not just its colours
  const visible = state.visible.has(k);
  ctx.lineCap = 'round';
  const segs = [];
  if (cell.walls.n) segs.push([px, py, px + size, py]);
  if (cell.walls.s) segs.push([px, py + size, px + size, py + size]);
  if (cell.walls.w) segs.push([px, py, px, py + size]);
  if (cell.walls.e) segs.push([px + size, py, px + size, py + size]);
  // Thick inked walls: soft shadow pass, deep ink core, thin top light.
  // Memory walls stay readable but cooler and dimmer than lit walls.
  const passes = [
    { style: 'rgba(24,20,44,0.35)', width: Math.max(6, size * 0.20), dx: 1.6, dy: 2.2 },
    { style: visible ? INK : '#3a4066', width: Math.max(4.6, size * 0.145), dx: 0, dy: 0 },
    { style: visible ? 'rgba(120,134,190,0.55)' : 'rgba(110,120,165,0.35)', width: Math.max(1.4, size * 0.04), dx: -0.8, dy: -1.1 },
  ];
  for (const pass of passes) {
    ctx.strokeStyle = pass.style;
    ctx.lineWidth = pass.width;
    ctx.beginPath();
    for (const [x1, y1, x2, y2] of segs) {
      ctx.moveTo(x1 + pass.dx, y1 + pass.dy);
      ctx.lineTo(x2 + pass.dx, y2 + pass.dy);
    }
    ctx.stroke();
  }
  // Ink junction dots where walls meet, like a drawn chart corner.
  ctx.fillStyle = visible ? INK : '#3a4066';
  const corners = [
    [px, py, cell.walls.n || cell.walls.w],
    [px + size, py, cell.walls.n || cell.walls.e],
    [px, py + size, cell.walls.s || cell.walls.w],
    [px + size, py + size, cell.walls.s || cell.walls.e],
  ];
  for (const [cx, cy, on] of corners) {
    if (!on) continue;
    ctx.beginPath(); ctx.arc(cx, cy, Math.max(2.4, size * 0.075), 0, Math.PI * 2); ctx.fill();
  }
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
  // Offset the chip beside the door so a player standing at the gate
  // threshold never covers the label.
  const lx = vertical
    ? Math.min(mx + cell * 0.28, ctx.canvas.width - tw - 4)
    : Math.min(Math.max(mx - tw / 2, 4), ctx.canvas.width - tw - 4);
  const ly = vertical ? my - cell * 0.17 : my + cell * 0.52;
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
  // Drawn larger than one cell so the cartographer is the first thing
  // the eye finds, on parchment and against fog alike.
  s *= 1.28;
  ctx.save();
  // Lantern glow + bold double ring (dark under-stroke, cream top).
  const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, s * 0.95);
  glow.addColorStop(0, 'rgba(255,228,160,0.85)');
  glow.addColorStop(0.55, 'rgba(255,205,110,0.35)');
  glow.addColorStop(1, 'rgba(255,205,110,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(cx, cy, s * 0.95, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#2b2110'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(cx, cy, s * 0.46, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = '#fff3d6'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(cx, cy, s * 0.46, 0, Math.PI * 2); ctx.stroke();
  // Ground shadow.
  ctx.fillStyle = 'rgba(30,22,10,0.30)';
  ctx.beginPath(); ctx.ellipse(cx, cy + s * 0.4, s * 0.3, s * 0.09, 0, 0, Math.PI * 2); ctx.fill();
  // Cloak body with a teal scarf.
  ctx.fillStyle = '#b23a48';
  ctx.strokeStyle = '#5e1a24'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.3, cy + s * 0.4);
  ctx.quadraticCurveTo(cx - s * 0.28, cy - s * 0.02, cx, cy - s * 0.04);
  ctx.quadraticCurveTo(cx + s * 0.28, cy - s * 0.02, cx + s * 0.3, cy + s * 0.4);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#1f7a72';
  ctx.beginPath(); ctx.ellipse(cx, cy + s * 0.02, s * 0.19, s * 0.08, 0, 0, Math.PI * 2); ctx.fill();
  // Face + wide cartographer hat, brim high so the face reads clearly.
  ctx.fillStyle = '#f6cf9f';
  ctx.strokeStyle = '#8a5a2e'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(cx, cy - s * 0.13, s * 0.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#5d4326';
  ctx.beginPath(); ctx.ellipse(cx, cy - s * 0.29, s * 0.38, s * 0.11, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(cx, cy - s * 0.3, s * 0.2, Math.PI, 0); ctx.fill();
  ctx.fillStyle = '#f6c453';
  ctx.fillRect(cx - s * 0.2, cy - s * 0.33, s * 0.4, s * 0.06);
  ctx.fillStyle = '#2b2110';
  ctx.beginPath(); ctx.arc(cx - s * 0.08, cy - s * 0.16, s * 0.033, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(cx + s * 0.08, cy - s * 0.16, s * 0.033, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#8a5a2e'; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.arc(cx, cy - s * 0.1, s * 0.08, 0.25, Math.PI - 0.25); ctx.stroke();
  // Lantern in hand, bright core.
  const lx = cx + s * 0.3, ly = cy + s * 0.12;
  const lglow = ctx.createRadialGradient(lx, ly, 1, lx, ly, s * 0.34);
  lglow.addColorStop(0, 'rgba(255,236,180,0.95)');
  lglow.addColorStop(1, 'rgba(255,210,110,0)');
  ctx.fillStyle = lglow;
  ctx.beginPath(); ctx.arc(lx, ly, s * 0.34, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffd970';
  ctx.beginPath(); ctx.roundRect(lx - s * 0.1, ly - s * 0.14, s * 0.2, s * 0.28, 3); ctx.fill();
  ctx.strokeStyle = '#7a4d12'; ctx.lineWidth = 2.2; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(lx, ly - s * 0.14); ctx.lineTo(lx, ly - s * 0.22); ctx.stroke();
  ctx.restore();
}

function drawWarden(ctx, cx, cy, s, alert) {
  s *= 1.22;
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
  const pool = ctx.createRadialGradient(pcx, pcy, cell * 0.4, pcx, pcy, cell * 4.3);
  pool.addColorStop(0, 'rgba(255,222,152,0.36)');
  pool.addColorStop(0.65, 'rgba(255,210,130,0.14)');
  pool.addColorStop(1, 'rgba(255,210,130,0)');
  ctx.fillStyle = pool;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  for (const c of level.cells)
    drawWalls(ctx, state, c, c.x, c.y, ox + c.x * cell, oy + c.y * cell, cell);
  // Fog falloff: a soft radial veil so the lit radius melts into memory
  // and then into fog, instead of ending on a hard cell boundary. Drawn
  // over floors/walls only — exit beacon, gates and actors stay crisp.
  const veil = ctx.createRadialGradient(pcx, pcy, cell * 2.1, pcx, pcy, cell * 6.4);
  veil.addColorStop(0, 'rgba(13,18,48,0)');
  veil.addColorStop(0.55, 'rgba(13,18,48,0.13)');
  veil.addColorStop(1, 'rgba(10,14,40,0.32)');
  ctx.fillStyle = veil;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  // Drifting fog banks over the unexplored half, for depth. Purely
  // decorative ellipses — they carry no maze geometry.
  ctx.save();
  for (let i = 0; i < 26; i++) {
    const fx = hash2(i * 31, 7) * ctx.canvas.width;
    const fy = hash2(11, i * 37) * ctx.canvas.height;
    const gx = Math.floor((fx - ox) / cell), gy = Math.floor((fy - oy) / cell);
    if (state.explored.has(keyOf(gx, gy))) continue;
    ctx.fillStyle = `rgba(104,126,205,${0.02 + hash2(i, 3) * 0.03})`;
    ctx.beginPath();
    ctx.ellipse(fx, fy, cell * (1.1 + hash2(i, 5) * 1.6), cell * (0.32 + hash2(i, 9) * 0.3),
      (hash2(i, 13) - 0.5) * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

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
