'use strict';
/* ============================================================
   TURKEY ESCAPE — Thanksgiving Run
   A fully offline 2D chase game in vanilla JS + canvas.
   Dodge the farmer, the ovens and the carving knives.
   Reach the forest gate on the right to escape!
   ============================================================ */

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = canvas.width;   // 960
const H = canvas.height;  // 600

// Play area (below the HUD bar)
const PLAY = { left: 18, top: 66, right: W - 18, bottom: H - 18 };

// Escape gate in the right-hand fence
const GATE = { cy: 320, h: 128 }; // opening centred at y=320, 128 tall
const GATE_X = W - 46;            // cross this x inside the gate to win

// ------------------------------------------------------------
// Input
// ------------------------------------------------------------
const keys = {};
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  keys[k] = true;

  if (k === 'enter' || k === ' ') {
    if (mode === 'title') startRun();
    else if (mode === 'over') startRun();
  }
  if (k === 'r' && mode === 'over') startRun();
  if ((k === 'p' || k === 'escape')) {
    if (mode === 'playing') mode = 'paused';
    else if (mode === 'paused') mode = 'playing';
  }
});
window.addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });
canvas.addEventListener('mousedown', () => {
  if (mode === 'title' || mode === 'over') startRun();
});

// ------------------------------------------------------------
// Game state
// ------------------------------------------------------------
let mode = 'title'; // 'title' | 'playing' | 'paused' | 'over'
let won = false;
let caughtBy = '';
let time = 0;          // seconds survived this run
let score = 0;
let cornEaten = 0;
let bestProgress = 0;  // furthest x reached (0..1)
let knifeTimer = 0;    // spawns extra knives over time
let cornTimer = 0;
let shake = 0;
let elapsedGlobal = 0; // for ambient animation

const player = { x: 90, y: 330, r: 16, speed: 232, boostT: 0, face: 1, run: 0, moving: false };
const farmer = { x: 34, y: 330, r: 17, speed: 148, lungeT: 0, lungeCD: 2.5, run: 0, stuckT: 0, drift: 1 };

// Fixed obstacles ------------------------------------------------
// Ovens are deadly to touch. Hay bales are solid for everyone.
const ovens = [
  { x: 292, y: 168, w: 56, h: 48 },
  { x: 548, y: 392, w: 56, h: 48 },
  { x: 706, y: 150, w: 56, h: 48 }
];
const bales = [
  { x: 186, y: 322, w: 66, h: 42 },
  { x: 420, y: 116, w: 66, h: 42 },
  { x: 628, y: 268, w: 66, h: 42 },
  { x: 452, y: 470, w: 66, h: 42 },
  { x: 806, y: 436, w: 58, h: 38 }
];
// Right fence segments (solid) — gap between them is the gate.
function fenceRects() {
  const topH = (GATE.cy - GATE.h / 2) - PLAY.top;
  const botY = GATE.cy + GATE.h / 2;
  return [
    { x: GATE_X - 4, y: PLAY.top, w: 14, h: topH },
    { x: GATE_X - 4, y: botY, w: 14, h: PLAY.bottom - botY }
  ];
}

// Moving hazards: carving knives patrolling on sine paths.
let knives = [];
function makeKnife(axis, cx, cy, range, speed, phase) {
  return { axis, cx, cy, range, speed, phase, x: cx, y: cy, r: 13, ang: 0 };
}

// Pickups + particles
let corns = [];
let particles = [];
let leaves = [];

function rand(a, b) { return a + Math.random() * (b - a); }
function dist(ax, ay, bx, by) { const dx = ax - bx, dy = ay - by; return Math.sqrt(dx * dx + dy * dy); }
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

function pointInRect(x, y, r) { return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; }
function circleRectHit(cx, cy, cr, r) {
  const nx = clamp(cx, r.x, r.x + r.w), ny = clamp(cy, r.y, r.y + r.h);
  return dist(cx, cy, nx, ny) < cr;
}
// Push a circle out of a rect; returns true if a push happened.
function resolveCircleRect(p, r) {
  const nx = clamp(p.x, r.x, r.x + r.w), ny = clamp(p.y, r.y, r.y + r.h);
  const d = dist(p.x, p.y, nx, ny);
  if (d >= p.r) return false;
  if (d === 0) { p.x = r.x - p.r; return true; }
  const push = (p.r - d) / d;
  p.x += (p.x - nx) * push;
  p.y += (p.y - ny) * push;
  return true;
}

function freeSpot(minPlayerDist) {
  for (let tries = 0; tries < 40; tries++) {
    const x = rand(PLAY.left + 40, PLAY.right - 60);
    const y = rand(PLAY.top + 36, PLAY.bottom - 36);
    if (dist(x, y, player.x, player.y) < minPlayerDist) continue;
    let bad = false;
    for (const o of ovens) if (pointInRect(x, y, { x: o.x - 14, y: o.y - 14, w: o.w + 28, h: o.h + 28 })) bad = true;
    for (const b of bales) if (pointInRect(x, y, { x: b.x - 10, y: b.y - 10, w: b.w + 20, h: b.h + 20 })) bad = true;
    if (!bad) return { x, y };
  }
  return { x: rand(120, 400), y: rand(120, 480) };
}

function spawnCorn() {
  const s = freeSpot(70);
  corns.push({ x: s.x, y: s.y, r: 10, bob: rand(0, 6.28) });
}

function burst(x, y, n, colors, spd) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2), v = rand(spd * 0.3, spd);
    particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30,
      life: rand(0.4, 0.9), t: 0, size: rand(2, 5),
      color: colors[Math.floor(Math.random() * colors.length)]
    });
  }
}

function resetWorld() {
  time = 0; score = 0; cornEaten = 0; bestProgress = 0;
  knifeTimer = 0; cornTimer = 0; shake = 0;
  won = false; caughtBy = '';
  player.x = 90; player.y = 330; player.boostT = 0; player.face = 1; player.run = 0;
  farmer.x = 34; farmer.y = 330; farmer.speed = 148;
  farmer.lungeT = 0; farmer.lungeCD = 2.5; farmer.stuckT = 0;
  knives = [
    makeKnife('x', 372, 252, 92, 1.05, 0),
    makeKnife('y', 596, 316, 78, 1.25, 2.1),
    makeKnife('x', 748, 118, 66, 0.9, 4.0)
  ];
  corns = [];
  for (let i = 0; i < 3; i++) spawnCorn();
  particles = [];
  leaves = [];
  for (let i = 0; i < 26; i++) {
    leaves.push({ x: rand(0, W), y: rand(0, H), s: rand(3, 7), ph: rand(0, 6.28), sp: rand(6, 18) });
  }
}

function startRun() {
  resetWorld();
  mode = 'playing';
}

function endRun(didWin, reason) {
  won = didWin;
  caughtBy = reason || '';
  if (didWin) {
    const timeBonus = Math.max(100, 1000 - Math.floor(time) * 12);
    score += timeBonus;
    burst(player.x, player.y, 42, ['#ffd94d', '#ff9d2e', '#7ec850', '#fff3c4'], 190);
  } else {
    score += Math.floor(bestProgress * 300);
    burst(player.x, player.y, 30, ['#a5672a', '#c98d45', '#8a4f1d', '#e8dcc3'], 150);
    shake = 0.35;
  }
  mode = 'over';
}

// ------------------------------------------------------------
// Update
// ------------------------------------------------------------
function update(dt) {
  elapsedGlobal += dt;

  // Ambient leaves always drift.
  for (const l of leaves) {
    l.y += l.sp * dt;
    l.x += Math.sin(elapsedGlobal * 0.9 + l.ph) * 9 * dt;
    if (l.y > H + 8) { l.y = -8; l.x = rand(0, W); }
  }
  // Particles always animate.
  for (const p of particles) {
    p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 260 * dt;
  }
  particles = particles.filter(p => p.t < p.life);
  if (shake > 0) shake = Math.max(0, shake - dt);

  if (mode !== 'playing') return;

  time += dt;
  score += dt * 2; // survival drip

  // --- difficulty ramp ---
  farmer.speed = Math.min(272, 148 + time * 2.6);
  knifeTimer += dt;
  if (knifeTimer > 12 && knives.length < 7) {
    knifeTimer = 0;
    const s = freeSpot(170);
    knives.push(makeKnife(Math.random() < 0.5 ? 'x' : 'y', s.x, s.y,
      rand(55, 95), rand(0.9, 1.5), rand(0, 6.28)));
  }
  cornTimer += dt;
  if (cornTimer > 4 && corns.length < 3) { cornTimer = 0; spawnCorn(); }

  // --- player movement ---
  let mx = 0, my = 0;
  if (keys['arrowleft'] || keys['a']) mx -= 1;
  if (keys['arrowright'] || keys['d']) mx += 1;
  if (keys['arrowup'] || keys['w']) my -= 1;
  if (keys['arrowdown'] || keys['s']) my += 1;
  const mlen = Math.sqrt(mx * mx + my * my);
  player.moving = mlen > 0;
  if (player.boostT > 0) player.boostT -= dt;
  const pSpeed = player.speed * (player.boostT > 0 ? 1.35 : 1);
  if (mlen > 0) {
    mx /= mlen; my /= mlen;
    player.x += mx * pSpeed * dt;
    player.y += my * pSpeed * dt;
    if (mx !== 0) player.face = mx > 0 ? 1 : -1;
    player.run += dt * 11;
  }
  player.x = clamp(player.x, PLAY.left + player.r, PLAY.right - player.r);
  player.y = clamp(player.y, PLAY.top + player.r, PLAY.bottom - player.r);
  for (const b of bales) resolveCircleRect(player, b);
  for (const f of fenceRects()) resolveCircleRect(player, f);

  bestProgress = Math.max(bestProgress, clamp((player.x - PLAY.left) / (GATE_X - PLAY.left), 0, 1));

  // --- escape check ---
  if (player.x >= GATE_X - 6 && Math.abs(player.y - GATE.cy) <= GATE.h / 2) {
    endRun(true);
    return;
  }

  // --- ovens are deadly ---
  for (const o of ovens) {
    if (circleRectHit(player.x, player.y, player.r - 3, o)) {
      endRun(false, 'oven');
      return;
    }
  }

  // --- corn pickups ---
  for (let i = corns.length - 1; i >= 0; i--) {
    const c = corns[i];
    if (dist(player.x, player.y, c.x, c.y) < player.r + c.r) {
      corns.splice(i, 1);
      cornEaten++;
      score += 50;
      player.boostT = 0.9;
      burst(c.x, c.y, 10, ['#ffd94d', '#ffb52e', '#fff3c4'], 90);
    }
  }

  // --- knives ---
  for (const k of knives) {
    const t = elapsedGlobal * k.speed + k.phase;
    if (k.axis === 'x') { k.x = k.cx + Math.sin(t) * k.range; k.y = k.cy; k.ang = Math.cos(t) >= 0 ? 0.5 : -2.2; }
    else { k.y = k.cy + Math.sin(t) * k.range; k.x = k.cx; k.ang = Math.cos(t) >= 0 ? 1.6 : -1.4; }
    if (dist(player.x, player.y, k.x, k.y) < player.r + k.r - 4) {
      endRun(false, 'knife');
      return;
    }
  }

  // --- farmer AI: seek the turkey, slide around obstacles ---
  farmer.lungeCD -= dt;
  farmer.lungeT -= dt;
  const fdx = player.x - farmer.x, fdy = player.y - farmer.y;
  const fd = Math.sqrt(fdx * fdx + fdy * fdy) || 1;
  if (fd < 95 && farmer.lungeCD <= 0) { farmer.lungeT = 0.38; farmer.lungeCD = 3.0; }
  const fSpeed = farmer.speed * (farmer.lungeT > 0 ? 1.45 : 1);
  let fvx = (fdx / fd) * fSpeed, fvy = (fdy / fd) * fSpeed;
  // Drift sideways when stuck against an obstacle so he works around it.
  if (farmer.stuckT > 0.25) {
    fvx += (-fdy / fd) * fSpeed * 0.8 * farmer.drift;
    fvy += (fdx / fd) * fSpeed * 0.8 * farmer.drift;
  }
  const oldX = farmer.x, oldY = farmer.y;
  farmer.x += fvx * dt;
  farmer.y += fvy * dt;
  farmer.x = clamp(farmer.x, PLAY.left + farmer.r, PLAY.right - farmer.r);
  farmer.y = clamp(farmer.y, PLAY.top + farmer.r, PLAY.bottom - farmer.r);
  let hitSomething = false;
  for (const b of bales) if (resolveCircleRect(farmer, b)) hitSomething = true;
  for (const o of ovens) if (resolveCircleRect(farmer, o)) hitSomething = true;
  for (const f of fenceRects()) if (resolveCircleRect(farmer, f)) hitSomething = true;
  const moved = dist(farmer.x, farmer.y, oldX, oldY);
  if (hitSomething && moved < fSpeed * dt * 0.35) {
    farmer.stuckT += dt;
    if (farmer.stuckT > 0.9) { farmer.drift *= -1; farmer.stuckT = 0.3; }
  } else {
    farmer.stuckT = Math.max(0, farmer.stuckT - dt * 2);
  }
  farmer.run += dt * (fSpeed / 22);

  // --- caught? ---
  if (fd < player.r + farmer.r - 5) {
    endRun(false, 'farmer');
    return;
  }
}

// ------------------------------------------------------------
// Drawing
// ------------------------------------------------------------
function drawBackground() {
  const g = ctx.createLinearGradient(0, PLAY.top, 0, H);
  g.addColorStop(0, '#86a845');
  g.addColorStop(1, '#6d8f36');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // Mowed stripes
  ctx.fillStyle = 'rgba(255,255,255,0.045)';
  for (let i = 0; i < 8; i++) if (i % 2 === 0) ctx.fillRect(i * 120, PLAY.top, 120, H - PLAY.top);

  // Dirt path to the gate
  ctx.fillStyle = 'rgba(160, 116, 62, 0.35)';
  ctx.beginPath();
  ctx.ellipse(W / 2, GATE.cy, W / 2 - 30, 46, 0, 0, Math.PI * 2);
  ctx.fill();

  // Forest strip beyond the gate (right edge)
  const fg = ctx.createLinearGradient(GATE_X + 10, 0, W, 0);
  fg.addColorStop(0, '#2e5d23');
  fg.addColorStop(1, '#1d4015');
  ctx.fillStyle = fg;
  ctx.fillRect(GATE_X + 10, PLAY.top, W - GATE_X - 10, PLAY.bottom - PLAY.top);
  ctx.fillStyle = '#3f7a2e';
  for (let i = 0; i < 6; i++) {
    const tx = GATE_X + 22 + (i % 2) * 12, ty = PLAY.top + 44 + i * 74;
    ctx.beginPath();
    ctx.moveTo(tx, ty - 26); ctx.lineTo(tx + 13, ty + 8); ctx.lineTo(tx - 13, ty + 8);
    ctx.closePath(); ctx.fill();
  }

  // Fences: top / bottom / left
  ctx.fillStyle = '#8a5a28';
  ctx.fillRect(PLAY.left - 8, PLAY.top - 8, PLAY.right - PLAY.left + 16, 7);
  ctx.fillRect(PLAY.left - 8, PLAY.bottom + 1, PLAY.right - PLAY.left + 16, 7);
  ctx.fillRect(PLAY.left - 8, PLAY.top - 8, 7, PLAY.bottom - PLAY.top + 16);
  // Right fence segments with the gate gap
  for (const f of fenceRects()) {
    ctx.fillStyle = '#8a5a28';
    ctx.fillRect(f.x, f.y, f.w, f.h);
    ctx.fillStyle = '#a06a30';
    for (let y = f.y + 8; y < f.y + f.h - 4; y += 26) ctx.fillRect(f.x - 2, y, f.w + 4, 6);
  }
  // Gate posts + sign
  ctx.fillStyle = '#6e451c';
  ctx.fillRect(GATE_X - 8, GATE.cy - GATE.h / 2 - 10, 12, 14);
  ctx.fillRect(GATE_X - 8, GATE.cy + GATE.h / 2 - 4, 12, 14);
  ctx.fillStyle = '#ffd94d';
  ctx.font = 'bold 12px Verdana, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('FREEDOM →', GATE_X - 22, GATE.cy - GATE.h / 2 - 16);

  // Falling leaves
  for (const l of leaves) {
    ctx.save();
    ctx.translate(l.x, l.y);
    ctx.rotate(Math.sin(elapsedGlobal + l.ph) * 0.9);
    ctx.fillStyle = ['#d98a2b', '#b85c1e', '#e0b13c'][Math.floor(l.s) % 3];
    ctx.beginPath();
    ctx.ellipse(0, 0, l.s, l.s * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawCorn(c) {
  const bob = Math.sin(elapsedGlobal * 3 + c.bob) * 2.5;
  ctx.save();
  ctx.translate(c.x, c.y + bob);
  ctx.rotate(-0.5);
  ctx.fillStyle = '#ffd94d';
  ctx.beginPath(); ctx.ellipse(0, 0, 6, 11, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#d9a51f';
  ctx.lineWidth = 1;
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath(); ctx.moveTo(-6, i * 4); ctx.lineTo(6, i * 4); ctx.stroke();
  }
  ctx.fillStyle = '#5f9e35';
  ctx.beginPath(); ctx.ellipse(-5, 9, 4, 7, 0.6, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(5, 9, 4, 7, -0.6, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawOven(o) {
  ctx.save();
  ctx.translate(o.x, o.y);
  // Glow
  const flick = 0.75 + Math.sin(elapsedGlobal * 9 + o.x) * 0.25;
  const glow = ctx.createRadialGradient(o.w / 2, o.h / 2, 6, o.w / 2, o.h / 2, 52);
  glow.addColorStop(0, 'rgba(255,120,20,' + (0.35 * flick) + ')');
  glow.addColorStop(1, 'rgba(255,120,20,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(-26, -26, o.w + 52, o.h + 52);
  // Body
  ctx.fillStyle = '#3c3f45';
  ctx.fillRect(0, 0, o.w, o.h);
  ctx.fillStyle = '#2b2d31';
  ctx.fillRect(0, 0, o.w, 9);
  ctx.fillStyle = '#565b63';
  ctx.fillRect(o.w / 2 - 5, -10, 10, 10); // chimney
  // Door + fire window
  ctx.fillStyle = '#191a1c';
  ctx.fillRect(9, 14, o.w - 18, o.h - 22);
  const fire = ctx.createLinearGradient(0, 16, 0, o.h - 6);
  fire.addColorStop(0, '#ffcf3d');
  fire.addColorStop(0.6, '#ff7b1c');
  fire.addColorStop(1, '#d63c08');
  ctx.fillStyle = fire;
  const fh = (o.h - 30) * flick;
  ctx.fillRect(13, o.h - 10 - fh, o.w - 26, fh);
  ctx.fillStyle = '#c8ccd2';
  ctx.beginPath(); ctx.arc(o.w - 11, 20, 2.6, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawBale(b) {
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.fillStyle = '#dcb84e';
  ctx.beginPath();
  ctx.roundRect(0, 0, b.w, b.h, 12);
  ctx.fill();
  ctx.strokeStyle = '#b8932f';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(3, 3, b.w - 6, b.h - 6, 9); ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(b.w / 2, b.h / 2, b.w * 0.22, b.h * 0.26, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawKnife(k) {
  ctx.save();
  ctx.translate(k.x, k.y);
  ctx.rotate(k.ang + Math.sin(elapsedGlobal * 6 + k.phase) * 0.18);
  ctx.shadowColor = 'rgba(0,0,0,0.3)';
  ctx.shadowBlur = 5;
  // Blade
  ctx.fillStyle = '#e8ecf1';
  ctx.beginPath();
  ctx.moveTo(-4, -3);
  ctx.lineTo(26, -3);
  ctx.quadraticCurveTo(34, 0, 26, 4);
  ctx.lineTo(-4, 4);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#b9c0c9';
  ctx.fillRect(-4, 1.5, 30, 2);
  // Handle
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#7a4a21';
  ctx.fillRect(-16, -3.5, 12, 7);
  ctx.fillStyle = '#5b3413';
  ctx.fillRect(-16, -3.5, 3, 7);
  ctx.restore();
  // Danger ring
  ctx.strokeStyle = 'rgba(230,40,40,0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(k.x, k.y, k.r + 4, 0, Math.PI * 2); ctx.stroke();
}

function drawTurkey(x, y, scale, runPhase, face) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(face * scale, scale);
  const bob = Math.sin(runPhase * 2) * 1.6;
  ctx.translate(0, bob);
  // Legs
  ctx.strokeStyle = '#e08a1e';
  ctx.lineWidth = 2.4;
  const l1 = Math.sin(runPhase) * 6, l2 = Math.sin(runPhase + Math.PI) * 6;
  ctx.beginPath(); ctx.moveTo(-3, 10); ctx.lineTo(-3 + l1, 19); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(4, 10); ctx.lineTo(4 + l2, 19); ctx.stroke();
  // Tail feathers
  const featherCols = ['#b85c1e', '#d98a2b', '#8a4f1d', '#e0b13c', '#a03d12'];
  for (let i = 0; i < 5; i++) {
    const a = -0.9 + i * 0.45;
    ctx.save();
    ctx.translate(-13, -4);
    ctx.rotate(a);
    ctx.fillStyle = featherCols[i];
    ctx.beginPath(); ctx.ellipse(-11, 0, 12, 4.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  // Body
  ctx.fillStyle = '#8a5a24';
  ctx.beginPath(); ctx.ellipse(0, 0, 17, 12.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#a06c2e';
  ctx.beginPath(); ctx.ellipse(2, 2, 12, 8.5, 0, 0, Math.PI * 2); ctx.fill();
  // Wing
  ctx.fillStyle = '#6e451c';
  ctx.beginPath(); ctx.ellipse(-1, 1, 8.5, 5.5, -0.35, 0, Math.PI * 2); ctx.fill();
  // Neck + head
  ctx.fillStyle = '#96622a';
  ctx.beginPath(); ctx.ellipse(13, -6, 6.5, 8, 0.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#a8743a';
  ctx.beginPath(); ctx.arc(18, -12, 6.4, 0, Math.PI * 2); ctx.fill();
  // Wattle + snood
  ctx.fillStyle = '#d2342c';
  ctx.beginPath(); ctx.ellipse(20, -6, 2.6, 4.4, 0.2, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(23, -13, 3.4, 1.8, 0.7, 0, Math.PI * 2); ctx.fill();
  // Beak
  ctx.fillStyle = '#f2a81d';
  ctx.beginPath();
  ctx.moveTo(23, -13); ctx.lineTo(30, -11); ctx.lineTo(23, -9);
  ctx.closePath(); ctx.fill();
  // Eye
  ctx.fillStyle = '#14100c';
  ctx.beginPath(); ctx.arc(19.5, -13.5, 1.5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawFarmer(x, y, runPhase) {
  ctx.save();
  ctx.translate(x, y);
  const bob = Math.abs(Math.sin(runPhase)) * -2;
  ctx.translate(0, bob);
  // Legs (overalls)
  ctx.strokeStyle = '#2c4a7c';
  ctx.lineWidth = 5;
  const l1 = Math.sin(runPhase) * 7, l2 = Math.sin(runPhase + Math.PI) * 7;
  ctx.beginPath(); ctx.moveTo(-4, 8); ctx.lineTo(-4 + l1, 19); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(4, 8); ctx.lineTo(4 + l2, 19); ctx.stroke();
  // Boots
  ctx.fillStyle = '#4a2f16';
  ctx.fillRect(-7 + l1, 17, 7, 4);
  ctx.fillRect(1 + l2, 17, 7, 4);
  // Body: shirt + overalls
  ctx.fillStyle = '#b03a2e';
  ctx.fillRect(-11, -12, 22, 15);
  ctx.fillStyle = '#2c4a7c';
  ctx.fillRect(-9, -4, 18, 13);
  ctx.fillRect(-9, -12, 4.5, 9);
  ctx.fillRect(4.5, -12, 4.5, 9);
  // Arms swinging (one reaching forward with a fork)
  ctx.strokeStyle = '#b03a2e';
  ctx.lineWidth = 4.5;
  const a1 = Math.sin(runPhase + Math.PI) * 6;
  ctx.beginPath(); ctx.moveTo(-10, -9); ctx.lineTo(-14, 2 + a1 * 0.4); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(10, -9); ctx.lineTo(16, 0 - a1 * 0.4); ctx.stroke();
  // Carving fork in front hand
  ctx.strokeStyle = '#c8ccd2';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(16, 0 - a1 * 0.4); ctx.lineTo(24, -3 - a1 * 0.4); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(24, -3 - a1 * 0.4); ctx.lineTo(27, -6 - a1 * 0.4); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(24, -3 - a1 * 0.4); ctx.lineTo(28, -1 - a1 * 0.4); ctx.stroke();
  // Head
  ctx.fillStyle = '#eec39a';
  ctx.beginPath(); ctx.arc(0, -20, 8, 0, Math.PI * 2); ctx.fill();
  // Determined eyebrows
  ctx.strokeStyle = '#4a2f16';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(-5.5, -23); ctx.lineTo(-1.5, -21.4); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(5.5, -23); ctx.lineTo(1.5, -21.4); ctx.stroke();
  // Straw hat
  ctx.fillStyle = '#e8c95a';
  ctx.beginPath(); ctx.ellipse(0, -26, 13, 3.6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillRect(-6.5, -32, 13, 6.5);
  ctx.fillStyle = '#c9a83c';
  ctx.fillRect(-6.5, -27.5, 13, 2);
  ctx.restore();
}

function drawParticles() {
  for (const p of particles) {
    ctx.globalAlpha = 1 - (p.t / p.life);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;
}

function drawHUD() {
  // Bar
  ctx.fillStyle = '#2e1a08';
  ctx.fillRect(0, 0, W, 52);
  ctx.fillStyle = '#5b3a1a';
  ctx.fillRect(0, 52, W, 3);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd94d';
  ctx.font = 'bold 17px Verdana, sans-serif';
  ctx.fillText('SCORE ' + Math.floor(score), 16, 33);

  ctx.fillStyle = '#f3e2c7';
  ctx.font = 'bold 15px Verdana, sans-serif';
  ctx.fillText('⏱ ' + time.toFixed(1) + 's', 190, 33);
  ctx.fillText('🌽 ' + cornEaten, 300, 33);

  // Farmer heat meter
  const heat = clamp((farmer.speed - 148) / (272 - 148), 0, 1);
  ctx.fillStyle = '#f3e2c7';
  ctx.fillText('FARMER SPEED', 386, 33);
  ctx.fillStyle = '#4a2c10';
  ctx.fillRect(520, 20, 120, 13);
  ctx.fillStyle = heat > 0.75 ? '#e03a1e' : (heat > 0.4 ? '#ff8b2e' : '#ffd94d');
  ctx.fillRect(522, 22, 116 * heat, 9);

  // Freedom progress
  ctx.fillStyle = '#f3e2c7';
  ctx.fillText('FREEDOM', 676, 33);
  ctx.fillStyle = '#4a2c10';
  ctx.fillRect(772, 20, 170, 13);
  ctx.fillStyle = '#7ec850';
  ctx.fillRect(774, 22, 166 * bestProgress, 9);
  ctx.fillStyle = '#2e5d23';
  ctx.font = 'bold 10px Verdana, sans-serif';
  ctx.fillText('🌲', 922, 31);
}

function panel(title, titleColor, lines, footer) {
  ctx.fillStyle = 'rgba(24, 12, 2, 0.78)';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#3a2410';
  ctx.strokeStyle = '#c98d45';
  ctx.lineWidth = 3;
  const pw = 620, ph = 340, px = (W - pw) / 2, py = (H - ph) / 2;
  ctx.beginPath(); ctx.roundRect(px, py, pw, ph, 16); ctx.fill(); ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = titleColor;
  ctx.font = 'bold 46px Georgia, serif';
  ctx.fillText(title, W / 2, py + 74);
  ctx.font = '16px Verdana, sans-serif';
  ctx.fillStyle = '#f3e2c7';
  lines.forEach((ln, i) => ctx.fillText(ln, W / 2, py + 122 + i * 27));
  ctx.fillStyle = '#ffd94d';
  ctx.font = 'bold 17px Verdana, sans-serif';
  ctx.fillText(footer, W / 2, py + ph - 28);
}

function draw() {
  ctx.save();
  if (shake > 0) ctx.translate(rand(-1, 1) * shake * 14, rand(-1, 1) * shake * 14);

  drawBackground();
  for (const c of corns) drawCorn(c);
  for (const b of bales) drawBale(b);
  for (const o of ovens) drawOven(o);
  for (const k of knives) drawKnife(k);
  drawFarmer(farmer.x, farmer.y, farmer.run);
  drawTurkey(player.x, player.y, 1, player.run, player.face);
  drawParticles();
  drawHUD();

  if (mode === 'title') {
    panel('🦃 TURKEY ESCAPE', '#ffd94d', [
      'Thanksgiving is coming — and YOU are the main course!',
      'Outrun the farmer, dodge the ovens and flying carving knives,',
      'grab corn for points and a speed burst,',
      'and slip through the gate into the forest to win.',
      '',
      'Move: Arrow Keys / WASD      Pause: P'
    ], 'Press ENTER or click to start running!');
    drawTurkey(W / 2, 168, 2.1, elapsedGlobal * 6, 1);
  } else if (mode === 'paused') {
    panel('PAUSED', '#f3e2c7', ['The farmer is catching his breath too…'], 'Press P to keep running');
  } else if (mode === 'over') {
    if (won) {
      panel('🎉 YOU ESCAPED!', '#7ec850', [
        'The turkey vanishes into the forest, free at last!',
        '',
        'Time: ' + time.toFixed(1) + 's      Corn eaten: ' + cornEaten,
        'Final score: ' + Math.floor(score)
      ], 'Press ENTER or R to play again');
    } else {
      const reasonText = caughtBy === 'oven' ? 'You hopped straight into the oven!'
        : caughtBy === 'knife' ? 'A carving knife got you!'
        : 'The farmer caught you!';
      panel('🍗 CAUGHT!', '#e05a3a', [
        reasonText,
        'Dinner is served… better luck next year, turkey.',
        '',
        'Survived: ' + time.toFixed(1) + 's      Corn eaten: ' + cornEaten,
        'Final score: ' + Math.floor(score)
      ], 'Press ENTER or R to try again');
    }
  }
  ctx.restore();
}

// ------------------------------------------------------------
// Main loop
// ------------------------------------------------------------
resetWorld();
let lastTs = 0;
function frame(ts) {
  const dt = Math.min(0.033, (ts - lastTs) / 1000 || 0);
  lastTs = ts;
  update(dt);
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
