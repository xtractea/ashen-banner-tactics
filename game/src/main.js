// Ashen Banner Tactics — game shell: turn flow, input, animation, UI panels, overlays.
// Rules live in engine.js, numbers in data.js, drawing in render.js, sound in audio.js.

import { TILE, TERRAIN, CLASSES, SKILLS, MAPS, DIFFICULTIES, HOW_TO } from './data.js';
import {
  createBattle, freshRoster, snapshotRoster, buildQueue, reachable, rangeTiles, targetsFrom,
  forecast, strike, dealDamage, gainXp, threatTiles, checkEnd, spawnReinforcements,
  planEnemyTurn, unitAt, terrainAt, living, key, dist,
} from './engine.js';
import { drawBoard } from './render.js';
import { sfx, setMuted, isMuted } from './audio.js';

const $ = (id) => document.getElementById(id);
const canvas = $('board');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');

let G = null;                 // current battle state (engine.js)
let roster = freshRoster();   // heroes carried between maps
let difficulty = 'classic';
let campaignGold = 0;
let campaignStars = [];
let battleToken = 0;          // invalidates stale async turn loops on restart

let reachableCache = new Map();
let armedSkill = null;        // skill id awaiting a target click
let hover = null;             // {x,y} under the mouse
let cursor = { x: 1, y: 4 };  // keyboard cursor
let threatOn = false;
let preMove = null;           // {x,y} for undo
let inspectedId = null;       // unit shown in the card when not the active hero

const view = { time: 0, positions: new Map(), particles: [], projectiles: [], floaters: [], shake: 0, flash: null };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const active = () => G?.units.find((u) => u.id === G.activeId) || null;
const tileCenter = (x, y) => ({ x: x * TILE + 32, y: y * TILE + 32 });

// ---------------------------------------------------------------- effects
function floater(x, y, text, color = '#fff', size = 21) {
  const c = tileCenter(x, y);
  view.floaters.push({ x: c.x, y: c.y - 26, text, color, size, born: performance.now(), life: 1250 });
}
function burst(x, y, color, n = 16, speed = 130) {
  const c = tileCenter(x, y);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = speed * (0.35 + Math.random() * 0.85);
    view.particles.push({
      x: c.x, y: c.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 55,
      r: 2 + Math.random() * 3.4, color, born: performance.now(), life: 520 + Math.random() * 420,
    });
  }
}
function log(text, kind = 'info') {
  G.log.unshift({ text, kind });
  G.log = G.log.slice(0, 40);
  renderLog();
}
function banner(text) {
  const b = $('banner');
  b.innerHTML = `<span>${text}</span>`;
  b.classList.remove('hidden');
  setTimeout(() => b.classList.add('hidden'), 1500);
}
async function animateMove(unit, path) {
  if (!path || path.length < 2) return;
  sfx.move();
  for (let i = 1; i < path.length; i++) {
    const from = tileCenter(path[i - 1].x, path[i - 1].y);
    const to = tileCenter(path[i].x, path[i].y);
    const t0 = performance.now(), dur = 105;
    await new Promise((resolve) => {
      const step = (now) => {
        const t = Math.min(1, (now - t0) / dur);
        view.positions.set(unit.id, { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t - Math.sin(t * Math.PI) * 5 });
        t < 1 ? requestAnimationFrame(step) : resolve();
      };
      requestAnimationFrame(step);
    });
    unit.x = path[i].x; unit.y = path[i].y;
  }
  view.positions.delete(unit.id);
}
async function projectile(fromUnit, toX, toY, color) {
  const from = tileCenter(fromUnit.x, fromUnit.y);
  const to = tileCenter(toX, toY);
  const p = { x: from.x, y: from.y - 14, vx: 0, vy: 0, color };
  view.projectiles.push(p);
  const t0 = performance.now(), dur = 300;
  await new Promise((resolve) => {
    const step = (now) => {
      const t = Math.min(1, (now - t0) / dur);
      const px = p.x, py = p.y;
      p.x = from.x + (to.x - from.x) * t;
      p.y = (from.y - 14) + (to.y - 14 - (from.y - 14)) * t - Math.sin(t * Math.PI) * 34;
      p.vx = (p.x - px) * 60; p.vy = (p.y - py) * 60;
      t < 1 ? requestAnimationFrame(step) : resolve();
    };
    requestAnimationFrame(step);
  });
  view.projectiles = view.projectiles.filter((q) => q !== p);
}
async function lunge(unit, towardX, towardY) {
  const home = tileCenter(unit.x, unit.y);
  const dx = Math.sign(towardX - unit.x) * 17, dy = Math.sign(towardY - unit.y) * 17;
  for (const [ox, oy, dur] of [[dx, dy, 110], [0, 0, 150]]) {
    const start = view.positions.get(unit.id) || home;
    const t0 = performance.now();
    await new Promise((resolve) => {
      const step = (now) => {
        const t = Math.min(1, (now - t0) / dur);
        view.positions.set(unit.id, { x: start.x + (home.x + ox - start.x) * t, y: start.y + (home.y + oy - start.y) * t });
        t < 1 ? requestAnimationFrame(step) : resolve();
      };
      requestAnimationFrame(step);
    });
  }
  view.positions.delete(unit.id);
}

// ---------------------------------------------------------------- combat presentation
function presentEvents(events) {
  for (const e of events) {
    if (e.type === 'miss') {
      floater(e.defender.x, e.defender.y, 'MISS', '#cfd6de', 19);
      log(`${e.attacker.name} misses ${e.defender.name} (${e.why}).`, e.attacker.side === 'player' ? 'bad' : 'good');
      sfx.miss();
    } else if (e.type === 'hit' || e.type === 'crit') {
      view.flash = { id: e.defender.id, until: performance.now() + 180 };
      view.shake = e.type === 'crit' ? 7 : 3.5;
      floater(e.defender.x, e.defender.y, `${e.type === 'crit' ? 'CRIT ' : ''}-${e.raw}`, e.type === 'crit' ? '#ffd166' : '#ff8a7a', e.type === 'crit' ? 27 : 22);
      burst(e.defender.x, e.defender.y, e.type === 'crit' ? '#ffd166' : '#e05252', e.type === 'crit' ? 24 : 13);
      log(`${e.attacker.name} ${e.type === 'crit' ? 'crits' : 'hits'} ${e.defender.name} for ${e.raw}${e.absorbed ? ` (${e.absorbed} absorbed by shield)` : ''}.`,
        e.attacker.side === 'player' ? 'good' : 'bad');
      e.type === 'crit' ? sfx.crit() : sfx.hit();
    } else if (e.type === 'status') {
      floater(e.unit.x, e.unit.y, e.text, '#c39bff', 16);
      log(`${e.unit.name} is ${e.text.toLowerCase()}.`, 'warn');
    } else if (e.type === 'death') {
      burst(e.unit.x, e.unit.y, e.unit.side === 'player' ? '#57c7ff' : '#ff5c5c', 30, 170);
      floater(e.unit.x, e.unit.y, 'FALLEN', '#ffffff', 24);
      log(`☠ ${e.unit.name} has fallen${e.by ? ` to ${e.by.name}` : ''}.`, e.unit.side === 'player' ? 'bad' : 'good');
      if (e.unit.side === 'enemy') { G.gold += 15; }
      sfx.death();
    } else if (e.type === 'levelup') {
      floater(e.unit.x, e.unit.y, `LEVEL ${e.unit.level}!`, '#ffd166', 25);
      burst(e.unit.x, e.unit.y, '#ffd166', 26, 120);
      log(`★ ${e.unit.name} reaches level ${e.unit.level}! (+${e.growth.hp} HP, +${e.growth.atk} ATK${e.growth.def ? `, +${e.growth.def} DEF` : ''}${e.growth.spd ? `, +${e.growth.spd} SPD` : ''})`, 'good');
      sfx.levelup();
    }
  }
  renderHeader();
}

async function performStrike(attacker, defender, skillId = null) {
  const skill = skillId ? SKILLS[skillId] : null;
  const ranged = dist(attacker, defender) > 1;
  if (ranged) {
    attacker.cls === 'archer' ? sfx.bow() : sfx.swing();
    await projectile(attacker, defender.x, defender.y,
      skillId === 'fireball' ? '#ff9a3c' : skillId === 'frost' ? '#9fe8ff' : skill ? '#c39bff' : '#ffe9a8');
  } else {
    sfx.swing();
    await lunge(attacker, defender.x, defender.y);
  }
  const { events, hit } = strike(G, attacker, defender, skillId ? { skill: skillId } : {});
  presentEvents(events);
  await sleep(430);
  // Counterattack: basic attacks only, defender alive and able to reach back.
  if (!skillId && hit && defender.alive && defender.stun === 0 && attacker.alive && attacker.vanish === 0) {
    const d = dist(defender, attacker);
    if (d >= defender.range[0] && d <= defender.range[1]) {
      log(`${defender.name} counterattacks!`, 'warn');
      if (d > 1) await projectile(defender, attacker.x, attacker.y, '#ff9a8a');
      else await lunge(defender, attacker.x, attacker.y);
      presentEvents(strike(G, defender, attacker).events);
      await sleep(430);
    }
  }
}

async function performSkill(unit, skillId, targetUnit = null, targetTile = null) {
  const s = SKILLS[skillId];
  unit.cds[skillId] = s.cd + 1; // decremented at the start of the unit's own turns
  log(`${unit.name} uses ${s.icon} ${s.name}!`, unit.side === 'player' ? 'good' : 'bad');
  const events = [];
  if (s.type === 'heal') {
    sfx.heal();
    burst(targetUnit.x, targetUnit.y, '#9fe89f', 20, 80);
    const healed = Math.min(s.power, targetUnit.maxhp - targetUnit.hp);
    targetUnit.hp += healed;
    unit.healed += healed;
    floater(targetUnit.x, targetUnit.y, `+${healed} HP`, '#9fe89f', 23);
    log(`${targetUnit.name} recovers ${healed} HP.`, 'good');
    gainXp(G, unit, 16, events);
    await sleep(520);
  } else if (s.type === 'shield' || s.type === 'shieldAlly') {
    sfx.shield();
    const who = s.type === 'shield' ? unit : targetUnit;
    who.shield += s.power;
    if (s.type === 'shieldAlly') { who.poison = 0; who.stun = 0; who.burn = 0; }
    burst(who.x, who.y, '#7fd4ff', 20, 90);
    floater(who.x, who.y, `🛡 +${s.power}`, '#7fd4ff', 22);
    gainXp(G, unit, 10, events);
    await sleep(520);
  } else if (s.type === 'brace') {
    sfx.shield();
    unit.brace = 1;
    floater(unit.x, unit.y, 'BRACED +4 DEF', '#ffd166', 18);
    await sleep(420);
  } else if (s.type === 'vanish') {
    unit.vanish = 1;
    burst(unit.x, unit.y, '#9aa3ad', 22, 70);
    floater(unit.x, unit.y, 'VANISHED', '#cfd6de', 19);
    await sleep(420);
  } else if (s.type === 'rally') {
    sfx.shield();
    for (const ally of living(G, unit.side)) {
      ally.shield += ally.id === unit.id ? s.power : 4;
      burst(ally.x, ally.y, '#ffd166', 10, 70);
      floater(ally.x, ally.y, '🛡', '#ffd166', 19);
    }
    banner('⚑ WAR RALLY ⚑');
    await sleep(650);
  } else if (s.type === 'aoe') {
    if (skillId === 'fireball') sfx.fire(); else sfx.bow();
    await projectile(unit, targetTile.x, targetTile.y, skillId === 'fireball' ? '#ff7a2c' : '#ffe9a8');
    view.shake = 8;
    burst(targetTile.x, targetTile.y, skillId === 'fireball' ? '#ff9a3c' : '#d8c9a8', 42, 210);
    const victims = G.units.filter((u) => u.alive && u.side !== unit.side &&
      Math.abs(u.x - targetTile.x) <= 1 && Math.abs(u.y - targetTile.y) <= 1);
    if (!victims.length) log('The blast catches only ash and stone.', 'info');
    for (const v of victims) {
      presentEvents(strike(G, unit, v, { skill: skillId }).events);
      await sleep(260);
    }
    await sleep(240);
  } else if (s.type === 'line') {
    await performStrike(unit, targetUnit, skillId);
    const dx = Math.sign(targetUnit.x - unit.x), dy = Math.sign(targetUnit.y - unit.y);
    const behind = unitAt(G, targetUnit.x + dx, targetUnit.y + dy);
    if (behind && behind.side !== unit.side && behind.alive) {
      const raw = Math.max(1, Math.round(forecast(G, unit, behind, { skill: skillId }).dmg / 2));
      const res = dealDamage(G, unit, behind, raw);
      floater(behind.x, behind.y, `-${raw} PIERCED`, '#ffb35c', 19);
      log(`The spear punches through into ${behind.name} for ${raw}.`, unit.side === 'player' ? 'good' : 'bad');
      if (res.killed) presentEvents([{ type: 'death', unit: behind, by: unit }]);
      await sleep(420);
    }
  } else { // charge / pierce / poison / stun — single-target strikes
    if (skillId === 'frost') sfx.frost();
    if (skillId === 'venom' || skillId === 'hexbolt') sfx.poison();
    await performStrike(unit, targetUnit, skillId);
  }
  presentEvents(events);
  renderHeader();
}

// ---------------------------------------------------------------- turn flow
async function executeAction(unit, action) {
  if (action.kind === 'attack') {
    const target = G.units.find((u) => u.id === action.targetId);
    if (target?.alive) await performStrike(unit, target);
  } else if (action.kind === 'skill') {
    const target = action.targetId ? G.units.find((u) => u.id === action.targetId) : null;
    await performSkill(unit, action.skillId, target, action.tile || null);
  } else if (action.kind === 'potion') {
    G.potions -= 1;
    sfx.heal();
    const healed = Math.min(14, unit.maxhp - unit.hp);
    unit.hp += healed;
    floater(unit.x, unit.y, `🧪 +${healed} HP`, '#9fe89f', 22);
    log(`${unit.name} drinks a potion (+${healed} HP). ${G.potions} left.`, 'good');
    await sleep(480);
  } else { // wait = guard stance
    unit.brace = 1;
    floater(unit.x, unit.y, 'GUARDING', '#ffd166', 16);
    log(`${unit.name} guards (+4 defence, stronger counter).`, 'info');
    await sleep(300);
  }
  unit.acted = true;
}

function startOfTurnEffects(unit) {
  // Returns false if the unit dies or is stunned out of its turn.
  for (const id of Object.keys(unit.cds)) unit.cds[id] = Math.max(0, unit.cds[id] - 1);
  unit.brace = 0;
  unit.vanish = 0;
  unit.movedTiles = 0;
  const events = [];
  if (unit.poison > 0) {
    unit.poison -= 1;
    const res = dealDamage(G, null, unit, 4);
    floater(unit.x, unit.y, '☠ -4 POISON', '#9fe89f', 18);
    log(`${unit.name} suffers 4 poison damage.`, 'warn');
    if (res.killed) events.push({ type: 'death', unit, by: null });
  }
  if (unit.alive && unit.burn > 0) {
    unit.burn -= 1;
    const res = dealDamage(G, null, unit, 2);
    floater(unit.x, unit.y, '🔥 -2 BURN', '#ff9a3c', 18);
    if (res.killed) events.push({ type: 'death', unit, by: null });
  }
  presentEvents(events);
  if (!unit.alive) return false;
  const t = terrainAt(G, unit.x, unit.y);
  if (t.heal && unit.hp < unit.maxhp) {
    const healed = Math.min(t.heal, unit.maxhp - unit.hp);
    unit.hp += healed;
    floater(unit.x, unit.y, `+${healed} ${t.name}`, '#9fe89f', 16);
    log(`${unit.name} rests at the ${t.name} (+${healed} HP).`, 'good');
  }
  if (unit.stun > 0) {
    unit.stun -= 1;
    floater(unit.x, unit.y, '💫 STUNNED — TURN LOST', '#c39bff', 18);
    log(`${unit.name} is stunned and loses the turn.`, 'warn');
    unit.acted = true;
    return false;
  }
  return true;
}

async function advanceTurns(token) {
  while (token === battleToken && G && !G.over) {
    if (checkEnd(G)) return endBattle(checkEnd(G));
    if (G.queue.length === 0) {
      G.round += 1;
      for (const u of G.units) u.acted = false;
      const spawned = spawnReinforcements(G);
      G.queue = buildQueue(G);
      banner(`— ROUND ${G.round} —`);
      sfx.turn();
      log(`Round ${G.round} begins.${spawned.length ? ' Reinforcements have arrived!' : ''}`, 'warn');
      renderAll();
      await sleep(650);
      continue;
    }
    const id = G.queue.shift();
    const unit = G.units.find((u) => u.id === id);
    if (!unit?.alive) continue;
    G.activeId = unit.id;
    inspectedId = unit.id;
    preMove = null;
    armedSkill = null;
    renderAll();
    await sleep(unit.side === 'enemy' ? 380 : 120);
    if (token !== battleToken) return;
    if (!startOfTurnEffects(unit)) { renderAll(); await sleep(520); continue; }
    if (checkEnd(G)) return endBattle(checkEnd(G));

    if (unit.side === 'enemy') {
      G.phase = 'anim';
      renderAll();
      const plan = planEnemyTurn(G, unit);
      if (plan.tile && (plan.tile.x !== unit.x || plan.tile.y !== unit.y)) {
        unit.movedTiles = Math.max(0, (plan.tile.path?.length || 1) - 1);
        await animateMove(unit, plan.tile.path);
        onEnterTile(unit);
      }
      if (token !== battleToken) return;
      await executeAction(unit, plan.action);
      renderAll();
      await sleep(240);
    } else {
      // Player turn: hand control to input handlers.
      G.phase = 'move';
      reachableCache = reachable(G, unit);
      cursor = { x: unit.x, y: unit.y };
      sfx.select();
      renderAll();
      return;
    }
  }
}

function onEnterTile(unit) {
  const ch = G.terrain[unit.y][unit.x];
  if (ch === 'C' && !G.chestsOpened.has(key(unit.x, unit.y))) {
    G.chestsOpened.add(key(unit.x, unit.y));
    G.terrain[unit.y][unit.x] = '.';
    if (unit.side === 'player') {
      G.gold += 60;
      G.potions += 1;
      sfx.chest();
      floater(unit.x, unit.y, '🪙 +60 · 🧪 +1', '#ffd166', 21);
      log(`${unit.name} opens the supply chest: +60 gold and a potion!`, 'good');
    } else {
      log(`${unit.name} smashes the supply chest. The supplies are lost.`, 'bad');
    }
    renderHeader();
  }
}

async function finishPlayerAction() {
  G.phase = 'anim';
  armedSkill = null;
  renderAll();
  await sleep(200);
  advanceTurns(battleToken);
}

function endBattle(result) {
  if (G.over) return;
  G.over = result;
  G.phase = 'over';
  renderAll();
  if (result === 'victory') {
    sfx.victory();
    banner('⚑ VICTORY ⚑');
    for (const h of living(G, 'player')) burst(h.x, h.y, '#ffd166', 22, 130);
    const par = G.map.par;
    const stars = G.round <= par ? 3 : G.round <= par + 3 ? 2 : 1;
    campaignStars[G.mapIndex] = Math.max(campaignStars[G.mapIndex] || 0, stars);
    campaignGold += G.gold + 50;
    roster = snapshotRoster(G);
    saveCampaign();
    setTimeout(() => showVictory(stars), SHOT ? 60 : 1400);
  } else {
    sfx.defeat();
    banner('THE BANNER FALLS');
    setTimeout(showDefeat, 1400);
  }
}

function startBattle(mapIndex) {
  battleToken += 1;
  G = createBattle(mapIndex, roster, difficulty);
  G.phase = 'anim';
  G.queue = buildQueue(G);
  threatOn = false;
  armedSkill = null;
  preMove = null;
  view.floaters = []; view.particles = []; view.projectiles = []; view.positions.clear();
  $('overlay').className = '';
  $('overlay').innerHTML = '';
  $('mapline').textContent = `${G.map.name} — ${DIFFICULTIES[difficulty].name}`;
  $('objective').textContent = `⚑ Objective: ${G.map.objective}`;
  log(`⚑ ${G.map.name}. ${G.map.intro}`, 'warn');
  renderAll();
  banner(G.map.name.toUpperCase());
  if (!SHOT) setTimeout(() => advanceTurns(battleToken), 900);
}

// ---------------------------------------------------------------- UI rendering
function renderHeader() {
  if (!G) return;
  $('round').textContent = G.round;
  $('gold').textContent = campaignGold + G.gold;
  $('foes').textContent = living(G, 'enemy').length;
  // Turn order: active first, then the rest of this round's queue.
  const order = [G.activeId, ...G.queue].filter((id) => id != null)
    .map((id) => G.units.find((u) => u.id === id)).filter((u) => u?.alive).slice(0, 9);
  $('turnorder').innerHTML = order.map((u, i) => `
    <div class="turn-chip ${u.side} ${i === 0 ? 'now' : ''}" title="${u.name} · ${CLASSES[u.cls].name} · SPD ${u.spd} · HP ${u.hp}/${u.maxhp}">
      <div class="g" style="color:${CLASSES[u.cls].trim}">${CLASSES[u.cls].glyph}</div>
      <div class="n">${u.name.split(' ')[0]}</div>
    </div>`).join('');
}

function statusLine(u) {
  const bits = [];
  if (u.shield > 0) bits.push(`🛡 Shield ${u.shield}`);
  if (u.poison > 0) bits.push(`☠ Poison ${u.poison} turns`);
  if (u.burn > 0) bits.push(`🔥 Burning ${u.burn}`);
  if (u.stun > 0) bits.push('💫 Stunned');
  if (u.brace > 0) bits.push('⛨ Guarding +4 DEF');
  if (u.vanish > 0) bits.push('◐ Vanished');
  const t = terrainAt(G, u.x, u.y);
  bits.push(`📍 ${t.name}${t.def ? ` (+${t.def} DEF)` : ''}${t.evade ? ` (+${t.evade} evade)` : ''}${t.high ? ' (+10 hit)' : ''}${t.heal ? ` (heals ${t.heal})` : ''}`);
  return bits.join(' · ');
}

function renderUnitCard() {
  const u = G.units.find((x) => x.id === (inspectedId ?? G.activeId)) || active();
  if (!u) { $('unit-card').innerHTML = ''; return; }
  const c = CLASSES[u.cls];
  const isActive = u.id === G.activeId;
  $('unit-card').innerHTML = `
    <div class="u-head">
      <div class="u-glyph" style="background:${c.color}">${c.glyph}</div>
      <div>
        <div class="u-name">${u.name} ${isActive ? '<span style="color:#ffd166">▶ acting</span>' : ''}</div>
        <div class="u-class">Lv ${u.level} ${c.name} · ${u.side === 'player' ? 'Your hero' : 'Enemy'}${u.boss ? ' · ★ BOSS' : ''}</div>
      </div>
    </div>
    <div class="u-hpbar"><div class="u-hpfill" style="width:${Math.max(0, u.hp / u.maxhp * 100)}%"></div>
      <div class="u-hptext">HP ${u.hp} / ${u.maxhp}${u.shield ? ` · 🛡 ${u.shield}` : ''}</div></div>
    <div class="u-stats">
      <div>ATK<b>${u.atk}</b></div><div>DEF<b>${u.def}</b></div>
      <div>SPD<b>${u.spd}</b></div><div>MOVE<b>${u.move}</b></div>
      <div>RANGE<b>${u.range[0]}–${u.range[1]}</b></div><div>CRIT<b>${u.crit}%</b></div>
      <div>KILLS<b>${u.kills}</b></div><div>XP<b>${u.side === 'player' ? u.xp + '/100' : '—'}</b></div>
    </div>
    ${u.side === 'player' ? `<div class="u-xp"><div class="u-xpfill" style="width:${u.xp}%"></div></div>` : ''}
    <div class="u-status">${statusLine(u)}</div>
    <div style="font-size:12.5px;color:#c9b48a;font-style:italic">${c.blurb}</div>`;
}

function renderActions() {
  const u = active();
  const box = $('actions');
  if (!u || u.side !== 'player' || !['move', 'action', 'skill'].includes(G.phase)) { box.innerHTML = ''; return; }
  box.innerHTML = u.skills.map((id) => {
    const s = SKILLS[id];
    const cd = u.cds[id] || 0;
    return `<button class="skill-btn ${armedSkill === id ? 'armed' : ''}" data-skill="${id}" ${cd > 0 ? 'disabled' : ''}>
      <span class="s-meta">range ${s.range[0]}–${s.range[1]} · ${cd > 0 ? `⏳ ${cd} turns` : `cooldown ${s.cd}`}</span>
      <span class="s-name">${s.icon} ${s.name}</span>
      <div class="s-desc">${s.desc}</div>
    </button>`;
  }).join('');
  box.querySelectorAll('[data-skill]').forEach((btn) =>
    btn.addEventListener('click', () => armSkill(btn.dataset.skill)));
}

function renderControls() {
  const u = active();
  const playerTurn = u?.side === 'player' && ['move', 'action', 'skill'].includes(G.phase);
  $('btn-end').disabled = !playerTurn;
  $('btn-undo').disabled = !(playerTurn && preMove && G.phase === 'action');
  $('btn-potion').disabled = !(playerTurn && G.potions > 0 && u.hp < u.maxhp);
  $('btn-potion').textContent = `🧪 Potion ×${G ? G.potions : 0}`;
  $('btn-threat').classList.toggle('on', threatOn);
  $('btn-sound').textContent = isMuted() ? '🔇' : '🔊';
  const hint = $('hint');
  if (!G || G.over) hint.textContent = '';
  else if (G.phase === 'move' && u) hint.textContent = `${u.name}: click a blue tile to move, a red foe to strike now, or use a skill.`;
  else if (G.phase === 'action' && u) hint.textContent = `${u.name}: strike a foe in red, use a skill, drink a potion — or Guard & end.`;
  else if (G.phase === 'skill' && armedSkill) hint.textContent = `${SKILLS[armedSkill].name}: choose a target (Esc to cancel).`;
  else if (u?.side === 'enemy') hint.textContent = `${u.name} is acting…`;
  else hint.textContent = '';
}

function renderLog() {
  if (!G) return;
  $('log').innerHTML = G.log.map((l) => `<div class="${l.kind}">${l.text}</div>`).join('');
}

function renderAll() {
  if (!G) return;
  renderHeader();
  renderUnitCard();
  renderActions();
  renderControls();
  renderLog();
  updateForecast();
}

// Forecast panel: exact numbers for whatever the cursor is threatening.
function updateForecast() {
  const box = $('forecast');
  const u = active();
  if (!G || !u || u.side !== 'player' || !hover || G.over) { box.classList.add('hidden'); return; }
  const target = unitAt(G, hover.x, hover.y);
  const skillId = armedSkill;
  const s = skillId ? SKILLS[skillId] : null;
  let html = '';
  if (s?.type === 'aoe') {
    const victims = G.units.filter((v) => v.alive && v.side !== u.side &&
      Math.abs(v.x - hover.x) <= 1 && Math.abs(v.y - hover.y) <= 1);
    const d = dist(u, hover);
    if (d >= s.range[0] && d <= s.range[1]) {
      html = `<h3>${s.icon} ${s.name.toUpperCase()} — 3×3 BLAST</h3>` +
        (victims.length ? victims.map((v) => {
          const f = forecast(G, u, v, { skill: skillId });
          return `<div class="f-row"><span>${v.name} (HP ${v.hp})</span><b class="${f.lethal ? 'lethal' : ''}">${f.dmg} dmg${f.lethal ? ' ☠ LETHAL' : ''}</b></div>`;
        }).join('') : '<div class="f-row"><span>No foes in the blast</span><b>—</b></div>') +
        '<div class="f-note">Area skills always hit. Click to unleash.</div>';
    }
  } else if (target && target.side !== u.side && target.vanish === 0) {
    const range = s ? s.range : u.range;
    const d = dist(u, target);
    if (d >= range[0] && d <= range[1] && (!s || s.target === 'enemy')) {
      const f = forecast(G, u, target, skillId ? { skill: skillId } : {});
      html = `<h3>⚔ FORECAST — ${u.name} → ${target.name}</h3>
        <div class="f-row"><span>Damage</span><b class="${f.lethal ? 'lethal' : ''}">${f.dmg}${f.lethal ? ' ☠ LETHAL' : ''}</b></div>
        <div class="f-row"><span>Hit chance</span><b>${f.hit}%</b></div>
        <div class="f-row"><span>Critical (×1.5)</span><b>${f.crit}%</b></div>
        ${f.counter ? `<div class="f-row"><span>Counterattack</span><b class="${f.counter.lethal ? 'lethal' : ''}">${f.counter.dmg} dmg · ${f.counter.hit}%${f.counter.lethal ? ' ☠' : ''}</b></div>`
          : '<div class="f-row"><span>Counterattack</span><b>none</b></div>'}
        <div class="f-note">${target.name} stands on ${f.terrainName}${f.terrainDef ? ` (+${f.terrainDef} DEF)` : ''}${f.evade ? ` (+${f.evade} evade)` : ''}${f.highGround ? ' · you hold high ground (+10 hit)' : ''}${f.walled ? ' · shield-walled ally (−2 dmg)' : ''}. A miss will say why.</div>`;
    }
  } else if (s && (s.type === 'heal' || s.type === 'shieldAlly') && target && target.side === u.side) {
    const d = dist(u, target);
    if (d >= s.range[0] && d <= s.range[1]) {
      html = `<h3>${s.icon} ${s.name.toUpperCase()} → ${target.name}</h3>
        <div class="f-row"><span>${s.type === 'heal' ? 'Healing' : 'Shield'}</span><b>+${s.power}${s.type === 'heal' ? ' HP' : ''}</b></div>
        <div class="f-note">Click to cast. Grants XP.</div>`;
    }
  }
  if (html) { box.innerHTML = html; box.classList.remove('hidden'); }
  else box.classList.add('hidden');
}

// ---------------------------------------------------------------- player input
async function armSkill(skillId) {
  const u = active();
  if (!u || u.side !== 'player') return;
  const s = SKILLS[skillId];
  if ((u.cds[skillId] || 0) > 0) return;
  if (s.target === 'self') {
    G.phase = 'anim';
    renderAll();
    await performSkill(u, skillId);
    u.acted = true;
    finishPlayerAction();
    return;
  }
  armedSkill = armedSkill === skillId ? null : skillId;
  G.phase = armedSkill ? 'skill' : (preMove ? 'action' : 'move');
  sfx.select();
  renderAll();
}

async function playerMoveTo(tile) {
  const u = active();
  G.phase = 'anim';
  preMove = { x: u.x, y: u.y };
  renderAll();
  u.movedTiles = Math.max(0, tile.path.length - 1);
  await animateMove(u, tile.path);
  onEnterTile(u);
  G.phase = 'action';
  cursor = { x: u.x, y: u.y };
  renderAll();
}

async function handleTileClick(x, y) {
  if (!G || G.over) return;
  const clicked = unitAt(G, x, y);
  if (clicked) { inspectedId = clicked.id; renderUnitCard(); }
  const u = active();
  if (!u || u.side !== 'player' || !['move', 'action', 'skill'].includes(G.phase)) return;

  if (G.phase === 'skill' && armedSkill) {
    const s = SKILLS[armedSkill];
    const d = Math.abs(x - u.x) + Math.abs(y - u.y);
    if (d < s.range[0] || d > s.range[1]) return;
    if (s.type === 'aoe') {
      const skillId = armedSkill;
      G.phase = 'anim'; renderAll();
      await performSkill(u, skillId, null, { x, y });
      u.acted = true;
      finishPlayerAction();
    } else if (clicked && ((s.target === 'enemy' && clicked.side !== u.side && clicked.vanish === 0) ||
        (s.target === 'ally' && clicked.side === u.side))) {
      const skillId = armedSkill;
      G.phase = 'anim'; renderAll();
      await performSkill(u, skillId, clicked);
      u.acted = true;
      finishPlayerAction();
    }
    return;
  }

  // Strike a foe in range (before or after moving).
  if (clicked && clicked.side !== u.side && clicked.vanish === 0) {
    const d = dist(u, clicked);
    if (d >= u.range[0] && d <= u.range[1]) {
      G.phase = 'anim'; renderAll();
      await performStrike(u, clicked);
      u.acted = true;
      finishPlayerAction();
      return;
    }
    log(`${clicked.name} is out of ${u.name}'s range (${u.range[0]}–${u.range[1]}); distance ${d}.`, 'warn');
    return;
  }
  // Move.
  if (G.phase === 'move') {
    const tile = reachableCache.get(key(x, y));
    if (tile && (x !== u.x || y !== u.y)) await playerMoveTo(tile);
    else if (tile) { // clicked own tile: stay and act
      preMove = { x: u.x, y: u.y };
      u.movedTiles = 0;
      G.phase = 'action';
      renderAll();
    }
  }
}

canvas.addEventListener('mousemove', (e) => {
  const r = canvas.getBoundingClientRect();
  const x = Math.floor((e.clientX - r.left) / r.width * 12);
  const y = Math.floor((e.clientY - r.top) / r.height * 9);
  if (!hover || hover.x !== x || hover.y !== y) {
    hover = { x, y };
    cursor = { x, y };
    const u = unitAt(G, x, y);
    if (u && G.phase !== 'skill') { inspectedId = u.id; renderUnitCard(); }
    updateForecast();
  }
});
canvas.addEventListener('mouseleave', () => { hover = null; updateForecast(); });
canvas.addEventListener('click', (e) => {
  const r = canvas.getBoundingClientRect();
  const x = Math.floor((e.clientX - r.left) / r.width * 12);
  const y = Math.floor((e.clientY - r.top) / r.height * 9);
  cursor = { x, y };
  handleTileClick(x, y);
});
canvas.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (armedSkill) { armedSkill = null; G.phase = preMove ? 'action' : 'move'; renderAll(); }
});

$('btn-end').addEventListener('click', async () => {
  const u = active();
  if (!u || u.side !== 'player' || G.phase === 'anim') return;
  G.phase = 'anim'; renderAll();
  await executeAction(u, { kind: 'wait' });
  finishPlayerAction();
});
$('btn-undo').addEventListener('click', () => {
  const u = active();
  if (!u || !preMove || G.phase !== 'action') return;
  u.x = preMove.x; u.y = preMove.y; u.movedTiles = 0;
  preMove = null;
  G.phase = 'move';
  reachableCache = reachable(G, u);
  sfx.select();
  renderAll();
});
$('btn-potion').addEventListener('click', async () => {
  const u = active();
  if (!u || u.side !== 'player' || G.potions <= 0 || G.phase === 'anim') return;
  G.phase = 'anim'; renderAll();
  await executeAction(u, { kind: 'potion' });
  finishPlayerAction();
});
$('btn-threat').addEventListener('click', () => { threatOn = !threatOn; renderControls(); });
$('btn-sound').addEventListener('click', () => { setMuted(!isMuted()); renderControls(); });
$('btn-help').addEventListener('click', showHelp);

document.addEventListener('keydown', (e) => {
  if (!G) return;
  const k = e.key.toLowerCase();
  if (k === 'arrowup' || k === 'w') cursor.y = Math.max(0, cursor.y - 1);
  else if (k === 'arrowdown' || k === 's') cursor.y = Math.min(8, cursor.y + 1);
  else if (k === 'arrowleft' || k === 'a') cursor.x = Math.max(0, cursor.x - 1);
  else if (k === 'arrowright' || k === 'd') cursor.x = Math.min(11, cursor.x + 1);
  else if (k === 'enter' || k === ' ') { hover = { ...cursor }; handleTileClick(cursor.x, cursor.y); e.preventDefault(); return; }
  else if (k === 'escape') {
    if (armedSkill) { armedSkill = null; G.phase = preMove ? 'action' : 'move'; renderAll(); }
    else if ($('overlay').classList.contains('show') && G.phase !== 'title') { $('overlay').className = ''; $('overlay').innerHTML = ''; }
    return;
  }
  else if (k === 'e') { $('btn-end').click(); return; }
  else if (k === 'r') { threatOn = !threatOn; renderControls(); return; }
  else if (k === 'm') { setMuted(!isMuted()); renderControls(); return; }
  else if (k === 'h') { showHelp(); return; }
  else if (k === '1' || k === '2') {
    const u = active();
    if (u?.side === 'player' && u.skills[Number(k) - 1]) armSkill(u.skills[Number(k) - 1]);
    return;
  } else return;
  hover = { ...cursor };
  const u = unitAt(G, cursor.x, cursor.y);
  if (u) { inspectedId = u.id; renderUnitCard(); }
  updateForecast();
  e.preventDefault();
});

// ---------------------------------------------------------------- overlays
function showOverlay(html) {
  const o = $('overlay');
  o.innerHTML = `<div class="sheet">${html}</div>`;
  o.className = 'show';
}
function hideOverlay() { $('overlay').className = ''; $('overlay').innerHTML = ''; }

function saveCampaign() {
  try {
    localStorage.setItem('ashen-banner-save', JSON.stringify({ roster, difficulty, campaignGold, campaignStars }));
  } catch { /* private mode: campaign simply will not persist */ }
}
function loadCampaign() {
  try {
    const raw = localStorage.getItem('ashen-banner-save');
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

function showTitle() {
  G = createBattle(0, roster, difficulty);
  G.phase = 'title';
  $('mapline').textContent = 'A turn-based tactics campaign in three battles';
  $('objective').textContent = '⚑ Six heroes. Three battles. One banner.';
  renderAll();
  const saved = loadCampaign();
  const rosterHtml = roster.map((r) => {
    const c = CLASSES[r.cls];
    return `<div class="roster-chip"><div class="g" style="color:${c.trim}">${c.glyph}</div>
      <div class="n">${r.name}</div><div class="c">Lv ${r.level} ${c.name}</div></div>`;
  }).join('');
  const mapsHtml = MAPS.map((m, i) => `<div class="map-card"><h4>${m.name}</h4>
    <p>${m.objective}</p><p>${campaignStars[i] ? `<span class="done">${'★'.repeat(campaignStars[i])}${'☆'.repeat(3 - campaignStars[i])} cleared</span>` : `Par ${m.par} rounds`}</p></div>`).join('');
  showOverlay(`
    <div class="flag">⚑</div>
    <h2>ASHEN BANNER</h2>
    <div class="sub">— T A C T I C S —</div>
    <p class="story">The Ashen Warlord's raiders have burned the tollhouse, seized the ruins of Vesskar,
    and raised their banner on the basalt steps. Command six heroes — knight, spearman, archer, mage,
    cleric and rogue — through three battles where <b>terrain, turn order and exact damage forecasts</b>
    decide who walks home. Heroes level up and carry their scars between maps.</p>
    <div class="roster-row">${rosterHtml}</div>
    <div class="diff-row">${Object.entries(DIFFICULTIES).map(([k, d]) => `
      <button class="diff-card ${difficulty === k ? 'sel' : ''}" data-diff="${k}">
        <h4>${d.name}</h4><p>${d.note}</p><p>🧪 ${d.potions} potions</p>
      </button>`).join('')}</div>
    <div class="map-row">${mapsHtml}</div>
    <button class="big-btn" id="btn-start">⚔ BEGIN THE CAMPAIGN</button>
    ${saved && saved.roster?.some((r) => r.level > 1) ? '<button class="ghost-btn" id="btn-continue">Continue saved campaign</button>' : ''}
    <button class="ghost-btn" id="btn-how">How to play</button>
    <p class="sub" style="margin-top:16px">Mouse + keyboard · sound on for steel and ember · progress saves in your browser</p>`);
  $('overlay').querySelectorAll('[data-diff]').forEach((b) => b.addEventListener('click', () => {
    difficulty = b.dataset.diff;
    showTitle();
  }));
  $('btn-start').addEventListener('click', () => {
    roster = freshRoster();
    campaignGold = 0;
    campaignStars = [];
    sfx.turn();
    startBattle(0);
  });
  $('btn-how').addEventListener('click', showHelp);
  const cont = $('btn-continue');
  if (cont) cont.addEventListener('click', () => {
    roster = saved.roster; difficulty = saved.difficulty || 'classic';
    campaignGold = saved.campaignGold || 0; campaignStars = saved.campaignStars || [];
    const next = campaignStars.findIndex((s) => !s);
    startBattle(next === -1 ? 2 : Math.min(2, campaignStars.filter(Boolean).length));
  });
}

function showHelp() {
  showOverlay(`
    <div class="flag">⚑</div>
    <h2 style="font-size:32px">HOW TO PLAY</h2>
    <div class="sub">Everything the forecast promises, the strike delivers.</div>
    <ul class="help">${HOW_TO.map((h) => `<li>${h}</li>`).join('')}
      <li><b>Keys:</b> arrows/WASD move the cursor, Enter confirms, 1–2 arm skills, E guards &amp; ends the turn, R shows enemy threat, M mutes, Esc cancels.</li>
      <li><b>Terrain:</b> ${Object.values(TERRAIN).map((t) => `${t.name}`).join(' · ')} — hover any unit to see its tile's bonuses in the panel.</li>
    </ul>
    <button class="big-btn" id="btn-close-help">BACK TO BATTLE</button>`);
  $('btn-close-help').addEventListener('click', () => {
    if (G?.phase === 'title') showTitle(); else hideOverlay();
  });
}

function showVictory(stars) {
  const heroes = G.units.filter((u) => u.side === 'player');
  const last = G.mapIndex >= MAPS.length - 1;
  const rows = heroes.map((h) => `<tr><td>${CLASSES[h.cls].glyph} ${h.name}</td><td>Lv ${h.level}</td>
    <td>${h.alive ? `HP ${h.hp}/${h.maxhp}` : 'Fallen (recovers)'}</td><td>${h.kills} kills</td>
    <td>${h.dealt} dmg</td><td>${h.healed ? h.healed + ' healed' : ''}</td></tr>`).join('');
  showOverlay(`
    <div class="flag">⚑</div>
    <h2 style="font-size:36px">${last ? 'THE WAR IS WON' : 'VICTORY'}</h2>
    <div class="stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</div>
    <p class="story">${last
      ? 'The Ashen Banner burns on the basalt steps, and the ford, the ruins and the road home are free again. Your six heroes are sung of in every village from here to Vesskar.'
      : `${G.map.name} is yours in ${G.round} rounds (par ${G.map.par}). The heroes rest, mend their gear, and march on — levels, XP and gold carry over.`}</p>
    <table class="score"><tr><th>HERO</th><th>LEVEL</th><th>STATE</th><th></th><th></th><th></th></tr>${rows}</table>
    <p class="sub">🪙 Treasury: ${campaignGold} gold · Campaign stars: ${campaignStars.reduce((a, b) => a + (b || 0), 0)} / 9</p>
    ${last
      ? '<button class="big-btn" id="btn-again">⚔ NEW CAMPAIGN</button>'
      : `<button class="big-btn" id="btn-next">MARCH TO ${MAPS[G.mapIndex + 1].name.toUpperCase()} →</button>
         <button class="ghost-btn" id="btn-replay">Replay this map</button>`}`);
  if (last) $('btn-again').addEventListener('click', showTitle);
  else {
    $('btn-next').addEventListener('click', () => startBattle(G.mapIndex + 1));
    $('btn-replay').addEventListener('click', () => startBattle(G.mapIndex));
  }
}

function showDefeat() {
  showOverlay(`
    <div class="flag" style="color:#8a8f98">⚑</div>
    <h2 style="font-size:36px;color:#cfd6de">THE BANNER FALLS</h2>
    <p class="story">Round ${G.round} of ${G.map.name}, and no hero remains standing. But banners can be
    raised again: your heroes keep every level they earned. Reconsider the terrain — forests and forts
    are worth more than pride — check the forecast before every strike, and press R to see where the
    enemy can reach before you end a turn there.</p>
    <button class="big-btn" id="btn-retry">↻ RETRY ${G.map.name.toUpperCase()}</button>
    <button class="ghost-btn" id="btn-title2">Back to title</button>`);
  roster = snapshotRoster(G); // levels earned in defeat are kept
  $('btn-retry').addEventListener('click', () => startBattle(G.mapIndex));
  $('btn-title2').addEventListener('click', showTitle);
}

// ---------------------------------------------------------------- screenshot scenes
// ?shot=cover|skill|victory stages a real mid-battle moment for the entry screenshots.
function stageShot(kind) {
  difficulty = 'classic';
  if (kind === 'skill') {
    roster = freshRoster().map((r) => ({ ...r, level: 4, bonus: { hp: 9, atk: 5, def: 2, spd: 1 } }));
    startBattle(2);
    battleToken += 1; // freeze the async turn loop; we stage by hand
    const place = (name, x, y, hp) => { const u = G.units.find((v) => v.name === name); u.x = x; u.y = y; if (hp) u.hp = hp; return u; };
    place('Ser Brannic', 6, 4); place('Pella', 6, 3); place('Wren', 5, 6);
    const odile = place('Odile', 7, 5); place('Brother Tam', 5, 4); place('Sable', 7, 6);
    G.round = 5; G.gold = 120;
    G.units.filter((u) => u.side === 'enemy').forEach((u) => { u.hp = Math.max(6, u.hp - 9); });
    G.activeId = odile.id;
    G.queue = buildQueue(G).filter((id) => id !== odile.id);
    G.phase = 'skill';
    armedSkill = 'fireball';
    hover = { x: 9, y: 4 };
    cursor = { x: 9, y: 4 };
    inspectedId = odile.id;
    log('Odile gathers the emberfall above the Warlord’s guard…', 'warn');
    log('⚠ The Warlord’s knives arrive from the flanks!', 'warn');
    log('Sable poisons the Banner Brute (☠ 2 turns).', 'good');
    renderAll();
    return;
  }
  if (kind === 'victory') {
    roster = freshRoster().map((r, i) => ({ ...r, level: 3 + (i % 2), xp: 40 + i * 9, bonus: { hp: 7, atk: 4, def: 1, spd: 1 } }));
    startBattle(1);
    battleToken += 1;
    G.round = 7;
    G.units.filter((u) => u.side === 'enemy').forEach((u) => { u.alive = false; u.hp = 0; });
    G.units.filter((u) => u.side === 'player').forEach((u, i) => { u.kills = [2, 1, 2, 1, 0, 1][i]; u.dealt = [46, 31, 38, 44, 12, 29][i]; u.hp = u.maxhp - [6, 9, 3, 5, 2, 8][i]; });
    G.units.find((u) => u.name === 'Brother Tam').healed = 36;
    G.gold = 105;
    campaignGold = 165;
    G.over = 'victory';
    G.phase = 'over';
    campaignStars = [3, 3];
    roster = snapshotRoster(G);
    renderAll();
    showVictory(3);
    return;
  }
  // cover: round 3 at the ford, knight about to charge, forecast open
  roster = freshRoster().map((r) => ({ ...r, level: 2, xp: 55, bonus: { hp: 3, atk: 2, def: 0, spd: 0 } }));
  startBattle(0);
  battleToken += 1;
  const place = (name, x, y, hp) => { const u = G.units.find((v) => v.name === name); u.x = x; u.y = y; if (hp) u.hp = hp; return u; };
  const brannic = place('Ser Brannic', 6, 4);
  place('Pella', 6, 3); place('Wren', 4, 6); place('Odile', 4, 2);
  place('Brother Tam', 5, 5); place('Sable', 7, 5);
  const brute = G.units.find((u) => u.name === 'Odo the Wide');
  brute.x = 7; brute.y = 4; brute.hp = 26; brute.poison = 2;
  G.units.filter((u) => u.side === 'enemy' && u.id !== brute.id).forEach((u) => { u.hp = Math.max(8, u.hp - 7); });
  brannic.shield = 8;
  G.round = 3; G.gold = 45;
  G.activeId = brannic.id;
  G.queue = buildQueue(G).filter((id) => id !== brannic.id);
  G.phase = 'move';
  reachableCache = reachable(G, brannic);
  hover = { x: 7, y: 4 };
  cursor = { x: 7, y: 4 };
  inspectedId = brannic.id;
  log('Sable poisons Odo the Wide (☠ 2 turns).', 'good');
  log('Wren crits the Raider archer for 14!', 'good');
  log('Ser Brannic raises his Shield Wall (🛡 8).', 'info');
  renderAll();
}

// ---------------------------------------------------------------- main loop
function frame(now) {
  view.time = now;
  view.particles = view.particles.filter((p) => {
    const age = (now - p.born) / 1000;
    p.x += p.vx / 60; p.y += p.vy / 60; p.vy += 260 / 60;
    return now - p.born < p.life;
  });
  view.floaters = view.floaters.filter((f) => now - f.born < f.life);
  view.shake = Math.max(0, view.shake - 0.55);
  if (G) {
    const u = active();
    const playerPhase = u?.side === 'player' && ['move', 'action', 'skill'].includes(G.phase);
    let attackTiles = null, skillTiles = null, aoePreview = null, path = null;
    if (playerPhase && G.phase === 'action') attackTiles = rangeTiles(u.x, u.y, u.range);
    if (playerPhase && G.phase === 'move') {
      attackTiles = rangeTiles(u.x, u.y, u.range).filter((t) => {
        const occ = unitAt(G, t.x, t.y);
        return occ && occ.side !== u.side;
      });
      if (hover && reachableCache.has(key(hover.x, hover.y))) path = reachableCache.get(key(hover.x, hover.y)).path;
    }
    if (playerPhase && G.phase === 'skill' && armedSkill) {
      const s = SKILLS[armedSkill];
      skillTiles = rangeTiles(u.x, u.y, s.range);
      if (s.type === 'aoe' && hover) {
        aoePreview = [];
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const x = hover.x + dx, y = hover.y + dy;
          if (x >= 0 && y >= 0 && x < 12 && y < 9) aoePreview.push({ x, y });
        }
      }
    }
    drawBoard(ctx, G, {
      ...view,
      reachable: playerPhase && G.phase === 'move' ? reachableCache : null,
      attackTiles, skillTiles, aoePreview, path,
      threat: threatOn && !G.over ? threatTiles(G) : null,
      cursor: G.phase === 'title' || G.over ? null : cursor,
    });
  }
  requestAnimationFrame(frame);
}

if (SHOT) stageShot(SHOT);
else showTitle();
requestAnimationFrame(frame);
