// Ashen Banner Tactics — canvas renderer: terrain, unit silhouettes, overlays, effects.
// Every sprite is drawn with vector shapes; there are no image assets to load.

import { COLS, ROWS, TILE, TERRAIN, CLASSES } from './data.js';
import { key } from './engine.js';

export const BOARD_W = COLS * TILE;
export const BOARD_H = ROWS * TILE;

// Deterministic per-tile jitter so decoration never flickers between frames.
function hash(x, y, salt = 0) {
  let h = (x * 374761393 + y * 668265263 + salt * 2246822519) >>> 0;
  h = (h ^ (h >> 13)) * 1274126177 >>> 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

function tileBase(ctx, ch, x, y, time) {
  const t = TERRAIN[ch];
  const px = x * TILE, py = y * TILE;
  ctx.fillStyle = (x + y) % 2 === 0 ? t.tint : t.tint2;
  ctx.fillRect(px, py, TILE, TILE);
  // Ground speckle.
  ctx.fillStyle = 'rgba(0,0,0,0.10)';
  for (let i = 0; i < 5; i++) {
    const sx = px + 6 + hash(x, y, i) * (TILE - 12);
    const sy = py + 6 + hash(x, y, i + 9) * (TILE - 12);
    ctx.fillRect(sx, sy, 3, 2);
  }
  if (ch === '.' || ch === 'F') { // grass tufts
    ctx.strokeStyle = 'rgba(46,74,32,0.55)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 4; i++) {
      const gx = px + 8 + hash(x, y, i + 20) * (TILE - 16);
      const gy = py + 14 + hash(x, y, i + 30) * (TILE - 20);
      ctx.beginPath();
      ctx.moveTo(gx, gy); ctx.lineTo(gx - 3, gy - 7);
      ctx.moveTo(gx + 3, gy); ctx.lineTo(gx + 4, gy - 8);
      ctx.stroke();
    }
  }
  if (ch === '=') { // road stones
    ctx.fillStyle = 'rgba(90,72,48,0.35)';
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.ellipse(px + 10 + hash(x, y, i + 40) * 44, py + 10 + hash(x, y, i + 50) * 44, 6, 4, hash(x, y, i), 0, 7);
      ctx.fill();
    }
  }
  if (ch === '~') { // animated river
    const grad = ctx.createLinearGradient(px, py, px + TILE, py + TILE);
    grad.addColorStop(0, '#457b9c'); grad.addColorStop(1, '#2f5b78');
    ctx.fillStyle = grad; ctx.fillRect(px, py, TILE, TILE);
    ctx.strokeStyle = 'rgba(200,235,255,0.5)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const wy = py + 12 + i * 18 + Math.sin(time / 700 + x + i * 2) * 2;
      ctx.beginPath();
      ctx.moveTo(px + 6, wy);
      ctx.quadraticCurveTo(px + 20, wy - 5, px + 34, wy);
      ctx.quadraticCurveTo(px + 48, wy + 5, px + 58, wy);
      ctx.stroke();
    }
  }
  if (ch === 'F') { // cinderwood pines, some ember-tipped
    for (const [ox, oy, s] of [[18, 40, 1], [42, 34, 0.8], [30, 50, 0.65]]) {
      const cx = px + ox, cy = py + oy;
      ctx.fillStyle = '#5a4030'; ctx.fillRect(cx - 2, cy - 4, 4, 8);
      for (let layer = 0; layer < 3; layer++) {
        const w = (20 - layer * 5) * s, top = cy - 12 - layer * 10 * s;
        ctx.fillStyle = layer === 2 ? '#3d6b34' : '#33592c';
        ctx.beginPath();
        ctx.moveTo(cx - w / 2, top + 14 * s); ctx.lineTo(cx, top); ctx.lineTo(cx + w / 2, top + 14 * s);
        ctx.closePath(); ctx.fill();
      }
      if (hash(x, y, ox) > 0.55) { ctx.fillStyle = '#ff9a3c'; ctx.beginPath(); ctx.arc(cx, cy - 34 * s, 2.4, 0, 7); ctx.fill(); }
    }
  }
  if (ch === 'H') { // high ground: stepped rock + peak marker
    ctx.fillStyle = 'rgba(70,58,38,0.35)';
    ctx.beginPath(); ctx.moveTo(px + 6, py + 54); ctx.lineTo(px + 32, py + 14); ctx.lineTo(px + 58, py + 54); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c9b586';
    ctx.beginPath(); ctx.moveTo(px + 14, py + 54); ctx.lineTo(px + 32, py + 22); ctx.lineTo(px + 50, py + 54); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff6dd';
    ctx.beginPath(); ctx.moveTo(px + 26, py + 33); ctx.lineTo(px + 32, py + 22); ctx.lineTo(px + 38, py + 33); ctx.lineTo(px + 32, py + 29); ctx.closePath(); ctx.fill();
  }
  if (ch === 'R') { // broken columns and rubble
    ctx.fillStyle = '#9a968c';
    ctx.fillRect(px + 12, py + 18, 9, 30); ctx.fillRect(px + 10, py + 14, 13, 6);
    ctx.fillStyle = '#87837a';
    ctx.fillRect(px + 40, py + 30, 9, 18); ctx.fillRect(px + 38, py + 26, 13, 6);
    ctx.fillStyle = 'rgba(60,58,52,0.5)';
    ctx.beginPath(); ctx.ellipse(px + 32, py + 54, 16, 5, 0, 0, 7); ctx.fill();
  }
  if (ch === 'T') { // watch fort
    ctx.fillStyle = '#a39a8a'; ctx.fillRect(px + 10, py + 16, 44, 38);
    ctx.fillStyle = '#8d8474';
    for (let i = 0; i < 4; i++) ctx.fillRect(px + 10 + i * 12, py + 8, 8, 10);
    ctx.fillStyle = '#5e4632'; ctx.fillRect(px + 26, py + 36, 12, 18);
    ctx.fillStyle = '#ffd166'; ctx.fillRect(px + 17, py + 26, 6, 8); ctx.fillRect(px + 42, py + 26, 6, 8);
    ctx.fillStyle = '#b03a3a';
    ctx.beginPath(); ctx.moveTo(px + 32, py + 8); ctx.lineTo(px + 32, py - 2 + 4); ctx.lineTo(px + 44, py + 5); ctx.closePath(); ctx.fill();
  }
  if (ch === 'V') { // village house
    ctx.fillStyle = '#c9b18c'; ctx.fillRect(px + 14, py + 30, 36, 24);
    ctx.fillStyle = '#8a4a34';
    ctx.beginPath(); ctx.moveTo(px + 8, py + 32); ctx.lineTo(px + 32, py + 14); ctx.lineTo(px + 56, py + 32); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#5e4632'; ctx.fillRect(px + 27, py + 40, 10, 14);
    ctx.fillStyle = '#ffe9a8'; ctx.fillRect(px + 18, py + 38, 6, 6); ctx.fillRect(px + 41, py + 38, 6, 6);
  }
  if (ch === '#') { // basalt wall
    ctx.fillStyle = '#55555f'; ctx.fillRect(px + 2, py + 6, TILE - 4, TILE - 10);
    ctx.fillStyle = '#686874';
    ctx.fillRect(px + 2, py + 6, TILE - 4, 8);
    ctx.strokeStyle = 'rgba(20,20,26,0.6)'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px + 2, py + 28); ctx.lineTo(px + TILE - 2, py + 28);
    ctx.moveTo(px + 2, py + 46); ctx.lineTo(px + TILE - 2, py + 46);
    ctx.moveTo(px + 22, py + 14); ctx.lineTo(px + 22, py + 28);
    ctx.moveTo(px + 44, py + 28); ctx.lineTo(px + 44, py + 46);
    ctx.stroke();
  }
  if (ch === 'C') { // supply chest (glow pulses so players spot the detour)
    const glow = 0.35 + 0.2 * Math.sin(time / 400);
    ctx.fillStyle = `rgba(255,209,102,${glow})`;
    ctx.beginPath(); ctx.arc(px + 32, py + 34, 22, 0, 7); ctx.fill();
    ctx.fillStyle = '#7a5230'; ctx.fillRect(px + 14, py + 28, 36, 24);
    ctx.fillStyle = '#96683e'; ctx.fillRect(px + 14, py + 22, 36, 10);
    ctx.fillStyle = '#d8b45a'; ctx.fillRect(px + 29, py + 22, 6, 30);
    ctx.fillStyle = '#fff3c4'; ctx.fillRect(px + 28, py + 34, 8, 8);
  }
}

function drawUnit(ctx, u, cx, cy, time, opts) {
  const c = CLASSES[u.cls];
  const bob = Math.sin(time / 500 + u.id * 1.7) * 1.6;
  const s = u.cls === 'brute' || u.boss ? 1.18 : 1;
  ctx.save();
  ctx.translate(cx, cy + bob);
  ctx.scale(s, s);
  if (opts.dim) ctx.globalAlpha = 0.55;
  if (u.vanish > 0) ctx.globalAlpha = 0.4;
  // Shadow + team ring.
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  ctx.beginPath(); ctx.ellipse(0, 22 - bob, 17, 6, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = u.side === 'player' ? '#57c7ff' : '#ff5c5c';
  ctx.lineWidth = opts.active ? 3.5 : 2.2;
  ctx.beginPath(); ctx.ellipse(0, 21 - bob, 18, 7, 0, 0, 7); ctx.stroke();
  // Cloak / body: a tapered silhouette in class colour.
  ctx.fillStyle = c.color;
  ctx.beginPath();
  ctx.moveTo(-13, 20); ctx.quadraticCurveTo(-15, -4, -7, -12);
  ctx.lineTo(7, -12); ctx.quadraticCurveTo(15, -4, 13, 20);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(7, -12); ctx.quadraticCurveTo(15, -4, 13, 20); ctx.lineTo(0, 20); ctx.closePath(); ctx.fill();
  // Belt + trim.
  ctx.fillStyle = c.trim; ctx.fillRect(-10, 6, 20, 3.4);
  // Head.
  ctx.fillStyle = u.side === 'enemy' && u.cls === 'brute' ? '#a8b08a' : '#f0c8a0';
  ctx.beginPath(); ctx.arc(0, -17, 7.5, 0, 7); ctx.fill();
  ctx.fillStyle = '#26221e';
  ctx.fillRect(-3.6, -18.4, 2.2, 2.2); ctx.fillRect(1.6, -18.4, 2.2, 2.2);

  const steel = '#cfd6de', dark = '#3a3f47';
  switch (u.cls) {
    case 'knight': // great helm plume + tower shield + sword
      ctx.fillStyle = '#e8b93c';
      ctx.beginPath(); ctx.moveTo(-2, -24); ctx.quadraticCurveTo(6, -32, 12, -27); ctx.quadraticCurveTo(5, -25, 1, -22); ctx.closePath(); ctx.fill();
      ctx.fillStyle = steel; ctx.fillRect(-7, -24, 14, 6);
      ctx.fillStyle = '#2c4f7c'; ctx.fillRect(-19, -8, 12, 24);
      ctx.strokeStyle = c.trim; ctx.lineWidth = 2; ctx.strokeRect(-19, -8, 12, 24);
      ctx.fillStyle = c.trim; ctx.fillRect(-14.5, -5, 3, 18); ctx.fillRect(-17.5, 1, 9, 3);
      ctx.strokeStyle = steel; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(12, 8); ctx.lineTo(21, -12); ctx.stroke();
      break;
    case 'archer': // hood + longbow
      ctx.fillStyle = '#33592c';
      ctx.beginPath(); ctx.arc(0, -18, 9, Math.PI, 0); ctx.lineTo(9, -12); ctx.lineTo(-9, -12); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#7a5230'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(15, -2, 15, -1.25, 1.25); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(15 + 15 * Math.cos(-1.25), -2 + 15 * Math.sin(-1.25));
      ctx.lineTo(15 + 15 * Math.cos(1.25), -2 + 15 * Math.sin(1.25));
      ctx.stroke();
      ctx.fillStyle = '#96683e'; ctx.fillRect(-16, -10, 5, 14); // quiver
      break;
    case 'mage': // pointed hat + ember staff
      ctx.fillStyle = '#5b3480';
      ctx.beginPath(); ctx.moveTo(-10, -20); ctx.lineTo(2, -40); ctx.lineTo(10, -20); ctx.closePath(); ctx.fill();
      ctx.fillRect(-12, -22, 24, 4);
      ctx.strokeStyle = '#6e4a2f'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(14, 18); ctx.lineTo(17, -22); ctx.stroke();
      const pulse = 4.6 + Math.sin(time / 220 + u.id) * 1.1;
      ctx.fillStyle = '#ff9a3c'; ctx.beginPath(); ctx.arc(17.5, -26, pulse, 0, 7); ctx.fill();
      ctx.fillStyle = '#ffe3ae'; ctx.beginPath(); ctx.arc(17.5, -26, pulse * 0.45, 0, 7); ctx.fill();
      break;
    case 'cleric': // halo + sun staff
      ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.ellipse(0, -27, 8, 3, 0, 0, 7); ctx.stroke();
      ctx.strokeStyle = '#8a6d3b'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(14, 18); ctx.lineTo(15, -16); ctx.stroke();
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(11.5, -26, 7, 3); ctx.fillRect(13.5, -29, 3, 10);
      break;
    case 'rogue': // deep hood + twin daggers
      ctx.fillStyle = '#22262e';
      ctx.beginPath(); ctx.arc(0, -17, 9.5, Math.PI * 0.95, Math.PI * 2.05); ctx.lineTo(8, -9); ctx.lineTo(-8, -9); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#7fe0c3'; ctx.fillRect(-4, -18, 2.4, 2); ctx.fillRect(2, -18, 2.4, 2);
      ctx.strokeStyle = steel; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(-12, 10); ctx.lineTo(-20, 0); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(12, 10); ctx.lineTo(20, 0); ctx.stroke();
      break;
    case 'spearman': // long spear + round shield
      ctx.strokeStyle = '#7a5230'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(13, 20); ctx.lineTo(18, -30); ctx.stroke();
      ctx.fillStyle = steel;
      ctx.beginPath(); ctx.moveTo(18, -38); ctx.lineTo(14.5, -28); ctx.lineTo(21.5, -28); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#8a4a34'; ctx.beginPath(); ctx.arc(-13, 2, 9, 0, 7); ctx.fill();
      ctx.strokeStyle = c.trim; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(-13, 2, 9, 0, 7); ctx.stroke();
      break;
    case 'brute': // huge pauldrons + club
      ctx.fillStyle = '#5e2f2f';
      ctx.beginPath(); ctx.arc(-14, -10, 8, 0, 7); ctx.arc(14, -10, 8, 0, 7); ctx.fill();
      ctx.strokeStyle = '#6e4a2f'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(15, 10); ctx.lineTo(24, -14); ctx.stroke();
      ctx.fillStyle = '#8a6d4b'; ctx.beginPath(); ctx.arc(25, -17, 6.5, 0, 7); ctx.fill();
      break;
    case 'hexer': // crescent hood + curse orb
      ctx.fillStyle = '#3d2750';
      ctx.beginPath(); ctx.arc(0, -18, 9, Math.PI, 0); ctx.lineTo(9, -11); ctx.lineTo(-9, -11); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#c39bff'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.arc(16, -18, 6, 0.7, 5.6); ctx.stroke();
      ctx.fillStyle = '#a06ee0'; ctx.beginPath(); ctx.arc(-15, -4, 4.4, 0, 7); ctx.fill();
      break;
    case 'warlord': // horned crown + war banner
      ctx.strokeStyle = '#4a2f22'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(-15, 20); ctx.lineTo(-15, -34); ctx.stroke();
      ctx.fillStyle = '#8a1f2d'; ctx.fillRect(-15, -34, 17, 13);
      ctx.fillStyle = '#ffd166'; ctx.font = 'bold 10px Georgia'; ctx.fillText('⚑', -12, -24);
      ctx.fillStyle = '#ffd166';
      ctx.beginPath();
      ctx.moveTo(-8, -23); ctx.lineTo(-8, -30); ctx.lineTo(-3, -25); ctx.lineTo(0, -32);
      ctx.lineTo(3, -25); ctx.lineTo(8, -30); ctx.lineTo(8, -23); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = steel; ctx.lineWidth = 3.4;
      ctx.beginPath(); ctx.moveTo(12, 10); ctx.lineTo(22, -14); ctx.stroke();
      break;
  }
  ctx.restore();

  // HP bar + level + status pips (screen space, never bobbing).
  const bw = 46, bx = cx - bw / 2, by = cy + 26;
  ctx.fillStyle = 'rgba(10,10,14,0.72)'; ctx.fillRect(bx - 1, by - 1, bw + 2, 8);
  const frac = Math.max(0, u.hp / u.maxhp);
  ctx.fillStyle = frac > 0.5 ? '#5fd35f' : frac > 0.25 ? '#e8b93c' : '#e05252';
  ctx.fillRect(bx, by, bw * frac, 6);
  if (u.shield > 0) {
    ctx.fillStyle = '#7fd4ff';
    ctx.fillRect(bx, by - 4, Math.min(bw, u.shield * 3), 3);
  }
  ctx.font = 'bold 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.shadowColor = 'rgba(0,0,0,0.9)'; ctx.shadowBlur = 3;
  ctx.fillText(`${u.hp}`, cx, by + 6);
  ctx.shadowBlur = 0;
  // Level badge.
  ctx.fillStyle = u.side === 'player' ? '#1d4e6e' : '#6e1d1d';
  ctx.beginPath(); ctx.arc(cx - 24, cy - 24, 9, 0, 7); ctx.fill();
  ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.fillStyle = '#ffe9a8'; ctx.font = 'bold 10px system-ui, sans-serif';
  ctx.fillText(String(u.level), cx - 24, cy - 20.5);
  // Status icons.
  const icons = [];
  if (u.poison > 0) icons.push('☠');
  if (u.burn > 0) icons.push('🔥');
  if (u.stun > 0) icons.push('💫');
  if (u.shield > 0) icons.push('🛡');
  if (u.brace > 0) icons.push('⛨');
  if (u.vanish > 0) icons.push('◐');
  ctx.font = '12px system-ui, sans-serif';
  icons.forEach((ic, i) => ctx.fillText(ic, cx + 18 + i * 13, cy - 20));
  if (u.boss) {
    ctx.font = 'bold 11px Georgia, serif';
    ctx.fillStyle = '#ffd166';
    ctx.shadowColor = 'rgba(0,0,0,0.9)'; ctx.shadowBlur = 4;
    ctx.fillText('★ BOSS ★', cx, cy - 40);
    ctx.shadowBlur = 0;
  }
}

export function drawBoard(ctx, G, view) {
  const { time } = view;
  ctx.save();
  if (view.shake > 0) {
    ctx.translate((Math.random() - 0.5) * view.shake, (Math.random() - 0.5) * view.shake);
  }
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) tileBase(ctx, G.terrain[y][x], x, y, time);

  const overlay = (tiles, fill, stroke) => {
    for (const t of tiles) {
      ctx.fillStyle = fill;
      ctx.fillRect(t.x * TILE + 1, t.y * TILE + 1, TILE - 2, TILE - 2);
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.4; ctx.strokeRect(t.x * TILE + 1.5, t.y * TILE + 1.5, TILE - 3, TILE - 3); }
    }
  };
  if (view.threat) overlay([...view.threat].map((k) => { const [x, y] = k.split(',').map(Number); return { x, y }; }),
    'rgba(255,60,60,0.16)', 'rgba(255,90,90,0.25)');
  if (view.reachable) overlay([...view.reachable.values()], 'rgba(70,160,255,0.34)', 'rgba(140,210,255,0.8)');
  if (view.attackTiles) overlay(view.attackTiles, 'rgba(255,70,70,0.30)', 'rgba(255,140,140,0.85)');
  if (view.skillTiles) overlay(view.skillTiles, 'rgba(190,110,255,0.32)', 'rgba(220,170,255,0.9)');
  if (view.aoePreview) overlay(view.aoePreview, 'rgba(255,150,40,0.45)', 'rgba(255,200,90,0.95)');

  // Movement path preview.
  if (view.path && view.path.length > 1) {
    ctx.strokeStyle = '#fff3c4'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.setLineDash([2, 9]);
    ctx.beginPath();
    view.path.forEach((p, i) => {
      const cx = p.x * TILE + 32, cy = p.y * TILE + 32;
      i === 0 ? ctx.moveTo(cx, cy) : ctx.lineTo(cx, cy);
    });
    ctx.stroke();
    ctx.setLineDash([]);
    const last = view.path[view.path.length - 1];
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath(); ctx.arc(last.x * TILE + 32, last.y * TILE + 32, 6, 0, 7); ctx.fill();
  }

  // Grid lines.
  ctx.strokeStyle = 'rgba(20,24,18,0.28)'; ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= COLS; x++) { ctx.moveTo(x * TILE + 0.5, 0); ctx.lineTo(x * TILE + 0.5, BOARD_H); }
  for (let y = 0; y <= ROWS; y++) { ctx.moveTo(0, y * TILE + 0.5); ctx.lineTo(BOARD_W, y * TILE + 0.5); }
  ctx.stroke();

  // Hover / keyboard cursor.
  const cursor = view.cursor;
  if (cursor) {
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3;
    ctx.strokeRect(cursor.x * TILE + 2, cursor.y * TILE + 2, TILE - 4, TILE - 4);
    ctx.strokeStyle = 'rgba(255,209,102,0.9)'; ctx.lineWidth = 1.4;
    ctx.strokeRect(cursor.x * TILE + 5.5, cursor.y * TILE + 5.5, TILE - 11, TILE - 11);
  }

  // Units, back row first so overlaps read correctly.
  const sorted = G.units.filter((u) => u.alive).sort((a, b) => a.y - b.y);
  for (const u of sorted) {
    const pos = view.positions?.get(u.id) || { x: u.x * TILE + 32, y: u.y * TILE + 32 };
    const isActive = G.activeId === u.id;
    if (isActive) {
      const pulse = 0.55 + 0.3 * Math.sin(time / 260);
      ctx.strokeStyle = `rgba(255,209,102,${pulse})`; ctx.lineWidth = 4;
      ctx.strokeRect(u.x * TILE + 3, u.y * TILE + 3, TILE - 6, TILE - 6);
      ctx.fillStyle = '#ffd166';
      const ay = u.y * TILE - 2 + Math.sin(time / 260) * 3;
      ctx.beginPath();
      ctx.moveTo(u.x * TILE + 24, ay); ctx.lineTo(u.x * TILE + 40, ay); ctx.lineTo(u.x * TILE + 32, ay + 10);
      ctx.closePath(); ctx.fill();
    }
    drawUnit(ctx, u, pos.x, pos.y, time, { active: isActive, dim: u.acted && !isActive });
    if (view.flash?.id === u.id && time < view.flash.until) {
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath(); ctx.arc(pos.x, pos.y, 26, 0, 7); ctx.fill();
    }
  }

  // Projectiles and particles.
  for (const p of view.particles || []) {
    ctx.globalAlpha = Math.max(0, 1 - (time - p.born) / p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const pr of view.projectiles || []) {
    ctx.strokeStyle = pr.color; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(pr.x - pr.vx * 0.03, pr.y - pr.vy * 0.03); ctx.lineTo(pr.x, pr.y); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(pr.x, pr.y, 3, 0, 7); ctx.fill();
  }

  // Floating combat text.
  ctx.textAlign = 'center';
  for (const f of view.floaters || []) {
    const age = (time - f.born) / f.life;
    if (age > 1) continue;
    ctx.globalAlpha = age < 0.7 ? 1 : 1 - (age - 0.7) / 0.3;
    ctx.font = `bold ${f.size || 21}px Georgia, serif`;
    ctx.shadowColor = 'rgba(0,0,0,0.95)'; ctx.shadowBlur = 5;
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y - age * 44);
    ctx.shadowBlur = 0;
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  // Vignette.
  const vg = ctx.createRadialGradient(BOARD_W / 2, BOARD_H / 2, BOARD_H * 0.55, BOARD_W / 2, BOARD_H / 2, BOARD_W * 0.72);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(10,8,6,0.34)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, BOARD_W, BOARD_H);
}

export { key };
