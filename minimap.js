// minimap.js — small heading-up radar + full-city map (M or tap the radar)
import { ROADS, RW, mapBlocks, houseLots, storeLots, CITY_HALF } from 'app/city';
import { G } from 'app/core';
const $ = id => document.getElementById(id);
const S0 = 2;                                  // px per metre in the pre-rendered city image
const STORE = { bank: ['#5a8dff', 'B'], jewelry: ['#ffc94a', 'J'], weapons: ['#6bd16b', 'W'], fence: ['#c58bff', '$'] };
let bg, small, big, sctx, bctx, big_on = false, SZ = 150, truck;

function render() {
  const N = CITY_HALF * 2 * S0; bg = document.createElement('canvas'); bg.width = bg.height = N;
  const c = bg.getContext('2d'), X = v => (v + CITY_HALF) * S0;
  c.fillStyle = '#86c765'; c.fillRect(0, 0, N, N);
  const blocks = new Set(); for (const x of [-120, -60, 0, 60, 120]) for (const z of [-120, -60, 0, 60, 120]) blocks.add(x + ',' + z);
  for (const k of blocks) { const [x, z] = k.split(',').map(Number); c.fillStyle = '#d9d4ca'; c.fillRect(X(x - 24), X(z - 24), 48 * S0, 48 * S0); c.fillStyle = '#93cf6f'; c.fillRect(X(x - 21), X(z - 21), 42 * S0, 42 * S0); }
  c.fillStyle = '#4b505e';
  for (const r of ROADS) { c.fillRect(0, X(r - RW / 2), N, RW * S0); c.fillRect(X(r - RW / 2), 0, RW * S0, N); }
  c.strokeStyle = '#f2f2f2'; c.lineWidth = 1; c.setLineDash([6, 8]);
  for (const r of ROADS) { c.beginPath(); c.moveTo(0, X(r)); c.lineTo(N, X(r)); c.moveTo(X(r), 0); c.lineTo(X(r), N); c.stroke(); }
  c.setLineDash([]);
  for (const b of mapBlocks) if (b.kind === 'park') { c.fillStyle = '#4fae5a'; c.fillRect(X(b.x - 21), X(b.z - 21), 42 * S0, 42 * S0); c.fillStyle = '#7fd1ff'; c.beginPath(); c.arc(X(b.x), X(b.z), 5 * S0, 0, 7); c.fill(); }
  c.fillStyle = '#e3b98a';
  for (const h of houseLots) { const e = h.base.elements; c.fillRect(X(e[12]) - 5 * S0, X(e[14]) - 4.5 * S0, 10 * S0, 9 * S0); }
  c.fillStyle = '#9fb0c4';
  for (const b of mapBlocks) if (b.kind === 'apt') for (const sz of [-12, 12]) for (const ox of [-10.5, 10.5]) c.fillRect(X(b.x + ox) - 8 * S0, X(b.z + sz) - 6.5 * S0, 16 * S0, 13 * S0);
  c.fillStyle = '#d6a77a'; c.fillRect(X(-5), X(-1), 10 * S0, 9 * S0);   // the starter house
}
export function initMinimap(tk) {
  truck = tk; render();
  small = $('minimap'); big = $('bigmap'); sctx = small.getContext('2d'); bctx = big.getContext('2d');
  SZ = small.width;
  small.addEventListener('click', toggleBigMap); big.addEventListener('click', toggleBigMap);
  window.addEventListener('keydown', e => { if (e.code === 'KeyM') toggleBigMap(); });
}
export function toggleBigMap() { big_on = !big_on; big.style.display = big_on ? 'block' : 'none'; }
let acc = 0;
export function drawMinimap(player, tk, dt) {
  acc += dt; if (acc < 0.05 && !big_on) return; acc = 0;
  const pp = player.pos(), me = player.yaw;
  const draw = (ctx, size, k, rot, clipRound) => {
    const cx = size / 2, cy = size / 2, ang = rot ? me + Math.PI : 0, ca = Math.cos(ang), sa = Math.sin(ang);
    const w2s = (x, z) => { const dx = x - (rot ? pp.x : 0), dz = z - (rot ? pp.z : 0); return [(dx * ca - dz * sa) * k + cx, (dx * sa + dz * ca) * k + cy]; };
    ctx.clearRect(0, 0, size, size); ctx.save();
    if (clipRound) { ctx.beginPath(); ctx.arc(cx, cy, size / 2 - 2, 0, 7); ctx.clip(); }
    ctx.fillStyle = '#86c765'; ctx.fillRect(0, 0, size, size);
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(ang); ctx.scale(k / S0, k / S0);
    if (rot) ctx.translate(-(pp.x + CITY_HALF) * S0, -(pp.z + CITY_HALF) * S0); else ctx.translate(-CITY_HALF * S0, -CITY_HALF * S0);
    ctx.drawImage(bg, 0, 0); ctx.restore();
    const R2 = (size / 2) * (size / 2);
    const dot = (x, z, col, r, shape) => {
      const [sx, sy] = w2s(x, z); if ((sx - cx) ** 2 + (sy - cy) ** 2 > R2 * (clipRound ? 1 : 2)) return;
      ctx.fillStyle = col; ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = 1.5;
      if (shape === 'sq') { ctx.fillRect(sx - r, sy - r, r * 2, r * 2); ctx.strokeRect(sx - r, sy - r, r * 2, r * 2); } else { ctx.beginPath(); ctx.arc(sx, sy, r, 0, 7); ctx.fill(); ctx.stroke(); }
      return [sx, sy];
    };
    for (const s of storeLots) { const st = STORE[s.type]; if (!st) continue; const p = dot(s.x, s.z, st[0], big_on && !rot ? 6 : 5, 'sq'); if (p) { ctx.fillStyle = '#111'; ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(st[1], p[0], p[1] + 0.5); } }
    dot(tk.body.position.x, tk.body.position.z, '#ff3b30', 4.5, 'sq');
    for (const a of G.remote) { const q = a.pos(); dot(q.x, q.z, '#5ee08a', 4.5); }
    for (const c of (G.police.cops || [])) dot(c.x, c.z, Math.floor(G.time * 4) % 2 ? '#ff2030' : '#2a6bff', 4.5);
    // me
    const [mx, my] = w2s(pp.x, pp.z);
    ctx.translate(mx, my); ctx.rotate(rot ? 0 : -me + Math.PI); ctx.fillStyle = '#fff'; ctx.strokeStyle = '#111'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(6, 6); ctx.lineTo(0, 3); ctx.lineTo(-6, 6); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    if (clipRound) { ctx.beginPath(); ctx.arc(cx, cy, size / 2 - 2, 0, 7); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.stroke(); }
  };
  draw(sctx, SZ, 1.25, true, true);
  if (big_on) draw(bctx, big.width, big.width / (CITY_HALF * 2), false, false);
}
