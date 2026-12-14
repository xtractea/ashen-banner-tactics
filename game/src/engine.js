// Ashen Banner Tactics — battle engine: state, pathfinding, combat maths, enemy AI.
// Deliberately DOM-free so the same rules can be unit-tested under Node.

import { COLS, ROWS, TERRAIN, CLASSES, SKILLS, HEROES, MAPS, DIFFICULTIES } from './data.js';

let nextId = 1;
export const key = (x, y) => x + ',' + y;
export const inBounds = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
export const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function makeUnit(cls, name, side, x, y, levelBonus = 0, diff = null) {
  const c = CLASSES[cls];
  const u = {
    id: nextId++, cls, name, side, x, y, level: 1 + levelBonus, xp: 0,
    maxhp: c.hp, hp: c.hp, atk: c.atk, def: c.def, spd: c.spd, move: c.move,
    range: [...c.range], crit: c.crit, skills: [...c.skills], cds: {},
    shield: 0, poison: 0, stun: 0, brace: 0, vanish: 0, burn: 0,
    alive: true, acted: false, movedTiles: 0, boss: cls === 'warlord',
    kills: 0, dealt: 0, healed: 0,
  };
  for (let i = 0; i < levelBonus; i++) applyGrowth(u, true);
  if (side === 'enemy' && diff) {
    u.maxhp = Math.round(u.maxhp * diff.enemyHp);
    u.hp = u.maxhp;
    u.atk += diff.enemyAtk;
  }
  return u;
}

export function applyGrowth(u, silent = false) {
  const g = CLASSES[u.cls].growth;
  u.level += silent ? 0 : 1;
  u.maxhp += g.hp; u.hp += g.hp; u.atk += g.atk; u.def += g.def; u.spd += g.spd;
  return g;
}

// Fresh campaign roster (heroes keep level/xp/stats between maps via snapshotRoster).
export function freshRoster() {
  return HEROES.map((h) => ({ cls: h.cls, name: h.name, level: 1, xp: 0, bonus: { hp: 0, atk: 0, def: 0, spd: 0 } }));
}

export function createBattle(mapIndex, roster, difficultyKey) {
  const map = MAPS[mapIndex];
  const diff = DIFFICULTIES[difficultyKey];
  const units = [];
  roster.forEach((r, i) => {
    const start = HEROES[i];
    const u = makeUnit(r.cls, r.name, 'player', start.x, start.y);
    u.level = r.level; u.xp = r.xp;
    u.maxhp += r.bonus.hp; u.hp = u.maxhp; u.atk += r.bonus.atk; u.def += r.bonus.def; u.spd += r.bonus.spd;
    units.push(u);
  });
  for (const [cls, name, x, y, lv] of map.enemies) units.push(makeUnit(cls, name, 'enemy', x, y, lv, diff));
  return {
    mapIndex, map, difficultyKey, diff, units,
    terrain: map.terrain.map((row) => row.split('')),
    round: 1, queue: [], activeId: null, phase: 'title',
    potions: diff.potions, gold: 0, chestsOpened: new Set(),
    log: [], spawnedRounds: new Set(), over: null, startedAt: Date.now(),
  };
}

export function snapshotRoster(G) {
  return G.units.filter((u) => u.side === 'player').map((u) => {
    const c = CLASSES[u.cls];
    return {
      cls: u.cls, name: u.name, level: u.level, xp: u.xp,
      bonus: { hp: u.maxhp - c.hp, atk: u.atk - c.atk, def: u.def - c.def, spd: u.spd - c.spd },
    };
  });
}

export const unitAt = (G, x, y) => G.units.find((u) => u.alive && u.x === x && u.y === y) || null;
export const terrainAt = (G, x, y) => TERRAIN[G.terrain[y][x]];
export const living = (G, side) => G.units.filter((u) => u.alive && u.side === side);

// Speed order: fastest first; heroes win ties so the player always opens a round fairly.
export function buildQueue(G) {
  return G.units.filter((u) => u.alive)
    .sort((a, b) => b.spd - a.spd || (a.side === b.side ? a.id - b.id : a.side === 'player' ? -1 : 1))
    .map((u) => u.id);
}

function inEnemyZoc(G, unit, x, y) {
  if (unit.cls === 'rogue' || unit.vanish > 0) return false;
  return G.units.some((e) => e.alive && e.side !== unit.side && Math.abs(e.x - x) + Math.abs(e.y - y) === 1);
}

// Dijkstra over terrain costs. Allies may be passed through but not stopped on;
// enemies block. Entering a zone of control ends further movement.
export function reachable(G, unit) {
  const start = key(unit.x, unit.y);
  const cost = new Map([[start, 0]]);
  const prev = new Map();
  const frontier = [{ x: unit.x, y: unit.y, c: 0 }];
  while (frontier.length) {
    frontier.sort((a, b) => a.c - b.c);
    const cur = frontier.shift();
    if (cur.c > cost.get(key(cur.x, cur.y))) continue;
    const stoppedByZoc = !(cur.x === unit.x && cur.y === unit.y) && inEnemyZoc(G, unit, cur.x, cur.y);
    if (stoppedByZoc) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = cur.x + dx, y = cur.y + dy;
      if (!inBounds(x, y)) continue;
      const t = terrainAt(G, x, y);
      if (t.cost >= 99) continue;
      const occ = unitAt(G, x, y);
      if (occ && occ.side !== unit.side) continue;
      const nc = cur.c + t.cost;
      if (nc > unit.move) continue;
      if (nc < (cost.get(key(x, y)) ?? Infinity)) {
        cost.set(key(x, y), nc);
        prev.set(key(x, y), key(cur.x, cur.y));
        frontier.push({ x, y, c: nc });
      }
    }
  }
  const tiles = new Map();
  for (const [k, c] of cost) {
    const [x, y] = k.split(',').map(Number);
    const occ = unitAt(G, x, y);
    if (occ && occ.id !== unit.id) continue; // cannot stop on anyone
    const path = [];
    let kk = k;
    while (kk) { const [px, py] = kk.split(',').map(Number); path.unshift({ x: px, y: py }); kk = prev.get(kk); }
    tiles.set(k, { x, y, cost: c, path });
  }
  return tiles;
}

// Tiles a unit could attack from a given position with a range band.
export function rangeTiles(x, y, range) {
  const out = [];
  for (let ty = 0; ty < ROWS; ty++) for (let tx = 0; tx < COLS; tx++) {
    const d = Math.abs(tx - x) + Math.abs(ty - y);
    if (d >= range[0] && d <= range[1]) out.push({ x: tx, y: ty });
  }
  return out;
}

export function targetsFrom(G, unit, x, y, range, side) {
  return G.units.filter((u) => {
    if (!u.alive || u.vanish > 0) return false;
    if (side === 'enemy' && u.side === unit.side) return false;
    if (side === 'ally' && u.side !== unit.side) return false;
    const d = Math.abs(u.x - x) + Math.abs(u.y - y);
    return d >= range[0] && d <= range[1];
  });
}

// Exact combat forecast — the same numbers the strike itself uses, so the preview never lies.
export function forecast(G, attacker, defender, opts = {}) {
  const skill = opts.skill ? SKILLS[opts.skill] : null;
  const power = skill ? skill.power : 0;
  const ax = opts.fromX ?? attacker.x, ay = opts.fromY ?? attacker.y;
  const atkTerrain = terrainAt(G, ax, ay);
  const defTerrain = terrainAt(G, defender.x, defender.y);
  let terrainDef = defTerrain.def;
  if (skill?.type === 'pierce') terrainDef = 0;
  let guard = 0;
  if (defender.brace > 0) guard += 4;
  // A knight's shield wall protects adjacent allies.
  const walled = G.units.some((u) => u.alive && u.id !== defender.id && u.side === defender.side &&
    u.cls === 'knight' && u.shield > 0 && dist(u, defender) === 1);
  if (walled) guard += 2;
  let bonus = power;
  if (skill?.type === 'charge' && attacker.cls === 'knight') bonus += Math.min(6, attacker.movedTiles);
  const dmg = Math.max(1, attacker.atk + bonus - defender.def - terrainDef - guard);
  let hit = 90 + (attacker.spd - defender.spd) * 2 - defTerrain.evade + (atkTerrain.high ? 10 : 0);
  if (skill?.type === 'aoe') hit = 100; // area skills always connect, for less
  hit = clamp(hit, 55, 100);
  const crit = attacker.crit;
  const expected = (dmg * hit) / 100 * (1 + crit / 200);
  // Counterattack: only against a basic attack, only if the defender can reach back.
  let counter = null;
  if (!skill && defender.alive && defender.stun === 0) {
    const d = Math.abs(defender.x - ax) + Math.abs(defender.y - ay);
    if (d >= defender.range[0] && d <= defender.range[1] && attacker.vanish === 0) {
      const cDmg = Math.max(1, defender.atk + (defender.brace > 0 ? 4 : 0) - attacker.def - atkTerrain.def);
      const cHit = clamp(90 + (defender.spd - attacker.spd) * 2 - atkTerrain.evade + (defTerrain.high ? 10 : 0), 55, 100);
      counter = { dmg: cDmg, hit: cHit, crit: defender.crit, lethal: cDmg >= attacker.hp + attacker.shield };
    }
  }
  return {
    dmg, hit, crit, expected, counter,
    lethal: dmg >= defender.hp + defender.shield,
    terrainName: defTerrain.name, terrainDef, evade: defTerrain.evade,
    highGround: !!atkTerrain.high, walled,
  };
}

// Applies damage through shield first. Returns {dealt, absorbed, killed}.
export function dealDamage(G, source, target, raw) {
  const absorbed = Math.min(target.shield, raw);
  target.shield -= absorbed;
  const dealt = raw - absorbed;
  target.hp -= dealt;
  if (source) source.dealt += raw;
  let killed = false;
  if (target.hp <= 0 && target.alive) {
    target.hp = 0; target.alive = false; killed = true;
    if (source) source.kills += 1;
    G.queue = G.queue.filter((id) => id !== target.id);
  }
  return { dealt, absorbed, killed };
}

export function gainXp(G, unit, amount, events) {
  if (unit.side !== 'player' || !unit.alive) return;
  unit.xp += amount;
  while (unit.xp >= 100) {
    unit.xp -= 100;
    const g = applyGrowth(unit);
    events.push({ type: 'levelup', unit, growth: g });
  }
}

// One strike (basic or damaging skill) with hit/crit rolls. rng injectable for tests.
export function strike(G, attacker, defender, opts = {}, rng = Math.random) {
  const f = forecast(G, attacker, defender, opts);
  const events = [];
  const roll = rng() * 100;
  if (roll >= f.hit) {
    events.push({ type: 'miss', attacker, defender, why: f.evade > 0 ? `${f.terrainName} cover` : 'evaded' });
    return { events, forecast: f, hit: false };
  }
  const crit = rng() * 100 < f.crit;
  const raw = crit ? Math.round(f.dmg * 1.5) : f.dmg;
  const res = dealDamage(G, attacker, defender, raw);
  events.push({ type: crit ? 'crit' : 'hit', attacker, defender, raw, ...res });
  const skill = opts.skill ? SKILLS[opts.skill] : null;
  if (defender.alive && skill) {
    if (skill.type === 'poison') { defender.poison = 2; events.push({ type: 'status', unit: defender, text: 'POISONED' }); }
    if (skill.type === 'stun') { defender.stun = 1; events.push({ type: 'status', unit: defender, text: 'STUNNED' }); }
    if (skill.type === 'aoe' && opts.skill === 'fireball') { defender.burn = 2; events.push({ type: 'status', unit: defender, text: 'BURNING' }); }
  }
  gainXp(G, attacker, res.killed ? 34 : 12, events);
  if (res.killed) events.push({ type: 'death', unit: defender, by: attacker });
  return { events, forecast: f, hit: true, killed: res.killed };
}

// Total threat: every tile any enemy could strike next turn (move + range), for the R overlay.
export function threatTiles(G) {
  const set = new Set();
  for (const e of living(G, 'enemy')) {
    if (e.stun > 0) continue;
    for (const t of reachable(G, e).values())
      for (const rt of rangeTiles(t.x, t.y, e.range)) set.add(key(rt.x, rt.y));
  }
  return set;
}

export function checkEnd(G) {
  const heroes = living(G, 'player');
  const foes = living(G, 'enemy');
  if (heroes.length === 0) return 'defeat';
  const bossAlive = foes.some((u) => u.boss);
  const hasBoss = G.units.some((u) => u.boss);
  if (foes.length === 0) return 'victory';
  if (hasBoss && !bossAlive && G.mapIndex > 0) return 'victory'; // maps II–III end with the boss
  return null;
}

export function spawnReinforcements(G) {
  const spawned = [];
  for (const r of G.map.reinforcements || []) {
    if (r.round === G.round && !G.spawnedRounds.has(r.round)) {
      G.spawnedRounds.add(r.round);
      for (const [cls, name, x, y, lv] of r.units) {
        let sx = x, sy = y;
        if (unitAt(G, sx, sy)) { // nudge to a free neighbour rather than stacking
          outer: for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            if (inBounds(x + dx, y + dy) && !unitAt(G, x + dx, y + dy) && terrainAt(G, x + dx, y + dy).cost < 99) {
              sx = x + dx; sy = y + dy; break outer;
            }
          }
        }
        const u = makeUnit(cls, name, 'enemy', sx, sy, lv, G.diff);
        G.units.push(u);
        G.queue.push(u.id);
        spawned.push(u);
      }
      G.log.unshift({ text: '⚠ ' + r.note, kind: 'warn' });
    }
  }
  return spawned;
}

// ---- Enemy AI -------------------------------------------------------------
// Scores every (move tile × action) pair: expected damage, kill bonus, focus fire on
// the wounded, terrain safety, and how much danger the tile invites back.
function tileDanger(G, unit, x, y) {
  let danger = 0;
  for (const h of living(G, 'player')) {
    if (h.stun > 0) continue;
    const reach = h.move + h.range[1];
    const d = Math.abs(h.x - x) + Math.abs(h.y - y);
    if (d <= reach) danger += Math.max(0, h.atk - unit.def) * 0.55;
  }
  return danger;
}

export function planEnemyTurn(G, unit) {
  const tiles = [...reachable(G, unit).values()];
  const foes = living(G, 'player').filter((u) => u.vanish === 0);
  let best = null;
  const consider = (score, plan) => { if (!best || score > best.score) best = { score, ...plan }; };

  for (const t of tiles) {
    const terr = terrainAt(G, t.x, t.y);
    const safety = terr.def * 1.6 + terr.evade * 0.06 - tileDanger(G, unit, t.x, t.y) * (unit.hp < unit.maxhp * 0.35 ? 0.55 : 0.22);
    // Basic attacks.
    for (const foe of targetsFrom(G, unit, t.x, t.y, unit.range, 'enemy')) {
      const f = forecast(G, unit, foe, { fromX: t.x, fromY: t.y });
      let score = f.expected * 2 + safety;
      if (f.lethal) score += 26;
      score += (1 - foe.hp / foe.maxhp) * 7; // focus the wounded
      if (foe.cls === 'cleric' || foe.cls === 'mage') score += 4; // hunt the back line
      if (f.counter) score -= (f.counter.dmg * f.counter.hit) / 100 * 0.8;
      consider(score, { tile: t, action: { kind: 'attack', targetId: foe.id } });
    }
    // Skills.
    for (const skillId of unit.skills) {
      if ((unit.cds[skillId] || 0) > 0) continue;
      const s = SKILLS[skillId];
      if (s.type === 'heal' || s.type === 'shieldAlly') {
        for (const ally of targetsFrom(G, unit, t.x, t.y, s.range, 'ally')) {
          const missing = ally.maxhp - ally.hp;
          if (s.type === 'heal' && missing >= 6)
            consider(missing * 1.7 + safety, { tile: t, action: { kind: 'skill', skillId, targetId: ally.id } });
          if (s.type === 'shieldAlly' && ally.shield === 0 && (ally.poison > 0 || ally.hp < ally.maxhp * 0.6))
            consider(11 + safety, { tile: t, action: { kind: 'skill', skillId, targetId: ally.id } });
        }
      } else if (s.type === 'aoe') {
        for (const rt of rangeTiles(t.x, t.y, s.range)) {
          const victims = foes.filter((f) => Math.abs(f.x - rt.x) <= 1 && Math.abs(f.y - rt.y) <= 1);
          if (!victims.length) continue;
          const total = victims.reduce((sum, v) => sum + forecast(G, unit, v, { skill: skillId, fromX: t.x, fromY: t.y }).expected, 0);
          consider(total * 2.1 + safety + (victims.length > 1 ? 8 : 0),
            { tile: t, action: { kind: 'skill', skillId, tile: rt } });
        }
      } else if (s.target === 'enemy') {
        for (const foe of targetsFrom(G, unit, t.x, t.y, s.range, 'enemy')) {
          const f = forecast(G, unit, foe, { skill: skillId, fromX: t.x, fromY: t.y });
          let score = f.expected * 2 + safety + 3;
          if (f.lethal) score += 26;
          if (s.type === 'stun' && foe.spd >= 7) score += 9;
          if (s.type === 'poison' && foe.hp > 14) score += 6;
          consider(score, { tile: t, action: { kind: 'skill', skillId, targetId: foe.id } });
        }
      } else if (s.target === 'self') {
        if (s.type === 'rally') {
          const allies = living(G, 'enemy').filter((u) => u.shield === 0).length;
          if ((allies >= 3 && foes.some((f) => dist(f, unit) <= 8)) || unit.hp < unit.maxhp * 0.6)
            consider(10 + allies * 2.4 + safety, { tile: t, action: { kind: 'skill', skillId } });
        } else if (s.type === 'shield' && unit.shield === 0 && foes.some((f) => dist(f, unit) <= 4)) {
          consider(9 + safety, { tile: t, action: { kind: 'skill', skillId } });
        } else if (s.type === 'brace' && foes.some((f) => dist(f, unit) <= 3)) {
          consider(8 + safety, { tile: t, action: { kind: 'skill', skillId } });
        }
      }
    }
    // Advancing toward the nearest hero (so nobody idles at the back).
    if (foes.length) {
      const nearest = Math.min(...foes.map((f) => Math.abs(f.x - t.x) + Math.abs(f.y - t.y)));
      consider(11 - nearest * 1.6 + safety, { tile: t, action: { kind: 'wait' } });
    }
  }
  return best || { tile: { x: unit.x, y: unit.y, path: [{ x: unit.x, y: unit.y }] }, action: { kind: 'wait' } };
}
