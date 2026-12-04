// core.js — shared engine state: renderer, scene, physics world, materials, static batching
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
export { THREE, CANNON };

// collision groups
export const GROUP = { STATIC: 1, PLAYER: 2, ITEM: 4, CAR: 8, NPC: 16, SHARD: 64 };

export const G = {
  scene: null, camera: null, renderer: null, world: null,
  items: [], interactables: [], vehicles: [], npcs: [], traffic: [],
  player: null, time: 0, dt: 0,
  noises: [], cull: [],
  wetZones: [],          // {x1,z1,x2,z2}
  indoorZones: [],       // {x1,z1,x2,z2, name}
  wetOutdoor: false,
  lostValue: 0, money: 0, actor: null,
  alarm: false, isMobile: false,
  nightFactor: 0,
  replaying: false, noShadow: false, quality: 0, itemById: new Map(), remote: [],
  net: { role: 'solo', use: it => it.use(), toastAll: null, send: () => {}, onSpawn: () => {}, onBreak: () => {}, onRemove: () => {} },
};
// suspicion is shared for the HUD/alarms, but every increase is also charged to the player who caused it (G.actor, else the local player),
// so the police can tell who is really a suspect and leave innocent players alone
let _susp = 0;
Object.defineProperty(G, 'suspicion', {
  enumerable: true, configurable: true,
  get() { return _susp; },
  set(v) {
    const d = v - _susp; _susp = v;
    if (d > 0 && G.net && G.net.role !== 'guest') { const a = G.actor || G.player; if (a) a.heat = Math.min(100, (a.heat || 0) + d); }
  },
});
// every player in the world (local first, then remote avatars)
G.players = () => [G.player, ...G.remote].filter(Boolean);

export const rand = (a, b) => a + Math.random() * (b - a);
export const randi = (a, b) => Math.floor(rand(a, b + 1));
export const pick = arr => arr[Math.floor(Math.random() * arr.length)];
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;


// ---------- fast broadphase: static colliders live in a spatial grid, only moving bodies are swept ----------
// (the city has ~6500 static boxes; the stock SAP broadphase re-sorts and scans all of them every physics step)
const BP_BASE = CANNON.Broadphase || (CANNON.NaiveBroadphase && Object.getPrototypeOf(CANNON.NaiveBroadphase)) || null;
const HybridBroadphase = !BP_BASE ? null : class extends BP_BASE {
  constructor(world) {
    super();
    this.cell = 6; this.grid = new Map(); this.planes = []; this.pending = []; this.movers = []; this.stamp = 0;
    this.setWorld(world);
  }
  setWorld(world) {
    this.world = world;
    world.addEventListener('addBody', e => { this.pending.push(e.body); });
  }
  _flush(world) {
    if (!this.pending.length) return;
    const ST = CANNON.Body.STATIC;
    for (const b of this.pending) if (b.world === world && b.type === ST) this._insert(b);
    this.pending.length = 0;
  }
  _insert(b) {
    b.updateAABB();
    if (b.shapes.length && b.shapes[0] instanceof CANNON.Plane) { this.planes.push(b); return; }
    const lo = b.aabb.lowerBound, hi = b.aabb.upperBound, c = this.cell;
    const x0 = Math.floor(lo.x / c), x1 = Math.floor(hi.x / c), z0 = Math.floor(lo.z / c), z1 = Math.floor(hi.z / c);
    if (!(x1 - x0 < 120 && z1 - z0 < 120)) { this.planes.push(b); return; }   // huge / odd shapes: test against everything
    for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) {
      const k = gx * 20011 + gz; let a = this.grid.get(k); if (!a) this.grid.set(k, a = []); a.push(b);
    }
  }
  collisionPairs(world, pairs1, pairs2) {
    this._flush(world);
    const ST = CANNON.Body.STATIC, SLEEP = CANNON.Body.SLEEPING, bodies = world.bodies, movers = this.movers, grid = this.grid, c = this.cell;
    movers.length = 0;
    for (let i = 0; i < bodies.length; i++) { const b = bodies[i]; if (b.type !== ST) { if (b.aabbNeedsUpdate) b.updateAABB(); movers.push(b); } }
    // moving body vs static grid
    for (let i = 0; i < movers.length; i++) {
      const m = movers[i];
      if (m.sleepState === SLEEP) continue;
      const lo = m.aabb.lowerBound, hi = m.aabb.upperBound;
      const x0 = Math.floor(lo.x / c), x1 = Math.floor(hi.x / c), z0 = Math.floor(lo.z / c), z1 = Math.floor(hi.z / c);
      if (!(x1 - x0 < 60 && z1 - z0 < 60)) continue;
      const st = ++this.stamp;
      for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) {
        const cellList = grid.get(gx * 20011 + gz); if (!cellList) continue;
        for (let k = 0; k < cellList.length; k++) {
          const s = cellList[k];
          if (s._st === st || s.world !== world || s.type !== ST) continue;
          s._st = st;
          if (!this.needBroadphaseCollision(m, s)) continue;
          const sl = s.aabb.lowerBound, su = s.aabb.upperBound;
          if (lo.x > su.x || hi.x < sl.x || lo.y > su.y || hi.y < sl.y || lo.z > su.z || hi.z < sl.z) continue;
          this.intersectionTest(m, s, pairs1, pairs2);
        }
      }
      for (let k = 0; k < this.planes.length; k++) { const pl = this.planes[k]; if (pl.world === world && this.needBroadphaseCollision(m, pl)) this.intersectionTest(m, pl, pairs1, pairs2); }
    }
    // moving vs moving: sweep along x
    movers.sort((a, b) => a.aabb.lowerBound.x - b.aabb.lowerBound.x);
    for (let i = 0; i < movers.length; i++) {
      const bi = movers[i], hx = bi.aabb.upperBound.x;
      for (let j = i + 1; j < movers.length; j++) {
        const bj = movers[j];
        if (bj.aabb.lowerBound.x > hx) break;
        if (!this.needBroadphaseCollision(bi, bj)) continue;
        const a = bi.aabb, b = bj.aabb;
        if (a.lowerBound.y > b.upperBound.y || a.upperBound.y < b.lowerBound.y || a.lowerBound.z > b.upperBound.z || a.upperBound.z < b.lowerBound.z) continue;
        this.intersectionTest(bi, bj, pairs1, pairs2);
      }
    }
  }
  // rays (grab / ground checks / camera / police line-of-sight) ask the broadphase which bodies touch their box
  aabbQuery(world, aabb, result = []) {
    this._flush(world);
    const ST = CANNON.Body.STATIC, bodies = world.bodies, c = this.cell, lo = aabb.lowerBound, hi = aabb.upperBound;
    const x0 = Math.floor(lo.x / c), x1 = Math.floor(hi.x / c), z0 = Math.floor(lo.z / c), z1 = Math.floor(hi.z / c);
    const st = ++this.stamp;
    if (x1 - x0 < 120 && z1 - z0 < 120) {
      for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) {
        const cellList = this.grid.get(gx * 20011 + gz); if (!cellList) continue;
        for (let k = 0; k < cellList.length; k++) {
          const s = cellList[k];
          if (s._st === st || s.world !== world || s.type !== ST) continue;
          s._st = st; if (s.aabb.overlaps(aabb)) result.push(s);
        }
      }
    }
    for (let k = 0; k < this.planes.length; k++) { const pl = this.planes[k]; if (pl.world === world) result.push(pl); }
    for (let i = 0; i < bodies.length; i++) { const b = bodies[i]; if (b.type === ST) continue; if (b.aabbNeedsUpdate) b.updateAABB(); if (b.aabb.overlaps(aabb)) result.push(b); }
    return result;
  }
};
// if the fast broadphase ever misbehaves, fall back to the stock one so the game keeps running
export function useStockBroadphase() { if (G.world && !G.stockBroadphase) { G.stockBroadphase = true; G.world.broadphase = new CANNON.SAPBroadphase(G.world); } }

// ---------- renderer / scene ----------
export function initCore(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !G.isMobile, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, G.isMobile ? 1 : 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  G.renderer = renderer;

  G.scene = new THREE.Scene();
  G.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 600);
  window.addEventListener('resize', () => {
    G.camera.aspect = window.innerWidth / window.innerHeight;
    G.camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -15, 0) });
  try { if (!HybridBroadphase) throw new Error('Broadphase base class missing'); world.broadphase = new HybridBroadphase(world); } catch (e) { console.warn(e); world.broadphase = new CANNON.SAPBroadphase(world); G.stockBroadphase = true; }
  world.allowSleep = true;
  world.solver.iterations = 8;
  world.defaultContactMaterial.friction = 0.4;
  world.defaultContactMaterial.restitution = 0.05;
  G.world = world;

  // physics materials
  PM.ground = new CANNON.Material('ground');
  PM.item = new CANNON.Material('item');
  PM.player = new CANNON.Material('player');
  PM.car = new CANNON.Material('car');
  const cm = (a, b, friction, restitution = 0.05) => world.addContactMaterial(new CANNON.ContactMaterial(a, b, { friction, restitution }));
  cm(PM.ground, PM.item, 0.45);
  cm(PM.item, PM.item, 0.5);
  cm(PM.player, PM.ground, 0.0);
  cm(PM.player, PM.item, 0.05);
  cm(PM.player, PM.car, 0.0);
  cm(PM.player, PM.player, 0.0);
  cm(PM.car, PM.ground, 0.0);
  cm(PM.car, PM.item, 0.55);
  cm(PM.car, PM.car, 0.1, 0.2);

  // ground plane
  const plane = new CANNON.Body({ mass: 0, material: PM.ground, collisionFilterGroup: GROUP.STATIC });
  plane.addShape(new CANNON.Plane());
  plane.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  world.addBody(plane);
}
export const PM = {};

// ---------- materials ----------
let _grad;
export function gradientMap() {
  if (_grad) return _grad;
  const t = new THREE.DataTexture(new Uint8Array([70, 150, 215, 255]), 4, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return (_grad = t);
}
const _toon = new Map();
export function toon(color, extra = {}) {
  const key = color + JSON.stringify(extra);
  if (_toon.has(key)) return _toon.get(key);
  const m = new THREE.MeshToonMaterial({ color, gradientMap: gradientMap(), ...extra });
  _toon.set(key, m);
  return m;
}
export const MAT = {};
function makeMaterials() {
  MAT.solid = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradientMap() });
  MAT.glass = new THREE.MeshPhongMaterial({ vertexColors: true, transparent: true, opacity: 0.32, shininess: 120, specular: 0xffffff, depthWrite: false });
  MAT.glass.userData.noShadow = true;
  MAT.winLit = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradientMap(), emissive: 0xffc768, emissiveIntensity: 0 });
  MAT.winLit.userData.noCast = true;
  MAT.glow = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradientMap(), emissive: 0xfff1c0, emissiveIntensity: 0 });
  MAT.glow.userData.noCast = true;
  MAT.outline = new THREE.MeshBasicMaterial({ color: 0x1d1830, side: THREE.BackSide });
  MAT.outline.userData.noShadow = true;
  MAT.itemSolid = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradientMap() });
}

// ---------- unit geometries (non-indexed so they can be merged) ----------
const NI = g => (g.index ? g.toNonIndexed() : g);
export const GEO = {};
function makeGeos() {
  GEO.box = NI(new THREE.BoxGeometry(1, 1, 1));
  GEO.cyl = NI(new THREE.CylinderGeometry(1, 1, 1, 14));
  GEO.cyl8 = NI(new THREE.CylinderGeometry(1, 1, 1, 8));
  GEO.cone = NI(new THREE.ConeGeometry(1, 1, 12));
  GEO.pyr = NI(new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4)); // unit square pyramid
  GEO.prism = NI(new THREE.CylinderGeometry(1, 1, 1, 3).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2)); // prism along X, apex +Y (y:1..-0.5, half-width .866)
  GEO.sphere = NI(new THREE.SphereGeometry(1, 14, 10));
  GEO.blob = NI(new THREE.IcosahedronGeometry(1, 1));
  GEO.torus = NI(new THREE.TorusGeometry(1, 0.25, 8, 20));
}
makeGeos();   // geometries must exist as soon as the module loads (items.js reads them at import time)
export function initMaterials() { makeMaterials(); }

// ---------- static batching (vertex colours, chunked by 60m cells) ----------
const batches = new Map();
const _c = new THREE.Color();
export function bake(template, color, matrix, kind = 'solid') {
  const g = template.clone().applyMatrix4(matrix);
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  _c.set(color);
  for (let i = 0; i < n; i++) { col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const cx = Math.floor(matrix.elements[12] / 60), cz = Math.floor(matrix.elements[14] / 60);
  const key = kind + '|' + cx + '|' + cz;
  if (!batches.has(key)) batches.set(key, { kind, list: [] });
  batches.get(key).list.push(g);
}
export function flushBatches() {
  for (const { kind, list } of batches.values()) {
    if (!list.length) continue;
    const geo = mergeGeometries(list, false);
    list.forEach(g => g.dispose());
    const mat = MAT[kind];
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = !mat.userData.noShadow && !mat.userData.noCast;
    mesh.receiveShadow = !mat.userData.noShadow;
    if (kind === 'glass') mesh.renderOrder = 2;
    G.scene.add(mesh);
  }
  batches.clear();
}

export function staticBody(w, h, d, x, y, z, rotY = 0, material = PM.ground) {
  const b = new CANNON.Body({ mass: 0, material, collisionFilterGroup: GROUP.STATIC });
  b.addShape(new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2)));
  b.position.set(x, y, z);
  if (rotY) b.quaternion.setFromEuler(0, rotY, 0);
  G.world.addBody(b);
  return b;
}

// ---------- Builder: places baked shapes in a local frame (position + rotY) ----------
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3();
export class Builder {
  constructor(x = 0, y = 0, z = 0, rotY = 0) {
    this.base = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, 0)), new THREE.Vector3(1, 1, 1));
    this.rotY = rotY;
  }
  m(x, y, z, sx, sy, sz, o = {}) {
    _p.set(x, y, z); _q.setFromEuler(_e.set(o.rx || 0, o.ry || 0, o.rz || 0)); _s.set(sx, sy, sz);
    return new THREE.Matrix4().compose(_p, _q, _s).premultiply(this.base);
  }
  world(x, y, z) { return new THREE.Vector3(x, y, z).applyMatrix4(this.base); }
  shape(geo, sx, sy, sz, x, y, z, color, o = {}) {
    bake(geo, color, this.m(x, y, z, sx, sy, sz, o), o.kind || 'solid');
    if (o.ol) {
      const t = o.t || 0.04;
      const k = o.olScale ? [1 + o.olScale, 1 + o.olScale, 1 + o.olScale] : [(sx + 2 * t) / sx, (sy + 2 * t) / sy, (sz + 2 * t) / sz];
      bake(geo, 0x000000, this.m(x, y, z, sx * k[0], sy * k[1], sz * k[2], o), 'outline');
    }
  }
  box(w, h, d, x, y, z, color, o = {}) {
    this.shape(GEO.box, w, h, d, x, y, z, color, o);
    if (o.col) this.collider(w, h, d, x, y, z, o.ry || 0);
  }
  cyl(r, h, x, y, z, color, o = {}) { this.shape(o.seg8 ? GEO.cyl8 : GEO.cyl, r, h, r, x, y, z, color, o); if (o.col) this.collider(r * 1.6, h, r * 1.6, x, y, z); }
  cone(r, h, x, y, z, color, o = {}) { this.shape(GEO.cone, r, h, r, x, y, z, color, o); }
  sphere(r, x, y, z, color, o = {}) { this.shape(GEO.sphere, r, r * (o.sy || 1), r, x, y, z, color, o); }
  blob(r, x, y, z, color, o = {}) { this.shape(GEO.blob, r, r * (o.sy || 1), r, x, y, z, color, { ...o, olScale: o.ol ? 0.06 : 0 }); }
  pyramid(w, h, d, x, y, z, color, o = {}) { this.shape(GEO.pyr, w, h, d, x, y + h / 2, z, color, o); }
  // gable roof: base at y, ridge along X (width w = along ridge), d = span, h = height
  gable(w, h, d, x, y, z, color, o = {}) {
    // prism geometry: triangle radius 1 in YZ plane (after rotateZ the axis is X). apex +Y.
    // triangle radius1: apex y=1, base y=-0.5, half base = 0.866 → scale z by d/1.732, y by h/1.5
    const sy = h / 1.5, sz = d / 1.732;
    this.shape(GEO.prism, w, sy, sz, x, y + 0.5 * sy, z, color, { ...o, olScale: o.ol ? 0.03 : 0 });
  }
  collider(w, h, d, x, y, z, ry = 0) {
    const p = this.world(x, y, z);
    return staticBody(w, h, d, p.x, p.y, p.z, this.rotY + ry);
  }
}

// ---------- canvas textures ----------
export function textTexture(text, { w = 512, h = 128, bg = '#1b2a1f', fg = '#ffd36b', font = 'Lalezar, Cairo, sans-serif', size = 72, border = '#ffd36b' } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, w, h);
  if (border) { x.strokeStyle = border; x.lineWidth = 8; x.strokeRect(8, 8, w - 16, h - 16); }
  x.fillStyle = fg; x.font = `${size}px ${font}`; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.direction = 'rtl';
  x.shadowColor = 'rgba(0,0,0,.5)'; x.shadowBlur = 6;
  x.fillText(text, w / 2, h / 2 + 4);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
export function patternTexture(kind, a = '#c98a4b', b = '#a86a33', rep = 4) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d');
  if (kind === 'planks') {
    for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? a : b; x.fillRect(0, i * 32, 256, 32); x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(0, i * 32, 256, 2); x.fillRect(((i * 97) % 256), i * 32, 2, 32); }
  } else if (kind === 'checker') {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { x.fillStyle = (i + j) % 2 ? a : b; x.fillRect(i * 64, j * 64, 64, 64); }
  } else if (kind === 'marble') {
    x.fillStyle = a; x.fillRect(0, 0, 256, 256);
    x.strokeStyle = b; x.lineWidth = 2;
    for (let i = 0; i < 9; i++) { x.beginPath(); x.moveTo(Math.random() * 256, 0); x.bezierCurveTo(Math.random() * 256, 80, Math.random() * 256, 170, Math.random() * 256, 256); x.stroke(); }
    x.strokeStyle = 'rgba(0,0,0,.15)'; x.lineWidth = 3; x.strokeRect(0, 0, 256, 256);
  } else if (kind === 'rug') {
    x.fillStyle = a; x.fillRect(0, 0, 256, 256); x.strokeStyle = b; x.lineWidth = 14; x.strokeRect(14, 14, 228, 228);
    x.lineWidth = 6; x.strokeRect(40, 40, 176, 176); x.fillStyle = b; x.beginPath(); x.arc(128, 128, 40, 0, 7); x.fill();
  } else if (kind === 'stripes') {
    for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? a : b; x.fillRect(i * 32, 0, 32, 256); }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep);
  return t;
}
export function paintingTexture(seed = 0) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 200;
  const x = c.getContext('2d');
  const pal = [['#264653', '#2a9d8f', '#e9c46a', '#f4a261', '#e76f51'], ['#1d3557', '#457b9d', '#a8dadc', '#f1faee', '#e63946'], ['#3d1e6d', '#8338ec', '#ff006e', '#fb5607', '#ffbe0b']][seed % 3];
  const g = x.createLinearGradient(0, 0, 0, 200); g.addColorStop(0, pal[0]); g.addColorStop(1, pal[1]);
  x.fillStyle = g; x.fillRect(0, 0, 256, 200);
  if (seed % 2 === 0) { // landscape
    x.fillStyle = pal[3]; x.beginPath(); x.arc(190, 60, 28, 0, 7); x.fill();
    x.fillStyle = pal[2]; x.beginPath(); x.moveTo(0, 200); x.lineTo(80, 90); x.lineTo(150, 200); x.fill();
    x.fillStyle = pal[4]; x.beginPath(); x.moveTo(90, 200); x.lineTo(170, 110); x.lineTo(256, 200); x.fill();
  } else { // abstract
    for (let i = 0; i < 12; i++) { x.fillStyle = pal[i % 5]; x.globalAlpha = 0.8; x.beginPath(); x.arc(Math.random() * 256, Math.random() * 200, 10 + Math.random() * 40, 0, 7); x.fill(); }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// add outline (inverted hull) to a mesh with a smooth geometry (characters, items)
export function addOutline(mesh, scale = 1.06) {
  const o = new THREE.Mesh(mesh.geometry, MAT.outline);
  o.scale.setScalar(scale);
  o.raycast = () => {};
  mesh.add(o);
  return o;
}

// merge coloured parts into one vertex-coloured geometry: parts = [[geo, color, matrix], ...]
export function mergeParts(parts) {
  const list = parts.map(([geo, color, m]) => {
    const g = (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(m);
    const n = g.attributes.position.count, col = new Float32Array(n * 3);
    _c.set(color);
    for (let i = 0; i < n; i++) { col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
    return g;
  });
  return mergeGeometries(list, false);
}
export const M4 = (x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));

export function inZone(list, x, z) { return list.find(r => x > r.x1 && x < r.x2 && z > r.z1 && z < r.z2); }

// ---------- noise events: residents wake up when something loud happens near them ----------
export function makeNoise(x, z, radius) { G.noises.push({ x, z, r: radius }); if (G.net.role === 'guest' && !G.replaying) G.net.send({ t: 'noise', x, z, r: radius }); }
// objects that are only visible/updated near the player: { group, x, z, r }
export function addCull(group, x, z, r = 70) { G.cull.push({ group, x, z, r }); }
