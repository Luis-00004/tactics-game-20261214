// ECHO ORDERS — pure game logic (no DOM, no Date, no Math.random).
// Core rule: every attack repeats next turn as a ghost-strike ("echo") on the
// SAME tile, hitting whoever stands there then — friend or foe.

export const W = 9, H = 7;
export const key = (x, y) => x + ',' + y;
export const inBounds = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
export const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

// Seeded RNG (mulberry32 step kept inside state for determinism).
export function rngNext(state) {
  state.rng = (state.rng + 0x6D2B79F5) >>> 0;
  let t = state.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const TERRAIN = {
  '.': { name: 'Plain', desc: '' },
  'C': { name: 'Cover', desc: '-2 damage taken' },
  'H': { name: 'High ground', desc: '+1 range, +2 damage' },
  '#': { name: 'Void', desc: 'blocked' },
  'S': { name: 'Shrine', desc: 'heals 4 at turn start' },
};

export const HEROES = [
  { kind: 'lancer',  name: 'LANCER',   hp: 26, move: 4, range: 1, dmg: 9, init: 30, ability: 'Pierce',      cdMax: 3, color: '#ffd23f', blurb: 'Melee. Pierce: 12 dmg through a line.' },
  { kind: 'archer',  name: 'ARCHER',   hp: 18, move: 3, range: 3, dmg: 7, init: 40, ability: 'Volley',      cdMax: 3, color: '#39d5ff', blurb: 'Range 3. Volley: 5 dmg to a 3x3 area.' },
  { kind: 'warden',  name: 'WARDEN',   hp: 34, move: 3, range: 1, dmg: 6, init: 20, ability: 'Shove',       cdMax: 2, color: '#7dff6a', blurb: 'Tank. Shove: push a foe 2 tiles (onto echoes!).' },
  { kind: 'chronist',name: 'CHRONIST', hp: 20, move: 3, range: 2, dmg: 5, init: 35, ability: 'Mend/Delay',  cdMax: 2, color: '#ff7ae0', blurb: 'Heal an ally 9, or delay an enemy echo 1 turn.' },
];

export const FOES = {
  husk:   { name: 'HUSK',   hp: 16, move: 3, range: 1, dmg: 6,  init: 25, color: '#ff5a5a', blurb: 'Shambling melee.' },
  spitter:{ name: 'SPITTER',hp: 13, move: 3, range: 3, dmg: 5,  init: 38, color: '#ff9f43', blurb: 'Ranged acid.' },
  brute:  { name: 'BRUTE',  hp: 30, move: 2, range: 1, dmg: 10, init: 15, color: '#e84118', blurb: 'Slow, hits like a truck.' },
  wraith: { name: 'WRAITH', hp: 14, move: 5, range: 2, dmg: 7,  init: 45, color: '#c56cf0', blurb: 'Fast echo-hunter.' },
  boss:   { name: 'THE REPEATER', hp: 64, move: 2, range: 3, dmg: 9, init: 50, color: '#ff2e88', blurb: 'Telegraphs a 3x3 blast. Its echo repeats it.' },
};

export const MISSIONS = [
  {
    name: 'MISSION 1 · FIRST ECHO', rounds: 12,
    map: [
      '.........',
      '..C...C..',
      '....H....',
      '.S..#..S.',
      '....H....',
      '..C...C..',
      '.........',
    ],
    heroes: [[1, 3], [0, 1], [1, 5], [0, 3]],
    foes: [['husk', 7, 2], ['husk', 7, 4], ['spitter', 8, 3], ['wraith', 6, 3]],
    intro: 'Strike a tile. Next turn your ghost strikes it again.',
  },
  {
    name: 'MISSION 2 · CROSSFIRE CHOIR', rounds: 14,
    map: [
      '..H...H..',
      '....#....',
      '.C.....C.',
      '...#S#...',
      '.C.....C.',
      '....#....',
      '..H...H..',
    ],
    heroes: [[0, 3], [1, 1], [0, 5], [1, 3]],
    foes: [['brute', 7, 3], ['spitter', 8, 1], ['spitter', 8, 5], ['wraith', 6, 2], ['husk', 6, 4], ['husk', 8, 3]],
    intro: 'Their echoes are red. Vacate marked tiles — or shove them in.',
  },
  {
    name: 'MISSION 3 · THE REPEATER', rounds: 16,
    map: [
      '....H....',
      '.C.....C.',
      '...#.#...',
      '.S.....S.',
      '...#.#...',
      '.C.....C.',
      '....H....',
    ],
    heroes: [[0, 3], [1, 1], [0, 5], [1, 3]],
    foes: [['boss', 7, 3], ['wraith', 6, 1], ['spitter', 8, 5], ['brute', 6, 5], ['husk', 8, 2]],
    intro: 'The Repeater says everything twice. Dodge the telegraph.',
  },
];

let nextId = 1;
function makeUnit(def, side, x, y) {
  return {
    id: nextId++, side, kind: def.kind || '', name: def.name, x, y,
    hp: def.hp, maxHp: def.hp, move: def.move, range: def.range, dmg: def.dmg,
    init: def.init, ability: def.ability || '', cd: 0, cdMax: def.cdMax || 3,
    color: def.color, blurb: def.blurb || '', moved: false, acted: false, alive: true,
  };
}

export function createState(missionIdx = 0, seed = 1) {
  nextId = 1;
  const m = MISSIONS[missionIdx];
  const units = [];
  m.heroes.forEach((p, i) => units.push(makeUnit(HEROES[i], 'hero', p[0], p[1])));
  m.foes.forEach(([kind, x, y]) => units.push(makeUnit({ ...FOES[kind], kind }, 'foe', x, y)));
  return {
    mission: missionIdx, map: m.map, units, echoes: [], telegraphs: [],
    round: 1, maxRounds: m.rounds, phase: 'player', score: 0,
    rng: (seed >>> 0) || 1, log: [m.intro], kills: 0,
  };
}

export const terrainAt = (s, x, y) => (inBounds(x, y) ? s.map[y][x] : '#');
export const unitAt = (s, x, y) => s.units.find(u => u.alive && u.x === x && u.y === y) || null;
export const byId = (s, id) => s.units.find(u => u.id === id) || null;
export const alive = (s, side) => s.units.filter(u => u.alive && u.side === side);
export const effRange = (s, u) => u.range + (terrainAt(s, u.x, u.y) === 'H' ? 1 : 0);

export function reachable(s, u) {
  // BFS over passable, unoccupied tiles. Returns Map key -> {x,y,cost,prev}
  const out = new Map();
  const start = { x: u.x, y: u.y, cost: 0, prev: null };
  out.set(key(u.x, u.y), start);
  const q = [start];
  while (q.length) {
    const cur = q.shift();
    if (cur.cost >= u.move) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = cur.x + dx, y = cur.y + dy, k = key(x, y);
      if (!inBounds(x, y) || out.has(k)) continue;
      if (terrainAt(s, x, y) === '#') continue;
      const occ = unitAt(s, x, y);
      if (occ && occ.id !== u.id) continue;
      const node = { x, y, cost: cur.cost + 1, prev: cur };
      out.set(k, node); q.push(node);
    }
  }
  return out;
}

export function pathTo(reach, x, y) {
  let node = reach.get(key(x, y));
  if (!node) return null;
  const path = [];
  while (node) { path.unshift({ x: node.x, y: node.y }); node = node.prev; }
  return path;
}

export function attackTiles(s, u) {
  const r = effRange(s, u), tiles = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = Math.abs(x - u.x) + Math.abs(y - u.y);
    if (d >= 1 && d <= r) tiles.push({ x, y });
  }
  return tiles;
}

export function damageCalc(s, attacker, tx, ty, base = attacker.dmg) {
  let dmg = base;
  if (terrainAt(s, attacker.x, attacker.y) === 'H') dmg += 2;
  if (terrainAt(s, tx, ty) === 'C') dmg -= 2;
  return Math.max(1, dmg);
}

export function scheduleEcho(s, attacker, tx, ty, dmg) {
  // One echo per tile per side: a fresher order overwrites the older ghost.
  s.echoes = s.echoes.filter(e => !(e.x === tx && e.y === ty && e.side === attacker.side));
  const echo = { x: tx, y: ty, dmg, side: attacker.side, source: attacker.name, delay: 0 };
  s.echoes.push(echo);
  return echo;
}

function hurt(s, unit, dmg, events, cause) {
  unit.hp -= dmg;
  events.push({ type: 'damage', unitId: unit.id, x: unit.x, y: unit.y, dmg, cause });
  if (unit.hp <= 0 && unit.alive) {
    unit.hp = 0; unit.alive = false;
    events.push({ type: 'death', unitId: unit.id, x: unit.x, y: unit.y, name: unit.name });
    if (unit.side === 'foe') { s.kills++; s.score += unit.kind === 'boss' ? 1000 : 150; }
    s.log.push(`${unit.name} is erased by ${cause}.`);
  }
}

export function checkEnd(s) {
  if (s.phase === 'won' || s.phase === 'lost') return s.phase;
  if (alive(s, 'foe').length === 0) {
    s.phase = 'won';
    s.score += alive(s, 'hero').reduce((a, u) => a + u.hp * 5, 0) + Math.max(0, s.maxRounds - s.round) * 40;
    s.log.push('All echoes fall silent. Victory.');
  } else if (alive(s, 'hero').length === 0) {
    s.phase = 'lost'; s.log.push('The squad is erased.');
  } else if (s.round > s.maxRounds) {
    s.phase = 'lost'; s.log.push('Out of rounds — the echo fades.');
  }
  return s.phase;
}

// Resolve every echo belonging to `side` (called at the start of that side's
// next turn). Strikes whoever stands on the tile NOW, friend or foe.
export function resolveEchoes(s, side) {
  const events = [];
  const mine = s.echoes.filter(e => e.side === side);
  s.echoes = s.echoes.filter(e => e.side !== side);
  for (const e of mine) {
    if (e.delay > 0) { e.delay--; s.echoes.push(e); events.push({ type: 'echo-delayed', ...e }); continue; }
    events.push({ type: 'echo-strike', x: e.x, y: e.y, dmg: e.dmg, side: e.side, source: e.source });
    const victim = unitAt(s, e.x, e.y);
    if (victim) hurt(s, victim, e.dmg, events, `${e.source}'s echo`);
  }
  checkEnd(s);
  return events;
}

export function forecast(s, attacker, tx, ty) {
  const target = unitAt(s, tx, ty);
  const dmg = damageCalc(s, attacker, tx, ty);
  let counter = 0;
  if (target && target.side !== attacker.side && target.hp > dmg &&
      dist(target, attacker) <= effRange(s, target)) {
    counter = Math.max(1, Math.floor(damageCalc(s, target, attacker.x, attacker.y) / 2));
  }
  return { dmg, echoDmg: dmg, counter, lethal: !!target && target.hp <= dmg, target };
}

// Attack a tile (usually an enemy, but any tile in range may be ordered —
// that is how you pre-mark a tile an enemy is about to step onto).
export function doAttack(s, attackerId, tx, ty) {
  const a = byId(s, attackerId);
  const events = [];
  if (!a || !a.alive || a.acted) return events;
  if (dist(a, { x: tx, y: ty }) > effRange(s, a) || dist(a, { x: tx, y: ty }) < 1) return events;
  a.acted = true; a.moved = true;
  const f = forecast(s, a, tx, ty);
  events.push({ type: 'attack', unitId: a.id, x: tx, y: ty, dmg: f.dmg });
  if (f.target) hurt(s, f.target, f.dmg, events, a.name);
  scheduleEcho(s, a, tx, ty, f.dmg);
  s.log.push(`${a.name} strikes (${tx},${ty}) for ${f.dmg}. Echo armed: -${f.dmg} next turn.`);
  if (f.counter > 0 && f.target.alive && a.alive) {
    events.push({ type: 'counter', unitId: f.target.id, x: a.x, y: a.y, dmg: f.counter });
    hurt(s, a, f.counter, events, `${f.target.name}'s counter`);
    scheduleEcho(s, f.target, a.x, a.y, f.counter);
  }
  checkEnd(s);
  return events;
}

export function doAbility(s, unitId, tx, ty) {
  const u = byId(s, unitId);
  const events = [];
  if (!u || !u.alive || u.acted || u.cd > 0) return events;
  const target = unitAt(s, tx, ty);
  const echoHere = s.echoes.find(e => e.x === tx && e.y === ty && e.side !== u.side);
  let used = false;
  if (u.kind === 'lancer' && target && target.side === 'foe' && dist(u, target) <= 2) {
    const dx = Math.sign(target.x - u.x), dy = Math.sign(target.y - u.y);
    hurt(s, target, 12, events, 'Pierce');
    scheduleEcho(s, u, target.x, target.y, 12);
    const behind = unitAt(s, target.x + dx, target.y + dy);
    if (behind && behind.side === 'foe') hurt(s, behind, 6, events, 'Pierce');
    used = true;
  } else if (u.kind === 'archer' && dist(u, { x: tx, y: ty }) <= 3) {
    for (let y = ty - 1; y <= ty + 1; y++) for (let x = tx - 1; x <= tx + 1; x++) {
      const v = inBounds(x, y) ? unitAt(s, x, y) : null;
      if (v && v.side === 'foe') hurt(s, v, 5, events, 'Volley');
    }
    scheduleEcho(s, u, tx, ty, 5);
    used = true;
  } else if (u.kind === 'warden' && target && target.side === 'foe' && dist(u, target) === 1) {
    const dx = Math.sign(target.x - u.x), dy = Math.sign(target.y - u.y);
    let nx = target.x, ny = target.y;
    for (let i = 0; i < 2; i++) {
      const cx = nx + dx, cy = ny + dy;
      if (!inBounds(cx, cy) || terrainAt(s, cx, cy) === '#' || unitAt(s, cx, cy)) break;
      nx = cx; ny = cy;
    }
    events.push({ type: 'shove', unitId: target.id, fromX: target.x, fromY: target.y, x: nx, y: ny });
    target.x = nx; target.y = ny;
    hurt(s, target, 3, events, 'Shove');
    const echo = s.echoes.find(e => e.x === nx && e.y === ny && e.side === 'hero');
    if (echo) s.log.push(`${target.name} shoved ONTO an armed echo (-${echo.dmg} next turn)!`);
    used = true;
  } else if (u.kind === 'chronist' && echoHere) {
    echoHere.delay += 1;
    events.push({ type: 'echo-delayed', ...echoHere });
    s.log.push(`CHRONIST delays the echo on (${tx},${ty}) by a turn.`);
    used = true;
  } else if (u.kind === 'chronist' && target && target.side === 'hero' && dist(u, target) <= 3) {
    const healed = Math.min(9, target.maxHp - target.hp);
    target.hp += healed;
    events.push({ type: 'heal', unitId: target.id, x: target.x, y: target.y, dmg: healed });
    s.log.push(`CHRONIST mends ${target.name} +${healed}.`);
    used = true;
  }
  if (used) { u.acted = true; u.moved = true; u.cd = u.cdMax; checkEnd(s); }
  return events;
}

function turnStartUpkeep(s, side) {
  for (const u of alive(s, side)) {
    u.moved = false; u.acted = false;
    if (u.cd > 0) u.cd--;
    if (terrainAt(s, u.x, u.y) === 'S' && u.hp < u.maxHp) {
      u.hp = Math.min(u.maxHp, u.hp + 4);
      s.log.push(`${u.name} rests at the shrine (+4).`);
    }
  }
}

export function startPlayerTurn(s) {
  const events = resolveEchoes(s, 'hero');
  if (s.phase === 'player' || s.phase === 'enemy') s.phase = 'player';
  turnStartUpkeep(s, 'hero');
  checkEnd(s);
  return events;
}

export function resolveTelegraphs(s) {
  const events = [];
  for (const t of s.telegraphs) {
    events.push({ type: 'blast', x: t.x, y: t.y, dmg: t.dmg });
    for (let y = t.y - 1; y <= t.y + 1; y++) for (let x = t.x - 1; x <= t.x + 1; x++) {
      const v = inBounds(x, y) ? unitAt(s, x, y) : null;
      if (v) hurt(s, v, t.dmg, events, "THE REPEATER's blast");
    }
    const boss = alive(s, 'foe').find(u => u.kind === 'boss');
    if (boss) scheduleEcho(s, boss, t.x, t.y, t.dmg);
  }
  s.telegraphs = [];
  checkEnd(s);
  return events;
}

// One enemy's full activation. Deterministic given state (rng only breaks ties).
export function aiTakeTurn(s, unitId) {
  const u = byId(s, unitId);
  const events = [];
  if (!u || !u.alive || s.phase === 'won' || s.phase === 'lost') return events;
  const heroes = alive(s, 'hero');
  if (!heroes.length) return events;
  const heroEchoAt = (x, y) => s.echoes.find(e => e.side === 'hero' && e.x === x && e.y === y);

  // Boss: every 3rd round, telegraph a 3x3 blast on the densest hero cluster.
  if (u.kind === 'boss' && u.cd <= 0) {
    let best = null;
    for (const h of heroes) {
      const n = heroes.filter(o => Math.abs(o.x - h.x) <= 1 && Math.abs(o.y - h.y) <= 1).length;
      if (!best || n > best.n) best = { x: h.x, y: h.y, n };
    }
    s.telegraphs.push({ x: best.x, y: best.y, dmg: u.dmg });
    u.cd = 3; u.acted = true; u.moved = true;
    events.push({ type: 'telegraph', unitId: u.id, x: best.x, y: best.y, dmg: u.dmg });
    s.log.push(`THE REPEATER telegraphs a blast at (${best.x},${best.y}) — vacate the red zone!`);
    return events;
  }

  // Pick a destination: close on heroes, prefer cover/high, fear hero echoes.
  const reach = reachable(s, u);
  let bestTile = { x: u.x, y: u.y }, bestScore = -Infinity;
  for (const node of reach.values()) {
    const nearest = Math.min(...heroes.map(h => Math.abs(h.x - node.x) + Math.abs(h.y - node.y)));
    const canHit = heroes.some(h => Math.abs(h.x - node.x) + Math.abs(h.y - node.y) <= u.range + (terrainAt(s, node.x, node.y) === 'H' ? 1 : 0));
    let score = -nearest * 10 + (canHit ? 60 : 0) - node.cost;
    if (terrainAt(s, node.x, node.y) === 'C') score += 6;
    if (terrainAt(s, node.x, node.y) === 'H') score += 8;
    const echo = heroEchoAt(node.x, node.y);
    if (echo) score -= echo.dmg >= u.hp ? 1000 : 45 + echo.dmg * 4;
    score += rngNext(s) * 0.5;
    if (score > bestScore) { bestScore = score; bestTile = node; }
  }
  if (bestTile.x !== u.x || bestTile.y !== u.y) {
    events.push({ type: 'move', unitId: u.id, fromX: u.x, fromY: u.y, x: bestTile.x, y: bestTile.y });
    u.x = bestTile.x; u.y = bestTile.y;
  }
  u.moved = true;

  // Attack the weakest hero in range (its echo arms on that hero's tile).
  const targets = heroes.filter(h => dist(u, h) <= effRange(s, u)).sort((a, b) => a.hp - b.hp);
  if (targets.length) events.push(...doAttack(s, u.id, targets[0].x, targets[0].y));
  else u.acted = true;
  return events;
}

export function runEnemyPhase(s) {
  const events = [];
  s.phase = 'enemy';
  events.push(...resolveTelegraphs(s));
  events.push(...resolveEchoes(s, 'foe'));
  turnStartUpkeep(s, 'foe');
  const order = alive(s, 'foe').sort((a, b) => b.init - a.init);
  for (const u of order) {
    if (s.phase === 'won' || s.phase === 'lost') break;
    events.push(...aiTakeTurn(s, u.id));
  }
  if (s.phase !== 'won' && s.phase !== 'lost') {
    s.round++;
    events.push(...startPlayerTurn(s));
  }
  checkEnd(s);
  return events;
}

export function turnOrder(s) {
  return s.units.filter(u => u.alive).sort((a, b) => b.init - a.init);
}
