// ECHO ORDERS — canvas renderer + input. Logic lives in logic.js.
import {
  W, H, MISSIONS, createState, terrainAt, unitAt, byId, alive, reachable,
  pathTo, attackTiles, forecast, doAttack, doAbility, runEnemyPhase,
  resolveEchoes, scheduleEcho, turnOrder, effRange, key,
} from './logic.js';

const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
const params = new URLSearchParams(location.search);
const seed = parseInt(params.get('seed') || '1', 10) || 1;
const shot = params.get('shot') || '';

const BX = 34, BY = 118, T = 74;               // board origin + tile size
const PX = 726, PW = 520;                      // right panel
const tileX = x => BX + x * T, tileY = y => BY + y * T;

let state, selectedId = null, hover = null, cursor = { x: 0, y: 3 };
let mode = 'move';                             // 'move' | 'ability'
let undoInfo = null, floaters = [], shake = 0, helpOpen = false;
let muted = false, audio = null, busy = false, unlocked = 0, gestured = false;
let banner = '', bannerUntil = 0;

function beep(freq, dur = 0.09, type = 'square', vol = 0.05) {
  if (muted || !gestured) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + dur);
    o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + dur);
  } catch (e) { /* audio is optional */ }
}

function newGame(mission) {
  state = createState(mission, seed);
  selectedId = alive(state, 'hero')[1]?.id ?? null;
  hover = null; mode = 'move'; undoInfo = null; floaters = []; busy = false;
  banner = MISSIONS[mission].name; bannerUntil = performance.now() + 1600;
}

function addFloaters(events) {
  for (const e of events) {
    if (e.type === 'damage') floaters.push({ x: e.x, y: e.y, text: '-' + e.dmg, color: '#fff', big: e.cause.includes('echo'), t0: performance.now() });
    if (e.type === 'heal') floaters.push({ x: e.x, y: e.y, text: '+' + e.dmg, color: '#7dff6a', big: false, t0: performance.now() });
    if (e.type === 'echo-strike') { floaters.push({ x: e.x, y: e.y, text: 'ECHO -' + e.dmg, color: e.side === 'hero' ? '#39d5ff' : '#ff2e88', big: true, t0: performance.now() }); shake = 7; beep(160, 0.18, 'sawtooth', 0.07); }
    if (e.type === 'death') floaters.push({ x: e.x, y: e.y, text: 'ERASED', color: '#ffd23f', big: true, dy: 38, t0: performance.now() });
    if (e.type === 'attack') beep(520, 0.07);
    if (e.type === 'telegraph') beep(220, 0.25, 'sawtooth', 0.06);
  }
}

// ---------- deterministic screenshot states ----------
function presetShot(name) {
  if (name === 'start') {
    newGame(0);
    const [lancer, archer, warden, chronist] = alive(state, 'hero');
    const foes = alive(state, 'foe');
    lancer.x = 4; lancer.y = 3; archer.x = 3; archer.y = 2;
    warden.x = 3; warden.y = 5; chronist.x = 2; chronist.y = 4;
    foes[0].x = 5; foes[0].y = 3; foes[0].hp = 9;
    foes[1].x = 6; foes[1].y = 5; foes[2].x = 7; foes[2].y = 2; foes[3].x = 5; foes[3].y = 4;
    scheduleEcho(state, archer, 5, 3, 7);
    scheduleEcho(state, lancer, 5, 4, 9);
    scheduleEcho(state, foes[2], 3, 2, 5);
    scheduleEcho(state, foes[0], 4, 3, 6);
    state.round = 3; state.score = 300; state.kills = 2;
    selectedId = archer.id; hover = { x: 5, y: 3 }; cursor = { x: 5, y: 3 };
    state.log.push('ARCHER strikes (5,3) for 7. Echo armed: -7 next turn.');
    banner = '';
  } else if (name === 'play') {
    newGame(1);
    const [lancer, archer, warden, chronist] = alive(state, 'hero');
    lancer.x = 3; lancer.y = 3; archer.x = 2; archer.y = 2;
    warden.x = 2; warden.y = 5; chronist.x = 1; chronist.y = 4;
    scheduleEcho(state, archer, 6, 2, 7);
    scheduleEcho(state, alive(state, 'foe')[1], 2, 2, 5);
    state.round = 2; state.score = 150;
    selectedId = lancer.id; hover = { x: 4, y: 2 }; cursor = { x: 4, y: 2 };
    banner = '';
  } else if (name === 'echo') {
    newGame(0);
    const [lancer, archer, warden, chronist] = alive(state, 'hero');
    const foes = alive(state, 'foe');
    lancer.x = 4; lancer.y = 4; archer.x = 3; archer.y = 2;
    warden.x = 3; warden.y = 5; chronist.x = 2; chronist.y = 3;
    foes[0].x = 6; foes[0].y = 3; foes[0].hp = 7;
    foes[1].x = 6; foes[1].y = 5; foes[2].x = 7; foes[2].y = 2; foes[3].x = 5; foes[3].y = 4; foes[3].hp = 9;
    scheduleEcho(state, archer, 6, 3, 7);
    scheduleEcho(state, lancer, 5, 4, 9);
    state.round = 4; state.score = 450; state.kills = 2;
    const events = resolveEchoes(state, 'hero');
    addFloaters(events);
    for (const f of floaters) f.t0 = performance.now() - 60;
    scheduleEcho(state, foes[2], 3, 2, 5);
    selectedId = archer.id; hover = { x: 3, y: 2 }; cursor = { x: 3, y: 2 };
    banner = '';
  } else if (name === 'boss') {
    newGame(2);
    const [lancer, archer, warden, chronist] = alive(state, 'hero');
    lancer.x = 4; lancer.y = 3; archer.x = 5; archer.y = 2;
    warden.x = 4; warden.y = 5; chronist.x = 2; chronist.y = 4;
    const boss = alive(state, 'foe').find(u => u.kind === 'boss');
    boss.hp = 41;
    state.telegraphs.push({ x: 4, y: 4, dmg: 9 });
    scheduleEcho(state, archer, 7, 3, 7);
    scheduleEcho(state, boss, 5, 2, 9);
    state.round = 5; state.score = 900; state.kills = 3;
    selectedId = archer.id; hover = { x: 7, y: 3 }; cursor = { x: 4, y: 4 };
    banner = '⚠ BLAST TELEGRAPHED — VACATE!';
    bannerUntil = performance.now() + 99999;
  } else {
    newGame(0);
  }
}

// ---------- drawing ----------
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function text(str, x, y, size, color, align = 'left', weight = '700') {
  ctx.font = `${weight} ${size}px system-ui, Arial, sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillStyle = color; ctx.fillText(str, x, y);
}

const TERRAIN_FILL = { '.': '#1b2440', 'C': '#274b3a', 'H': '#4a3a63', '#': '#05070f', 'S': '#173d4d' };

function drawBoard(now) {
  const sel = selectedId ? byId(state, selectedId) : null;
  const reach = sel && sel.side === 'hero' && !sel.moved && state.phase === 'player' ? reachable(state, sel) : null;
  const atk = sel && sel.side === 'hero' && !sel.acted && state.phase === 'player'
    ? new Set(attackTiles(state, sel).map(t => key(t.x, t.y))) : new Set();

  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const px = tileX(x), py = tileY(y), terr = terrainAt(state, x, y);
    ctx.fillStyle = (x + y) % 2 ? TERRAIN_FILL[terr] : shade(TERRAIN_FILL[terr], 14);
    rr(px + 2, py + 2, T - 4, T - 4, 9); ctx.fill();
    if (terr === 'C') { ctx.fillStyle = '#3f7d5c'; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(px + 20 + i * 17, py + 52 - (i % 2) * 10, 10, 0, 7); ctx.fill(); } text('COVER', px + T / 2, py + 13, 10, '#a8e6c3', 'center', '800'); }
    if (terr === 'H') { ctx.fillStyle = '#8b6fc7'; ctx.beginPath(); ctx.moveTo(px + 14, py + 58); ctx.lineTo(px + T / 2, py + 22); ctx.lineTo(px + T - 14, py + 58); ctx.closePath(); ctx.fill(); text('HIGH +DMG', px + T / 2, py + 13, 10, '#d9c6ff', 'center', '800'); }
    if (terr === '#') { ctx.strokeStyle = '#3a2b5c'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(px + 14, py + 14); ctx.lineTo(px + T - 14, py + T - 14); ctx.moveTo(px + T - 14, py + 14); ctx.lineTo(px + 14, py + T - 14); ctx.stroke(); }
    if (terr === 'S') { text('✚', px + T / 2, py + 44, 30, '#39d5ff', 'center', '900'); text('SHRINE', px + T / 2, py + 13, 10, '#a5ecff', 'center', '800'); }
    if (reach && reach.has(key(x, y)) && !(x === sel.x && y === sel.y)) {
      ctx.fillStyle = 'rgba(57,213,255,0.48)'; rr(px + 5, py + 5, T - 10, T - 10, 8); ctx.fill();
      ctx.strokeStyle = 'rgba(160,240,255,0.9)'; ctx.lineWidth = 2; rr(px + 5, py + 5, T - 10, T - 10, 8); ctx.stroke();
    }
    if (atk.has(key(x, y))) {
      const foeHere = unitAt(state, x, y)?.side === 'foe';
      ctx.strokeStyle = foeHere ? '#ff2e88' : 'rgba(255,46,136,0.45)';
      ctx.lineWidth = foeHere ? 5 : 2; rr(px + 4, py + 4, T - 8, T - 8, 9); ctx.stroke();
    }
  }

  // Boss telegraph zone
  for (const t of state.telegraphs) {
    for (let y = t.y - 1; y <= t.y + 1; y++) for (let x = t.x - 1; x <= t.x + 1; x++) {
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      ctx.fillStyle = 'rgba(255,46,46,0.42)';
      rr(tileX(x) + 3, tileY(y) + 3, T - 6, T - 6, 9); ctx.fill();
    }
    text('⚠ BLAST -' + t.dmg, tileX(t.x) + T / 2, tileY(t.y) + T / 2, 21, '#fff', 'center', '900');
  }

  // Path preview
  if (sel && reach && hover && reach.has(key(hover.x, hover.y))) {
    const path = pathTo(reach, hover.x, hover.y) || [];
    ctx.fillStyle = '#fff';
    for (const p of path.slice(1)) { ctx.beginPath(); ctx.arc(tileX(p.x) + T / 2, tileY(p.y) + T / 2, 6, 0, 7); ctx.fill(); }
  }

  // (echo overlay is drawn after units, below)

  // Cursor / hover
  const cur = hover || cursor;
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3;
  rr(tileX(cur.x) + 1, tileY(cur.y) + 1, T - 2, T - 2, 10); ctx.stroke();

  for (const u of state.units) if (u.alive) drawUnit(u, now);

  // Echoes — the loudest thing on the board, by design. Drawn over units.
  const pulse = shot ? 0.5 : (Math.sin(now / 240) + 1) / 2;
  for (const e of state.echoes) {
    const cx = tileX(e.x) + T / 2, cy = tileY(e.y) + T / 2;
    const col = e.side === 'hero' ? '#00e5ff' : '#ff2e88';
    ctx.fillStyle = e.side === 'hero' ? 'rgba(0,229,255,0.22)' : 'rgba(255,46,136,0.24)';
    rr(tileX(e.x) + 2, tileY(e.y) + 2, T - 4, T - 4, 10); ctx.fill();
    for (let i = 0; i < 3; i++) {
      ctx.strokeStyle = col; ctx.globalAlpha = 0.95 - i * 0.26;
      ctx.lineWidth = 7 - i * 1.5;
      ctx.beginPath(); ctx.arc(cx, cy, 27 + i * 12 + pulse * 5, 0, 7); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    const label = `◈ ECHO -${e.dmg}${e.delay ? ' ⏸' : ''}`;
    ctx.font = '900 17px system-ui, Arial, sans-serif';
    const w = ctx.measureText(label).width + 16;
    const ly = tileY(e.y) - 13;
    ctx.fillStyle = '#0a0e1e'; rr(cx - w / 2, ly, w, 23, 7); ctx.fill();
    ctx.strokeStyle = col; ctx.lineWidth = 2.5; rr(cx - w / 2, ly, w, 23, 7); ctx.stroke();
    text(label, cx, ly + 12, 17, col, 'center', '900');
  }
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, (n >> 16) + amt), g = Math.min(255, ((n >> 8) & 255) + amt), b = Math.min(255, (n & 255) + amt);
  return `rgb(${r},${g},${b})`;
}

const GLYPH = { lancer: '♞', archer: '➶', warden: '♜', chronist: '◷', husk: '☠', spitter: '♟', brute: '♟', wraith: '♝', boss: '♛' };

function drawUnit(u, now) {
  const cx = tileX(u.x) + T / 2, cy = tileY(u.y) + T / 2 - 4;
  const boss = u.kind === 'boss';
  const R = boss ? 30 : 24;
  const done = u.side === 'hero' && u.acted && state.phase === 'player';
  ctx.globalAlpha = done ? 0.55 : 1;
  // shadow + body
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath(); ctx.ellipse(cx, cy + R - 2, R * 0.9, 8, 0, 0, 7); ctx.fill();
  const grad = ctx.createRadialGradient(cx - 8, cy - 12, 4, cx, cy, R + 6);
  grad.addColorStop(0, shade(u.color, 70)); grad.addColorStop(1, u.color);
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.fill();
  ctx.lineWidth = u.id === selectedId ? 5 : 3;
  ctx.strokeStyle = u.id === selectedId ? '#ffffff' : (u.side === 'hero' ? '#0a2a3a' : '#3a0a1e');
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.stroke();
  text(GLYPH[u.kind] || '?', cx, cy + 1, boss ? 38 : 32, '#101426', 'center', '900');
  ctx.globalAlpha = 1;
  // name + HP bar
  text(u.name, cx, tileY(u.y) + 9, boss ? 13 : 11, '#ffffff', 'center', '900');
  const bw = 58, bx = cx - bw / 2, by = tileY(u.y) + T - 13;
  ctx.fillStyle = 'rgba(0,0,0,0.65)'; rr(bx - 1, by - 1, bw + 2, 11, 4); ctx.fill();
  const frac = Math.max(0, u.hp / u.maxHp);
  ctx.fillStyle = frac > 0.5 ? '#7dff6a' : frac > 0.25 ? '#ffd23f' : '#ff5a5a';
  if (frac > 0) { rr(bx, by, bw * frac, 9, 4); ctx.fill(); }
  text(`${u.hp}`, cx, by + 4.5, 10, '#0a0e1e', 'center', '900');
  if (u.side === 'hero' && u.cd > 0) text('⏳' + u.cd, tileX(u.x) + T - 13, tileY(u.y) + 12, 12, '#ffd23f', 'center', '900');
}

function drawPanel(now) {
  ctx.fillStyle = 'rgba(13,18,38,0.92)';
  rr(PX, BY - 6, PW, 536, 16); ctx.fill();
  ctx.strokeStyle = '#2c3a6e'; ctx.lineWidth = 2; rr(PX, BY - 6, PW, 536, 16); ctx.stroke();
  let y = BY + 16;

  // Turn order strip
  text('TURN ORDER', PX + 18, y, 13, '#8fa3d9', 'left', '900');
  const order = turnOrder(state);
  order.forEach((u, i) => {
    const x = PX + 136 + i * 40;
    ctx.fillStyle = u.color; ctx.beginPath(); ctx.arc(x, y, 16, 0, 7); ctx.fill();
    if (u.id === selectedId) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, 18, 0, 7); ctx.stroke(); }
    text(GLYPH[u.kind] || '?', x, y + 1, 19, '#101426', 'center', '900');
  });
  y += 38;

  // Selected / forecast
  const sel = selectedId ? byId(state, selectedId) : null;
  const hovUnit = hover ? unitAt(state, hover.x, hover.y) : null;
  ctx.fillStyle = '#131c3d'; rr(PX + 14, y, PW - 28, 148, 12); ctx.fill();
  if (sel) {
    text(`${GLYPH[sel.kind]} ${sel.name}`, PX + 30, y + 24, 26, sel.color, 'left', '900');
    text(`HP ${sel.hp}/${sel.maxHp} · MOVE ${sel.move} · RNG ${effRange(state, sel)} · DMG ${sel.dmg}`, PX + 30, y + 54, 16, '#e8eeff', 'left', '700');
    text(sel.blurb, PX + 30, y + 78, 14.5, '#aab8e8', 'left', '600');
    if (hovUnit && hovUnit.side === 'foe' && sel.side === 'hero' && hover) {
      const f = forecast(state, sel, hover.x, hover.y);
      const inRange = Math.abs(hovUnit.x - sel.x) + Math.abs(hovUnit.y - sel.y) <= effRange(state, sel);
      text(inRange
        ? `▶ ${hovUnit.name}: NOW -${f.dmg} · ECHO NEXT TURN -${f.echoDmg}${f.lethal ? ' ☠ LETHAL' : ''}${f.counter ? ` · COUNTER -${f.counter}` : ''}`
        : `▶ ${hovUnit.name} is out of range — move on the blue tiles first.`,
        PX + 30, y + 112, 16, '#00e5ff', 'left', '900');
    } else if (hover) {
      const e = state.echoes.find(e2 => e2.x === hover.x && e2.y === hover.y);
      const terr = terrainAt(state, hover.x, hover.y);
      text(e ? `◈ ${e.side === 'hero' ? 'YOUR' : 'ENEMY'} ECHO HERE: -${e.dmg} at ${e.side === 'hero' ? 'your' : 'their'} next turn start`
             : `Tile (${hover.x},${hover.y})${terr !== '.' ? ' · ' + terr : ''} — attack any tile in range to arm an echo there.`,
        PX + 30, y + 112, 15, e ? (e.side === 'hero' ? '#00e5ff' : '#ff2e88') : '#aab8e8', 'left', '800');
    }
  }
  y += 164;

  // Armed echoes list
  text('◈ ARMED ECHOES — they strike at the owner\'s next turn', PX + 18, y, 14, '#8fa3d9', 'left', '900');
  y += 24;
  if (!state.echoes.length) { text('none yet — attack to arm one', PX + 18, y, 15, '#5f6f9e'); y += 22; }
  for (const e of state.echoes.slice(0, 5)) {
    text(`${e.side === 'hero' ? '● YOURS' : '● THEIRS'}  ${e.source} → (${e.x},${e.y})  -${e.dmg}${e.delay ? '  (delayed)' : ''}`,
      PX + 18, y, 16, e.side === 'hero' ? '#00e5ff' : '#ff2e88', 'left', '800');
    y += 23;
  }
  y += 6;

  // Buttons
  drawButton(PX + 14, y, 238, 52, state.phase === 'player' ? '▶ END TURN  (Enter)' : '… ENEMY TURN', '#ffd23f', '#141414', 'end');
  drawButton(PX + 262, y, 244, 52, sel && sel.side === 'hero' ? `✦ ${sel.ability}${sel.cd ? ' ⏳' + sel.cd : ''}  (Q)` : '✦ ABILITY  (Q)', mode === 'ability' ? '#ff7ae0' : '#2c3a6e', mode === 'ability' ? '#141414' : '#e8eeff', 'ability');
  y += 62;
  drawButton(PX + 14, y, 152, 40, '↩ UNDO MOVE', '#1c2750', '#e8eeff', 'undo');
  drawButton(PX + 176, y, 152, 40, '↻ RESTART', '#1c2750', '#e8eeff', 'restart');
  drawButton(PX + 338, y, 168, 40, helpOpen ? '✕ CLOSE HELP' : '? HELP (H)', '#1c2750', '#e8eeff', 'help');
  y += 54;

  // Log
  text('LOG', PX + 18, y, 12, '#8fa3d9', 'left', '900'); y += 19;
  for (const line of state.log.slice(-4)) {
    text(line.length > 62 ? line.slice(0, 62) + '…' : line, PX + 18, y, 13.5, '#c6d2f5', 'left', '600');
    y += 19;
  }
}

const buttons = [];
function drawButton(x, y, w, h, label, bg, fg, id) {
  buttons.push({ x, y, w, h, id });
  ctx.fillStyle = bg; rr(x, y, w, h, 11); ctx.fill();
  text(label, x + w / 2, y + h / 2 + 1, h > 46 ? 19 : 15, fg, 'center', '900');
}

function draw(now) {
  buttons.length = 0;
  const g = ctx.createLinearGradient(0, 0, 0, 720);
  g.addColorStop(0, '#0d1230'); g.addColorStop(0.6, '#101a42'); g.addColorStop(1, '#1a0f33');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 1280, 720);
  // faint echo rings backdrop
  ctx.strokeStyle = 'rgba(0,229,255,0.10)'; ctx.lineWidth = 10;
  for (const [x, y, r] of [[1180, 60, 90], [60, 680, 70], [700, 40, 50]]) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, r * 0.62, 0, 7); ctx.stroke();
  }
  ctx.save();
  if (shake > 0 && !shot) { ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake); shake *= 0.85; if (shake < 0.4) shake = 0; }

  // Header
  text('ECHO ORDERS', 34, 44, 58, '#ffffff', 'left', '900');
  text('Every attack repeats next turn. Plan two turns ahead.', 36, 86, 19, '#00e5ff', 'left', '800');
  text(MISSIONS[state.mission].name, 1246, 34, 19, '#ffd23f', 'right', '900');
  text(`ROUND ${Math.min(state.round, state.maxRounds)}/${state.maxRounds}   ·   SCORE ${state.score}   ·   ${state.phase === 'player' ? 'YOUR TURN' : state.phase.toUpperCase()}`,
    1246, 64, 19, '#e8eeff', 'right', '800');
  text('cyan ◈ = your echo   ·   magenta ◈ = enemy echo — vacate marked tiles!', 1246, 90, 15, '#aab8e8', 'right', '700');

  drawBoard(now);
  drawPanel(now);

  // Footer: mission select + controls
  text('MISSIONS:', 34, 672, 15, '#8fa3d9', 'left', '900');
  MISSIONS.forEach((m, i) => {
    const x = 128 + i * 118;
    const locked = i > unlocked && !shot;
    drawButton(x, 654, 108, 38, locked ? `🔒 ${i + 1}` : `${i + 1}${i === state.mission ? ' ●' : ''}`, i === state.mission ? '#00e5ff' : '#1c2750', i === state.mission ? '#0a0e1e' : '#e8eeff', 'mission' + i);
  });
  text('Click: select / move / attack · Arrows/WASD: cursor · Enter: end turn · Q: ability · U: undo · H: help · M: mute',
    1246, 672, 14.5, '#8fa3d9', 'right', '600');
  text('Attack ANY tile in range to pre-arm an echo where a foe will step.', 1246, 696, 14.5, '#5f6f9e', 'right', '600');

  // Floaters
  if (!shot) floaters = floaters.filter(f => now - f.t0 < 1500);
  for (const f of floaters) {
    const age = shot ? 0.22 : (now - f.t0) / 1500;
    ctx.globalAlpha = 1 - age * age;
    const cx = tileX(f.x) + T / 2, cy = tileY(f.y) + 6 + (f.dy || 0) - age * 34;
    text(f.text, cx + 2, cy + 2, f.big ? 34 : 24, '#0a0e1e', 'center', '900');
    text(f.text, cx, cy, f.big ? 34 : 24, f.color, 'center', '900');
    ctx.globalAlpha = 1;
  }

  if (banner && now < bannerUntil) {
    ctx.fillStyle = 'rgba(10,14,30,0.85)'; rr(74, 126, 586, 62, 14); ctx.fill();
    ctx.strokeStyle = '#00e5ff'; ctx.lineWidth = 3; rr(74, 126, 586, 62, 14); ctx.stroke();
    text(banner, 367, 158, banner.length > 30 ? 26 : 32, '#ffffff', 'center', '900');
  }

  if (state.phase === 'won' || state.phase === 'lost') {
    ctx.fillStyle = 'rgba(6,8,20,0.72)'; ctx.fillRect(0, 0, 1280, 720);
    const won = state.phase === 'won';
    text(won ? 'VICTORY — SILENCE, AT LAST' : 'DEFEAT — THE ECHO WINS', 640, 290, 52, won ? '#7dff6a' : '#ff5a5a', 'center', '900');
    text(`Score ${state.score} · Kills ${state.kills} · Rounds ${state.round}`, 640, 345, 24, '#e8eeff', 'center', '800');
    drawButton(440, 390, 190, 56, won && state.mission < 2 ? '▶ NEXT MISSION' : '↻ PLAY AGAIN', '#ffd23f', '#141414', 'next');
    drawButton(655, 390, 190, 56, '↻ RESTART', '#2c3a6e', '#e8eeff', 'restart');
  }

  if (helpOpen) {
    ctx.fillStyle = 'rgba(6,8,20,0.88)'; ctx.fillRect(0, 0, 1280, 720);
    ctx.fillStyle = '#131c3d'; rr(240, 90, 800, 540, 18); ctx.fill();
    ctx.strokeStyle = '#00e5ff'; ctx.lineWidth = 3; rr(240, 90, 800, 540, 18); ctx.stroke();
    text('HOW TO PLAY — ECHO ORDERS', 640, 140, 36, '#ffffff', 'center', '900');
    const lines = [
      '◈  THE RULE: every attack repeats NEXT TURN as a ghost-strike on the',
      '     same tile, hitting whoever stands there — friend or foe.',
      '◈  Cyan echoes are yours, magenta echoes are the enemy\'s. They strike',
      '     at the start of their owner\'s next turn. Vacate marked tiles!',
      '◈  Bait foes onto your echo tiles, shove them in with the Warden, or',
      '     attack an empty tile to pre-arm an echo where a foe will step.',
      '◈  Cover -2 dmg · High ground +1 range/+2 dmg · Shrine heals 4.',
      '◈  Win: erase every foe (or the boss). Lose: squad down / rounds out.',
      '',
      'Click select/move/attack · Arrows/WASD cursor · Enter/Space end turn',
      'Q ability · U undo move · Esc cancel · H help · M mute · R restart',
    ];
    lines.forEach((l, i) => text(l, 300, 200 + i * 34, 19, '#e8eeff', 'left', '600'));
    drawButton(545, 556, 190, 48, '✕ CLOSE (H)', '#ffd23f', '#141414', 'help');
  }
  ctx.restore();
}

// ---------- interaction ----------
function toCanvas(ev) {
  const r = cv.getBoundingClientRect();
  return { x: (ev.clientX - r.left) * 1280 / r.width, y: (ev.clientY - r.top) * 720 / r.height };
}
function tileAtPoint(p) {
  const x = Math.floor((p.x - BX) / T), y = Math.floor((p.y - BY) / T);
  return x >= 0 && y >= 0 && x < W && y < H ? { x, y } : null;
}

function afterAction(events) {
  addFloaters(events);
  if (state.phase === 'won') { unlocked = Math.max(unlocked, Math.min(2, state.mission + 1)); beep(880, 0.3, 'triangle', 0.08); }
  if (state.phase === 'lost') beep(140, 0.4, 'sawtooth', 0.08);
  // Auto-advance selection to next hero who can still act.
  const sel = selectedId ? byId(state, selectedId) : null;
  if (!sel || !sel.alive || sel.acted) {
    const next = alive(state, 'hero').find(u => !u.acted);
    if (next) selectedId = next.id;
  }
}

function endTurn() {
  if (busy || state.phase !== 'player') return;
  busy = true; mode = 'move'; undoInfo = null;
  beep(330, 0.1);
  banner = 'ENEMY TURN — their echoes strike first!'; bannerUntil = performance.now() + 1100;
  setTimeout(() => {
    const events = runEnemyPhase(state);
    addFloaters(events);
    busy = false;
    if (state.phase === 'player') {
      banner = `ROUND ${state.round} — your echoes strike!`; bannerUntil = performance.now() + 1100;
      const next = alive(state, 'hero').find(u => !u.acted);
      if (next) selectedId = next.id;
    }
    afterAction([]);
  }, shot ? 0 : 650);
}

function clickTile(t) {
  if (busy || state.phase !== 'player' || helpOpen) return;
  cursor = { ...t };
  const sel = selectedId ? byId(state, selectedId) : null;
  const occ = unitAt(state, t.x, t.y);

  if (mode === 'ability' && sel && sel.side === 'hero' && !sel.acted) {
    const events = doAbility(state, sel.id, t.x, t.y);
    if (events.length) { mode = 'move'; undoInfo = null; beep(740, 0.12, 'triangle'); afterAction(events); return; }
    mode = 'move';
  }
  if (occ && occ.side === 'hero') { selectedId = occ.id; mode = 'move'; beep(660, 0.05); return; }
  if (!sel || sel.side !== 'hero') return;

  // Attack: enemy in range, or any tile in range (pre-arm an echo).
  const inAtk = attackTiles(state, sel).some(a => a.x === t.x && a.y === t.y);
  if (!sel.acted && inAtk && occ && occ.side === 'foe') {
    undoInfo = null; afterAction(doAttack(state, sel.id, t.x, t.y)); return;
  }
  // Move.
  if (!sel.moved) {
    const reach = reachable(state, sel);
    if (reach.has(key(t.x, t.y)) && !(t.x === sel.x && t.y === sel.y)) {
      undoInfo = { id: sel.id, x: sel.x, y: sel.y };
      sel.x = t.x; sel.y = t.y; sel.moved = true;
      beep(440, 0.06);
      return;
    }
  }
  // Pre-arm echo on an empty tile in range (only once moved or by choice).
  if (!sel.acted && inAtk && !occ) {
    undoInfo = null; afterAction(doAttack(state, sel.id, t.x, t.y));
  }
}

function pressButton(id) {
  if (id === 'end') endTurn();
  else if (id === 'ability') { mode = mode === 'ability' ? 'move' : 'ability'; beep(740, 0.06); }
  else if (id === 'undo') undoMove();
  else if (id === 'restart') { newGame(state.mission); beep(500, 0.08); }
  else if (id === 'help') helpOpen = !helpOpen;
  else if (id === 'next') newGame(state.phase === 'won' && state.mission < 2 ? state.mission + 1 : state.mission);
  else if (id.startsWith('mission')) {
    const i = parseInt(id.slice(7), 10);
    if (i <= unlocked || shot) newGame(i);
  }
}

function undoMove() {
  if (!undoInfo) return;
  const u = byId(state, undoInfo.id);
  if (u && !u.acted) { u.x = undoInfo.x; u.y = undoInfo.y; u.moved = false; beep(380, 0.06); }
  undoInfo = null;
}

cv.addEventListener('mousemove', ev => {
  const t = tileAtPoint(toCanvas(ev));
  if (t) { hover = t; cursor = { ...t }; }
});
cv.addEventListener('click', ev => {
  gestured = true;
  const p = toCanvas(ev);
  for (const b of buttons) {
    if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) { pressButton(b.id); return; }
  }
  const t = tileAtPoint(p);
  if (t) clickTile(t);
});

window.addEventListener('keydown', ev => {
  gestured = true;
  const k = ev.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) ev.preventDefault();
  if (k === 'arrowup' || k === 'w') cursor.y = Math.max(0, cursor.y - 1);
  else if (k === 'arrowdown' || k === 's') cursor.y = Math.min(H - 1, cursor.y + 1);
  else if (k === 'arrowleft' || k === 'a') cursor.x = Math.max(0, cursor.x - 1);
  else if (k === 'arrowright' || k === 'd') cursor.x = Math.min(W - 1, cursor.x + 1);
  else if (k === 'enter' || k === ' ') {
    // Enter on a tile acts; Enter/Space with nothing targeted ends the turn.
    const occ = unitAt(state, cursor.x, cursor.y);
    if (k === 'enter' && occ && occ.side === 'foe') clickTile({ ...cursor });
    else endTurn();
    return;
  }
  else if (k === 'q') pressButton('ability');
  else if (k === 'u') undoMove();
  else if (k === 'h') helpOpen = !helpOpen;
  else if (k === 'm') { muted = !muted; }
  else if (k === 'r') newGame(state.mission);
  else if (k === 'escape') { mode = 'move'; helpOpen = false; }
  else if (k === 'tab') {
    ev.preventDefault();
    const heroes = alive(state, 'hero').filter(u => !u.acted);
    if (heroes.length) {
      const i = heroes.findIndex(u => u.id === selectedId);
      selectedId = heroes[(i + 1) % heroes.length].id;
    }
    return;
  } else return;
  hover = { ...cursor };
});

presetShot(shot);
function frame(now) { draw(now); requestAnimationFrame(frame); }
requestAnimationFrame(frame);
