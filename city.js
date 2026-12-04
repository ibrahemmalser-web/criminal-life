// city.js — open-world city: roads, sidewalks, varied houses, apartments, shops, park, trees, lamps, parked cars
import { THREE, G, GEO, Builder, bake, textTexture, patternTexture, toon, staticBody } from 'app/core';

// deterministic random (same city for every player later in multiplayer)
let seed = 1337;
export const R = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const RP = a => a[Math.floor(R() * a.length)];
const RR = (a, b) => a + R() * (b - a);

export const ROADS = [-150, -90, -30, 30, 90, 150];
export const CITY_HALF = 200;           // half-size of the walkable world
export const mapBlocks = [];             // {x,z,kind} for the minimap
export const RW = 12;
const WALLS = [0xf6d5a8, 0xf4b0a8, 0xa8d8f4, 0xc5e8b0, 0xfff1c1, 0xe0c3f5, 0xf7c59f, 0xb8e0d2, 0xfafafa, 0xffd6e0];
const ROOFS = [0xc0392b, 0x5b3a8e, 0x34495e, 0x6d4c41, 0x2e86c1, 0xd35400, 0x16a085, 0x8e2d2d];
const APTS = [0xe8d6c0, 0xc9d6df, 0xf2c6a0, 0xa3b5c7, 0xd9b8a5, 0xb5c99a, 0xe9c9d3, 0xcfc3e8];
export const CAR_COLORS = [0xe74c3c, 0x3498db, 0xf1c40f, 0x2ecc71, 0xf5f5f5, 0x2a2a2a, 0x9b59b6, 0xe67e22, 0x95a5a6, 0x1abc9c, 0xff7eb6];
export const houseLots = [];   // Builders for lots that main.js fills with enterable houses
export const storeLots = [];   // {type, x, z, rotY, W, D, name}
export const reserved = []; // {x,z,r} spots where no parked car is generated

// ---------- car model (shared with drivable vehicles) ----------
export const CAR_TYPES = {
  sedan: { L: 4.4, W: 1.9, h1: 0.6, ch: 0.6, clen: 2.1, cz: -0.2, wr: 0.36 },
  hatch: { L: 3.7, W: 1.8, h1: 0.62, ch: 0.62, clen: 2.0, cz: -0.4, wr: 0.34 },
  suv:   { L: 4.6, W: 2.0, h1: 0.8, ch: 0.75, clen: 2.7, cz: -0.5, wr: 0.42 },
  sports:{ L: 4.3, W: 1.95, h1: 0.45, ch: 0.42, clen: 1.6, cz: -0.3, wr: 0.34 },
  van:   { L: 4.9, W: 2.0, h1: 0.9, ch: 1.0, clen: 3.9, cz: -0.4, wr: 0.4 },
  pickup:{ L: 5.4, W: 2.1, h1: 0.75, ch: 0.8, clen: 1.9, cz: 1.0, wr: 0.45 },
};
const M = (x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
// returns parts [[geo,color,matrix,outline?]], front = +Z, ground y=0
export function carParts(type, color, { withTailgate = true } = {}) {
  const d = CAR_TYPES[type], P = [];
  const base = d.wr * 0.9, top = base + d.h1;
  const dark = 0x22232b, glass = 0x2c4466, chrome = 0xd8dde6;
  if (type === 'pickup') {
    P.push([GEO.box, color, M(0, base + d.h1 / 2, 1.0, d.W, d.h1, 3.4), 1]);           // front body
    P.push([GEO.box, color, M(0, base + 0.08, -1.55, d.W, 0.16, 2.3), 1]);              // bed floor
    P.push([GEO.box, color, M(d.W / 2 - 0.06, base + 0.45, -1.55, 0.12, 0.75, 2.3), 1]); // bed sides
    P.push([GEO.box, color, M(-d.W / 2 + 0.06, base + 0.45, -1.55, 0.12, 0.75, 2.3), 1]);
    P.push([GEO.box, glass, M(0, top + d.ch / 2, 0.95, d.W * 0.86, d.ch, d.clen), 1]);
    P.push([GEO.box, color, M(0, top + d.ch + 0.05, 0.95, d.W * 0.9, 0.1, d.clen * 0.95)]);
    if (withTailgate) P.push([GEO.box, color, M(0, base + 0.45, -2.66, d.W, 0.75, 0.1), 1]);
  } else {
    P.push([GEO.box, color, M(0, base + d.h1 / 2, 0, d.W, d.h1, d.L), 1]);
    P.push([GEO.box, glass, M(0, top + d.ch / 2, d.cz, d.W * 0.84, d.ch, d.clen), 1]);
    P.push([GEO.box, color, M(0, top + d.ch + 0.05, d.cz, d.W * 0.88, 0.1, d.clen * 0.94)]);
    if (type === 'sports') P.push([GEO.box, dark, M(0, top + 0.25, -d.L / 2 + 0.25, d.W * 0.9, 0.06, 0.4)]); // spoiler
  }
  // bumpers & lights
  P.push([GEO.box, dark, M(0, base + 0.12, d.L / 2 + 0.03, d.W * 0.98, 0.22, 0.12)]);
  P.push([GEO.box, dark, M(0, base + 0.12, -d.L / 2 - 0.03, d.W * 0.98, 0.22, 0.12)]);
  for (const s of [-1, 1]) {
    P.push([GEO.box, 0xfff6c8, M(s * d.W * 0.36, base + d.h1 * 0.65, d.L / 2 + 0.02, 0.36, 0.16, 0.06)]);
    P.push([GEO.box, 0xff2b3d, M(s * d.W * 0.38, base + d.h1 * 0.65, -d.L / 2 - 0.02, 0.3, 0.14, 0.06)]);
    P.push([GEO.box, chrome, M(s * (d.W / 2 + 0.06), top + 0.05, d.cz + d.clen / 2 - 0.1, 0.12, 0.1, 0.16)]); // mirrors
    for (const z of [d.L / 2 - d.wr - 0.4, -d.L / 2 + d.wr + 0.4]) {
      P.push([GEO.cyl, dark, M(s * (d.W / 2 - 0.12), d.wr, z, d.wr, 0.3, d.wr, 0, 0, Math.PI / 2), 1]);
      P.push([GEO.cyl, chrome, M(s * (d.W / 2 - 0.02), d.wr, z, d.wr * 0.5, 0.12, d.wr * 0.5, 0, 0, Math.PI / 2)]);
    }
  }
  return P;
}
export function carHeight(type) { const d = CAR_TYPES[type]; return d.wr * 0.9 + d.h1 + d.ch + 0.1; }

function bakeParts(b, parts, x, z, ry) {
  const local = new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(1, 1, 1));
  const base = b.base.clone().multiply(local);
  for (const [geo, color, m, ol] of parts) {
    bake(geo, color, base.clone().multiply(m));
    if (ol) {
      const s = new THREE.Vector3(); m.decompose(new THREE.Vector3(), new THREE.Quaternion(), s);
      const k = new THREE.Matrix4().makeScale((s.x + 0.07) / s.x, (s.y + 0.07) / s.y, (s.z + 0.07) / s.z);
      bake(geo, 0, base.clone().multiply(m).multiply(k), 'outline');
    }
  }
}
function parkedCar(x, z, ry) {
  const type = RP(['sedan', 'sedan', 'hatch', 'suv', 'sports', 'van', 'hatch', 'suv']);
  const b = new Builder();
  bakeParts(b, carParts(type, RP(CAR_COLORS)), x, z, ry);
  const d = CAR_TYPES[type];
  staticBody(d.W, carHeight(type) - 0.2, d.L, x, (carHeight(type) - 0.2) / 2 + 0.1, z, ry);
}

// ---------- small props ----------
export function tree(b, x, z, kind = R() < 0.75 ? 'round' : 'pine', s = RR(0.85, 1.3)) {
  b.cyl(0.22 * s, 2.2 * s, x, 1.1 * s, z, 0x7a4a2a, { ol: 1, t: 0.03 });
  b.collider(0.5, 2.2 * s, 0.5, x, 1.1 * s, z);
  const greens = [0x4caf50, 0x3f9b46, 0x66bb6a, 0x2e8b57, 0x7cc35a];
  if (kind === 'round') {
    const c = RP(greens);
    b.blob(1.5 * s, x, 3.0 * s, z, c, { ol: 1 });
    b.blob(1.1 * s, x + 0.8 * s, 2.6 * s, z + 0.3 * s, c, { ol: 1 });
    b.blob(1.0 * s, x - 0.7 * s, 2.7 * s, z - 0.4 * s, c, { ol: 1 });
    b.blob(0.9 * s, x + 0.1 * s, 3.9 * s, z - 0.2 * s, c, { ol: 1 });
  } else {
    for (let i = 0; i < 3; i++) b.cone((1.6 - i * 0.4) * s, 1.8 * s, x, (2.3 + i * 1.0) * s, z, 0x2f7d4a, { ol: 1, t: 0.05 });
  }
}
function lamp(b, x, z, ry = 0) {
  b.cyl(0.08, 4.2, x, 2.1, z, 0x2b2d3a, { ol: 1, t: 0.03 });
  b.box(0.08, 0.08, 1.2, x, 4.15, z + 0.55, 0x2b2d3a, { ry });
  b.box(0.45, 0.14, 0.6, x, 4.05, z + 1.1, 0xfff6d0, { kind: 'glow', ol: 1, t: 0.03 });
  b.collider(0.3, 4.2, 0.3, x, 2.1, z);
}
function bench(b, x, z, ry = 0) {
  const bb = new Builder(...b.world(x, 0, z).toArray(), b.rotY + ry);
  bb.box(1.8, 0.1, 0.5, 0, 0.48, 0, 0xb5651d, { ol: 1, t: 0.03 });
  bb.box(1.8, 0.4, 0.08, 0, 0.75, -0.24, 0xb5651d, { ol: 1, t: 0.03 });
  for (const s of [-0.75, 0.75]) bb.box(0.08, 0.48, 0.5, s, 0.24, 0, 0x333333);
  bb.collider(1.8, 0.6, 0.5, 0, 0.3, 0);
}
function hydrant(b, x, z) { b.cyl(0.16, 0.6, x, 0.3, z, 0xe53935, { ol: 1, t: 0.03 }); b.sphere(0.16, x, 0.62, z, 0xe53935); b.collider(0.3, 0.7, 0.3, x, 0.35, z); }
function trashBin(b, x, z) { b.cyl(0.3, 0.9, x, 0.45, z, 0x2e7d32, { ol: 1, t: 0.03 }); b.cyl(0.33, 0.08, x, 0.92, z, 0x1b5e20); b.collider(0.6, 0.95, 0.6, x, 0.47, z); }
function flowerBed(b, x, z, w, d) {
  b.box(w, 0.3, d, x, 0.15, z, 0x6d4c41, { ol: 1, t: 0.03 });
  const cols = [0xff5c8a, 0xffd23f, 0xff8c42, 0xc77dff, 0xffffff];
  for (let i = 0; i < Math.floor(w * d * 2); i++) b.sphere(0.13, x + RR(-w / 2 + 0.15, w / 2 - 0.15), 0.38, z + RR(-d / 2 + 0.15, d / 2 - 0.15), RP(cols));
}
export function sign(text, x, y, z, ry, w = 4, h = 1, opts = {}) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: textTexture(text, opts), toneMapped: false }));
  m.position.set(x, y, z); m.rotation.y = ry;
  G.scene.add(m);
  return m;
}

// ---------- windows ----------
function win(b, x, y, z, w, h, axis = 'z', lit = R() < 0.5) {
  if (axis === 'z') { b.box(w + 0.24, h + 0.24, 0.08, x, y, z, 0xffffff); b.box(w, h, 0.12, x, y, z, lit ? 0x9cc7ec : 0x56739c, { kind: lit ? 'winLit' : 'solid' }); b.box(w + 0.3, 0.1, 0.25, x, y - h / 2 - 0.12, z + 0.08, 0xffffff); }
  else { b.box(0.08, h + 0.24, w + 0.24, x, y, z, 0xffffff); b.box(0.12, h, w, x, y, z, lit ? 0x9cc7ec : 0x56739c, { kind: lit ? 'winLit' : 'solid' }); }
}

// ---------- decorative house (front faces +Z in local frame, lot ~14 x 18) ----------
function decoHouse(b) {
  const w = RR(7, 10), d = RR(7, 9), floors = R() < 0.45 ? 2 : 1, H = floors * 3, wall = RP(WALLS), roof = RP(ROOFS);
  const zc = -1.2;
  b.box(w + 0.5, 0.35, d + 0.5, 0, 0.17, zc, 0x9e9e9e, { ol: 1 });
  b.box(w, H, d, 0, 0.35 + H / 2, zc, wall, { ol: 1, t: 0.05 });
  b.collider(w, H + 0.35, d, 0, (H + 0.35) / 2, zc);
  const fz = zc + d / 2 + 0.02;
  // door
  const dx = R() < 0.5 ? 0 : RR(-w / 2 + 1.2, w / 2 - 1.2);
  b.box(1.1, 2.1, 0.12, dx, 0.35 + 1.05, fz, RP([0x8d4a2b, 0x2e86c1, 0xc0392b, 0x2c3e50, 0x16a085]), { ol: 1, t: 0.03 });
  b.sphere(0.06, dx + 0.38, 1.4, fz + 0.08, 0xffd54f);
  b.box(0.25, 0.25, 0.15, dx + 0.85, 2.7, fz + 0.06, 0xfff6d0, { kind: 'glow' });
  b.box(1.8, 0.18, 1.0, dx, 0.09, fz + 0.5, 0xbdbdbd);
  for (let f = 0; f < floors; f++) {
    const y = 0.35 + f * 3 + 1.6, n = Math.max(1, Math.floor(w / 2.6));
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + (i + 0.5) * (w / n);
      if (f === 0 && Math.abs(x - dx) < 1.2) continue;
      win(b, x, y, fz, 1.1, 1.3);
      if (R() < 0.4) { b.box(0.35, 1.4, 0.06, x - 0.8, y, fz + 0.02, roof); b.box(0.35, 1.4, 0.06, x + 0.8, y, fz + 0.02, roof); }
    }
    for (const s of [-1, 1]) win(b, s * (w / 2 + 0.02), y, zc, 1.0, 1.2, 'x');
    win(b, 0, y, zc - d / 2 - 0.02, 1.1, 1.2);
  }
  // roof
  const top = 0.35 + H, rt = R();
  if (rt < 0.4) { b.gable(w + 0.8, RR(1.8, 2.6), d + 0.9, 0, top, zc, roof, { ol: 1 }); }
  else if (rt < 0.65) { b.gable(d + 0.8, RR(1.8, 2.6), w + 0.9, 0, top, zc, roof, { ol: 1, ry: Math.PI / 2 }); }
  else if (rt < 0.85) { b.pyramid(w + 0.8, RR(1.8, 2.8), d + 0.8, 0, top, zc, roof, { ol: 1, t: 0.05 }); }
  else { b.box(w + 0.3, 0.3, d + 0.3, 0, top + 0.15, zc, 0xd7ccc8, { ol: 1 }); b.box(1.2, 0.8, 1.2, w / 4, top + 0.7, zc, 0xb0bec5, { ol: 1, t: 0.03 }); }
  if (R() < 0.5) b.box(0.7, 2.2, 0.7, w / 2 - 1.2, top + 1.0, zc - d / 4, 0x8d6e63, { ol: 1, t: 0.03 });
  // porch
  if (R() < 0.45) {
    b.box(w * 0.6, 0.15, 1.8, dx, 0.42, fz + 0.9, 0xbcaaa4);
    b.box(w * 0.65, 0.15, 2.0, dx, 2.9, fz + 1.0, roof, { ol: 1, t: 0.03 });
    for (const s of [-1, 1]) b.cyl(0.1, 2.5, dx + s * w * 0.28, 1.65, fz + 1.8, 0xffffff);
  }
  // garage
  if (R() < 0.4 && w < 9) {
    const gx = (w / 2 + 2.0) * (R() < 0.5 ? 1 : -1);
    b.box(4, 2.8, 5.5, gx, 1.4, zc + d / 2 - 2.75, wall, { ol: 1, t: 0.05, col: 1 });
    b.box(3.2, 2.2, 0.08, gx, 1.15, zc + d / 2 + 0.02, 0xeceff1, { ol: 1, t: 0.02 });
    for (let i = 0; i < 4; i++) b.box(3.2, 0.04, 0.1, gx, 0.4 + i * 0.5, zc + d / 2 + 0.05, 0xb0bec5);
    b.box(4.3, 0.2, 5.8, gx, 2.9, zc + d / 2 - 2.75, roof);
    b.box(3.4, 0.03, 5, gx, 0.03, zc + d / 2 + 2.5, 0x9e9e9e);
  }
  // yard: path, fence, hedge, mailbox, tree
  b.box(1.2, 0.04, 8.5 - fz, dx, 0.04, (fz + 8.5) / 2, 0xd7ccc8);
  const fc = RP([0xffffff, 0xffffff, 0x8d6e63, 0x5d4037]);
  if (R() < 0.7) {
    for (let x = -6.8; x <= 6.8; x += 0.5) if (Math.abs(x - dx) > 0.9) b.box(0.1, 0.9, 0.06, x, 0.45, 8.6, fc);
    b.box(6.8 + dx - 0.9, 0.08, 0.06, (-6.8 + dx - 0.9) / 2, 0.7, 8.62, fc);
    b.box(6.8 - dx - 0.9, 0.08, 0.06, (6.8 + dx + 0.9) / 2, 0.7, 8.62, fc);
  } else {
    b.box(5, 0.9, 0.8, -4.2, 0.45, 8.4, 0x3f9b46, { ol: 1, t: 0.03 });
    b.box(5, 0.9, 0.8, 4.2, 0.45, 8.4, 0x3f9b46, { ol: 1, t: 0.03 });
  }
  b.cyl(0.05, 1.1, dx + 1.4, 0.55, 8.9, 0x5d4037); b.box(0.3, 0.3, 0.5, dx + 1.4, 1.2, 8.9, RP([0x1565c0, 0xc62828, 0x2e7d32]), { ol: 1, t: 0.02 });
  if (R() < 0.8) tree(b, dx > 0 ? -4.5 : 4.5, 5.5);
  if (R() < 0.5) flowerBed(b, dx > 0 ? 3.0 : -3.0, fz + 0.6, 2.4, 0.7);
}

// ---------- apartment building ----------
function apartment(b, w = RR(14, 18), d = RR(12, 15), floors = Math.floor(RR(4, 9)), shopName = null) {
  const col = RP(APTS), trim = 0xffffff, H = floors * 3 + 1;
  b.box(w, H, d, 0, H / 2, 0, col, { ol: 1, t: 0.07 });
  b.collider(w, H, d, 0, H / 2, 0);
  for (let f = 0; f < floors; f++) b.box(w + 0.2, 0.18, d + 0.2, 0, 1 + f * 3 + 3, 0, trim);
  const startF = shopName ? 1 : 0;
  for (let f = startF; f < floors; f++) {
    const y = 1 + f * 3 + 1.5;
    const nx = Math.floor(w / 2.4), nz = Math.floor(d / 2.4);
    for (let i = 0; i < nx; i++) {
      const x = -w / 2 + (i + 0.5) * (w / nx);
      win(b, x, y, d / 2 + 0.02, 1.2, 1.5); win(b, x, y, -d / 2 - 0.02, 1.2, 1.5);
      if (f > 0 && i % 2 === 0) { b.box(1.8, 0.12, 0.9, x, y - 1.0, d / 2 + 0.45, 0xd0d0d0); b.box(1.8, 0.6, 0.06, x, y - 0.7, d / 2 + 0.88, 0x37474f); }
    }
    for (let i = 0; i < nz; i++) { const z = -d / 2 + (i + 0.5) * (d / nz); win(b, w / 2 + 0.02, y, z, 1.2, 1.5, 'x'); win(b, -w / 2 - 0.02, y, z, 1.2, 1.5, 'x'); }
  }
  // roof stuff
  b.box(w, 0.6, 0.3, 0, H + 0.3, d / 2 - 0.15, trim); b.box(w, 0.6, 0.3, 0, H + 0.3, -d / 2 + 0.15, trim);
  b.cyl(1.0, 1.8, w / 4, H + 1.4, -d / 5, 0x90a4ae, { ol: 1, t: 0.04 }); b.cone(1.05, 0.5, w / 4, H + 2.55, -d / 5, 0x78909c);
  for (let i = 0; i < 3; i++) b.box(1, 0.7, 0.8, -w / 3 + i * 1.4, H + 0.35, d / 6, 0xcfd8dc, { ol: 1, t: 0.02 });
  // entrance
  b.box(3, 0.2, 1.6, w / 2 - 3, 3.0, d / 2 + 0.8, 0x37474f, { ol: 1, t: 0.03 });
  b.box(1.8, 2.4, 0.12, w / 2 - 3, 1.2, d / 2 + 0.02, 0x80b4dc, { kind: 'glass' });
  b.box(0.3, 0.3, 0.1, w / 2 - 1.6, 2.6, d / 2 + 0.06, 0xfff6d0, { kind: 'glow' });
  if (shopName) {
    b.box(w * 0.6, 2.6, 0.12, -w * 0.15, 1.4, d / 2 + 0.03, 0x9bd1f5, { kind: 'glass' });
    for (let i = 0; i < 6; i++) b.box(w * 0.6 / 6, 0.15, 1.2, -w * 0.15 - w * 0.3 + (i + 0.5) * w * 0.1, 3.0, d / 2 + 0.6, i % 2 ? 0xffffff : RP([0xe53935, 0x1e88e5, 0x43a047]), { rx: 0.35 });
    const p = b.world(-w * 0.15, 3.5, d / 2 + 0.08);
    sign(shopName, p.x, p.y, p.z, b.rotY, Math.min(6, w * 0.5), 0.9, { bg: '#263238', fg: '#ffe082' });
  }
}

// ---------- small shop (one storey, glass front) ----------
export function shop(b, w, d, name, color, signOpts = {}) {
  b.box(w, 4.5, d, 0, 2.25, 0, color, { ol: 1, t: 0.05 });
  b.collider(w, 4.5, d, 0, 2.25, 0);
  b.box(w - 1.2, 2.8, 0.12, 0, 1.6, d / 2 + 0.03, 0x9bd1f5, { kind: 'glass' });
  b.box(w - 1.0, 0.15, 0.2, 0, 3.05, d / 2 + 0.06, 0xffffff);
  const stripes = Math.floor(w / 1);
  for (let i = 0; i < stripes; i++) b.box(w / stripes, 0.12, 1.3, -w / 2 + (i + 0.5) * w / stripes, 3.3, d / 2 + 0.6, i % 2 ? 0xffffff : (signOpts.awning || 0xe53935), { rx: 0.4 });
  b.box(w + 0.2, 0.4, d + 0.2, 0, 4.7, 0, 0xeeeeee, { ol: 1, t: 0.03 });
  const p = b.world(0, 4.0, d / 2 + 0.1);
  sign(name, p.x, p.y, p.z, b.rotY, Math.min(5, w * 0.7), 0.9, signOpts);
}

// ---------- blocks ----------
const lotRow = (cx, cz, side) => {
  // side 'S' faces +Z (front toward road z=cz+30), 'N' faces -Z
  const ry = side === 'S' ? 0 : Math.PI;
  const z = side === 'S' ? cz + 21 - 9 : cz - 21 + 9;
  return [-14, 0, 14].map(o => new Builder(cx + (side === 'S' ? o : -o), 0, z, ry));
};
function houseBlock(cx, cz) { for (const s of ['S', 'N']) for (const b of lotRow(cx, cz, s)) houseLots.push(b); }
function apartmentBlock(cx, cz) {
  for (const s of ['S', 'N']) {
    const ry = s === 'S' ? 0 : Math.PI, z = s === 'S' ? cz + 12 : cz - 12;
    for (const o of [-10.5, 10.5]) apartment(new Builder(cx + o, 0, z, ry), RR(15, 18.5), RR(12, 14), Math.floor(RR(4, 10)), R() < 0.5 ? RP(['مقهى النخلة', 'صيدلية', 'سوبرماركت', 'مطعم بيتزا', 'حلاق']) : null);
  }
  const b = new Builder(cx, 0, cz);
  for (let i = -2; i <= 2; i++) tree(b, i * 7, 0);
}
function shopsBlock(cx, cz) {
  const names = [['مخبز السعادة', 0xffcc80, 0xe53935], ['إلكترونيات تك', 0x90caf9, 0x1e88e5], ['أثاث الملوك', 0xd7ccc8, 0x6d4c41], ['ساعات فاخرة', 0x263238, 0xffc107], ['زهور', 0xf8bbd0, 0xd81b60], ['ألعاب', 0xfff59d, 0x43a047]];
  let k = 0;
  for (const s of ['S', 'N']) {
    const ry = s === 'S' ? 0 : Math.PI, z = s === 'S' ? cz + 15 : cz - 15;
    for (const o of [-14, 0, 14]) { const [n, c, a] = names[k++ % names.length]; shop(new Builder(cx + (s === 'S' ? o : -o), 0, z, ry), 12, 10, n, c, { awning: a, bg: '#1d1b2f', fg: '#ffe082' }); }
  }
  const b = new Builder(cx, 0, cz);
  b.box(30, 0.04, 6, 0, 0.05, 0, 0x8d8d8d);
  for (let i = -2; i <= 2; i++) { tree(b, i * 6, 0, 'round', 0.9); }
}
function park(cx, cz) {
  const b = new Builder(cx, 0, cz);
  b.box(42, 0.06, 4, 0, 0.09, 0, 0xe0c9a6); b.box(4, 0.06, 42, 0, 0.09, 0, 0xe0c9a6);
  // fountain
  b.cyl(5, 0.7, 0, 0.35, 0, 0xcfd8dc, { ol: 1, t: 0.05, col: 0 });
  b.collider(8.2, 0.7, 8.2, 0, 0.35, 0);
  b.cyl(4.5, 0.2, 0, 0.62, 0, 0x4fc3f7, { kind: 'glass' });
  b.cyl(0.6, 2.4, 0, 1.2, 0, 0xcfd8dc, { ol: 1, t: 0.04 }); b.cyl(1.6, 0.25, 0, 2.3, 0, 0xcfd8dc, { ol: 1, t: 0.03 });
  b.sphere(0.8, 0, 2.9, 0, 0x81d4fa, { kind: 'glass', sy: 1.4 });
  for (let a = 0; a < 8; a++) bench(b, Math.cos(a * Math.PI / 4) * 9, Math.sin(a * Math.PI / 4) * 9, -a * Math.PI / 4 + Math.PI / 2);
  for (let i = 0; i < 18; i++) { const x = RR(-19, 19), z = RR(-19, 19); if (Math.abs(x) > 4 && Math.abs(z) > 4 && Math.hypot(x, z) > 11) tree(b, x, z); }
  flowerBed(b, 12, 12, 4, 4); flowerBed(b, -12, -12, 4, 4); flowerBed(b, -12, 12, 3, 3);
  // playground
  const p = new Builder(cx + 13, 0, cz - 12);
  p.box(6, 0.1, 6, 0, 0.05, 0, 0xffcc80);
  p.box(0.2, 2.5, 0.2, -2, 1.25, -1, 0xe53935); p.box(0.2, 2.5, 0.2, -2, 1.25, 1, 0xe53935); p.box(1.6, 0.15, 2.2, -2.6, 2.4, 0, 0x1e88e5, { ol: 1, t: 0.03 });
  p.box(1, 0.1, 4, -0.5, 1.2, 0, 0xffeb3b, { rz: -0.55, ol: 1, t: 0.03 });
  p.box(3.2, 0.15, 0.15, 1.5, 2.5, 0, 0x43a047); p.box(0.15, 2.5, 0.15, 0, 1.25, 0, 0x43a047); p.box(0.15, 2.5, 0.15, 3, 1.25, 0, 0x43a047);
  p.box(0.6, 0.08, 0.3, 1, 0.7, 0, 0x6d4c41); p.box(0.6, 0.08, 0.3, 2, 0.7, 0, 0x6d4c41);
  p.collider(1.6, 2.5, 2.4, -2.3, 1.25, 0);
}
function tower(b, w, d, floors) { apartment(b, w, d, floors); }

// ---------- roads, sidewalks, street furniture ----------
function roads() {
  const b = new Builder();
  const span = 196;
  for (const r of ROADS) {
    b.box(span * 2, 0.02, RW, 0, 0.01, r, 0x3b3f4a);
    b.box(RW, 0.022, span * 2, r, 0.011, 0, 0x3b3f4a);
    for (let s = -span; s < span; s += 6) {
      if (!ROADS.some(q => Math.abs(s - q) < 9)) { b.box(2.6, 0.03, 0.18, s, 0.025, r, 0xffffff); b.box(0.18, 0.03, 2.6, r, 0.025, s, 0xffffff); }
    }
    for (const q of ROADS) for (let i = -2; i <= 2; i++) {   // crosswalks
      b.box(0.7, 0.03, 3.2, q - 7.8, 0.026, r + i * 1.4 * 0 + i * 1.2, 0xf5f5f5, { ry: 0 });
    }
  }
  // crosswalk stripes: across each road just outside intersections
  for (const xr of ROADS) for (const zr of ROADS) for (let i = -2; i <= 2; i++) {
    b.box(0.8, 0.03, 3.4, xr + i * 2.2, 0.027, zr + 8, 0xf5f5f5);
    b.box(3.4, 0.03, 0.8, xr + 8, 0.027, zr + i * 2.2, 0xf5f5f5);
  }
  // sidewalks & grass inside each block (3x3 core blocks + outer ring)
  const blocks = [-120, -60, 0, 60, 120];
  for (const cx of blocks) for (const cz of blocks) {
    b.box(48, 0.08, 48, cx, 0.04, cz, 0xcfcac2);
    b.box(42, 0.1, 42, cx, 0.05, cz, 0x78c060);
    for (let a = -18; a <= 18; a += 18) { lamp(b, cx + a, cz + 22.6); lamp(b, cx + a, cz - 22.6, Math.PI); lamp(b, cx + 22.6, cz + a); lamp(b, cx - 22.6, cz + a); }
    for (const a of [-9, 9]) { tree(b, cx + a, cz + 22.5, 'round', 0.8); tree(b, cx + a, cz - 22.5, 'round', 0.8); tree(b, cx + 22.5, cz + a, 'round', 0.8); tree(b, cx - 22.5, cz + a, 'round', 0.8); }
    hydrant(b, cx + 13, cz + 22.2); trashBin(b, cx - 14, cz + 22.4); trashBin(b, cx + 22.4, cz - 14);
  }
  // outer ring sidewalks
  for (const s of [-1, 1]) {
    b.box(396, 0.08, 4, 0, 0.04, s * 158, 0xcfcac2); b.box(4, 0.08, 396, s * 158, 0.04, 0, 0xcfcac2);
  }
}

function parkedCars() {
  const segs = [[-196, -162], [-144, -96], [-84, -36], [-24, 24], [36, 84], [96, 144], [162, 196]];
  for (const r of ROADS) for (const [a0, a1] of segs) for (const side of [-1, 1]) {
    let s = a0 + RR(1, 6);
    while (s < a1 - 3) {
      if (R() < 0.62) {
        // road along X at z=r
        const zx = r + side * 4.4;
        if (!reserved.some(p => Math.hypot(p.x - s, p.z - zx) < p.r)) parkedCar(s, zx, side > 0 ? -Math.PI / 2 : Math.PI / 2);
        // road along Z at x=r
        const xz = r + side * 4.4;
        if (!reserved.some(p => Math.hypot(p.x - xz, p.z - s) < p.r)) parkedCar(xz, s, side > 0 ? Math.PI : 0);
      }
      s += RR(6.5, 9);
    }
  }
}

function commercial() {
  const S = (type, x, cz, W, D, name) => storeLots.push({ type, x, z: cz + 19 - D / 2, rotY: 0, W, D, name });
  const N = (type, x, cz, W, D, name) => storeLots.push({ type, x, z: cz - 19 + D / 2, rotY: Math.PI, W, D, name });
  // block (60,-60)
  S('bank', 48, -60, 18, 12, 'بنك الأمان');           S('jewelry', 72, -60, 13, 12, 'مجوهرات الذهبي');
  N('weapons', 47, -60, 14, 12, 'محل الأسلحة');       N('bank', 71, -60, 18, 12, 'البنك الوطني');
  // block (-60,60)
  S('jewelry', -72, 60, 13, 12, 'مجوهرات اللؤلؤة');   S('weapons', -48, 60, 14, 12, 'ترسانة المدينة');
  N('bank', -50, 60, 18, 12, 'بنك المدينة');          N('fence', -74, 60, 13, 12, 'تاجر المسروقات');
  // outer commercial blocks
  S('bank', 108, -60, 18, 12, 'بنك الشرق');            S('jewelry', 132, -60, 13, 12, 'مجوهرات الماسة');
  N('weapons', 107, -60, 14, 12, 'أسلحة الحارس');       N('jewelry', 131, -60, 13, 12, 'مجوهرات الياقوت');
  S('jewelry', -132, 120, 13, 12, 'مجوهرات القمر');     S('bank', -108, 120, 18, 12, 'بنك الغرب');
  N('weapons', -133, 120, 14, 12, 'ذخيرة المدينة');     N('bank', -109, 120, 18, 12, 'بنك الاتحاد');
  S('fence', -12, -120, 13, 12, 'سوق الحرامية');         S('jewelry', 12, -120, 13, 12, 'مجوهرات النيل');
  N('weapons', -13, -120, 14, 12, 'محل الأسلحة الجديد'); N('bank', 11, -120, 18, 12, 'بنك النهضة');
  for (const [x, z] of [[120, -60], [-120, 120], [0, -120]]) { mapBlocks.push({ x, z, kind: 'comm' }); for (const o of [-10.5, 10.5]) { /* filler behind stores is skipped: the stores fill the block */ } }
}

export function buildCity() {
  // ground
  const groundMat = toon(0x6fbf4f);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(800, 800), groundMat);
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
  G.scene.add(ground);
  roads();
  // blocks (0,0) = enterable house (house.js), (60,0) = jewelry street (jewelry.js)
  park(-60, 0);
  houseBlock(0, 60); houseBlock(-60, -60); houseBlock(60, 60);
  apartmentBlock(0, -60);
  commercial();
  // jewelry block filler: apartments behind the store
  for (const o of [-10.5, 10.5]) apartment(new Builder(60 + o, 0, -12, Math.PI), 17, 13, 6 + (o > 0 ? 2 : 0), o > 0 ? 'صيدلية' : null);
  // house block extras: neighbours behind the enterable house
  for (const b of lotRow(0, 0, 'N')) houseLots.push(b);
  // outer blocks of the bigger city
  const kinds = { '-120,-120': 'apt', '-60,-120': 'house', '60,-120': 'apt', '120,-120': 'apt', '-120,-60': 'house', '120,0': 'house',
    '-120,60': 'apt', '120,60': 'apt', '-60,120': 'apt', '0,120': 'house', '60,120': 'house', '120,120': 'park', '-120,0': 'park' };
  for (const [k, kind] of Object.entries(kinds)) {
    const [x, z] = k.split(',').map(Number); mapBlocks.push({ x, z, kind });
    if (kind === 'house') houseBlock(x, z); else if (kind === 'apt') apartmentBlock(x, z); else park(x, z);
  }
  mapBlocks.push({ x: -60, z: 0, kind: 'park' }, { x: 0, z: 60, kind: 'house' }, { x: -60, z: -60, kind: 'house' }, { x: 60, z: 60, kind: 'house' }, { x: 0, z: -60, kind: 'apt' }, { x: 60, z: -60, kind: 'comm' }, { x: -60, z: 60, kind: 'comm' }, { x: 0, z: 0, kind: 'house' }, { x: 60, z: 0, kind: 'comm' });
  // outer ring skyline towers
  for (let a = -172; a <= 172; a += 22.4) {
    for (const s of [-1, 1]) {
      tower(new Builder(a, 0, s * 174, s > 0 ? Math.PI : 0), RR(14, 19), RR(12, 16), Math.floor(RR(6, 16)));
      if (Math.abs(a) < 160) tower(new Builder(s * 174, 0, a, s > 0 ? -Math.PI / 2 : Math.PI / 2), RR(14, 19), RR(12, 16), Math.floor(RR(6, 16)));
    }
  }
  // countryside trees outside the ring + world boundary
  const b = new Builder();
  for (let i = 0; i < 90; i++) { const a = R() * Math.PI * 2, r = RR(212, 270); tree(b, Math.cos(a) * r, Math.sin(a) * r, R() < 0.5 ? 'pine' : 'round', RR(1.2, 2)); }
  for (const s of [-1, 1]) { staticBody(440, 10, 2, 0, 5, s * 204); staticBody(2, 10, 440, s * 204, 5, 0); }
  parkedCars();
  return groundMat;
}
