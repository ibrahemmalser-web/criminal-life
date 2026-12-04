// house.js — the first fully enterable house: rooms, doors, windows, drawers, wall safe, secret room
import { THREE, CANNON, G, GROUP, PM, Builder, toon, patternTexture, addOutline } from 'app/core';
import { spawnItem, unhang } from 'app/items';
import { addInteract, makeDoor, makeWindow, makeContainer } from 'app/interact';
import { tree } from 'app/city';
import { toast } from 'app/hud';
import { sfx } from 'app/sound';

const FLOOR = 0.15, WH = 3.2;  // floor top, wall height

// axis-aligned wall with openings: openings = [{c, w, y0, y1}] (c measured along the wall from its start coord)
export function buildWall(b, x1, z1, x2, z2, openings = [], color = 0xf3e1c7, { h = WH, base = FLOOR, t = 0.2 } = {}) {
  const alongX = z1 === z2;
  const a0 = alongX ? Math.min(x1, x2) : Math.min(z1, z2), a1 = alongX ? Math.max(x1, x2) : Math.max(z1, z2);
  const fixed = alongX ? z1 : x1;
  const seg = (s0, s1, y0, y1) => {
    if (s1 - s0 < 0.01 || y1 - y0 < 0.01) return;
    const c = (s0 + s1) / 2, len = s1 - s0, hh = y1 - y0, yc = (y0 + y1) / 2;
    if (alongX) b.box(len, hh, t, c, yc, fixed, color, { ol: 1, t: 0.03, col: 1 });
    else b.box(t, hh, len, fixed, yc, c, color, { ol: 1, t: 0.03, col: 1 });
  };
  let cur = a0;
  for (const o of [...openings].sort((p, q) => p.c - q.c)) {
    const s0 = o.c - o.w / 2, s1 = o.c + o.w / 2;
    seg(cur, s0, base, base + h);
    seg(s0, s1, base, o.y0);          // below opening (window sill)
    seg(s0, s1, o.y1, base + h);      // above opening
    cur = s1;
  }
  seg(cur, a1, base, base + h);
}
function floorMesh(x1, z1, x2, z2, tex, y = FLOOR + 0.005) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(x2 - x1, z2 - z1), new THREE.MeshToonMaterial({ map: tex, gradientMap: toon(0xffffff).gradientMap }));
  m.rotation.x = -Math.PI / 2; m.position.set((x1 + x2) / 2, y, (z1 + z2) / 2); m.receiveShadow = true;
  G.scene.add(m); return m;
}
const DOOR = (c, w = 1.1) => ({ c, w, y0: FLOOR, y1: FLOOR + 2.25 });
const WIN = c => ({ c, w: 1.6, y0: 0.75, y1: 2.45 });

export function buildHouse(OX = 0, OZ = 8) {
  const b = new Builder(OX, 0, OZ);
  const W = (x, y, z) => new THREE.Vector3(OX + x, y, OZ + z);
  G.indoorZones.push({ x1: OX - 8, x2: OX + 8, z1: OZ - 9, z2: OZ + 6, name: 'البيت' });

  // ---- slab, floors, ceiling, roof ----
  b.box(16.4, FLOOR, 12.4, 0, FLOOR / 2, 0, 0xbdb5a6, { col: 1 });
  b.box(4.4, FLOOR, 3.2, 5, FLOOR / 2, -7.5, 0xbdb5a6, { col: 1 });
  floorMesh(OX - 8, OZ - 1, OX + 1, OZ + 6, patternTexture('planks', '#c98a4b', '#b8783d', 3));
  floorMesh(OX + 1, OZ, OX + 8, OZ + 6, patternTexture('checker', '#f4f1ea', '#5b6b8c', 4));
  floorMesh(OX - 8, OZ - 6, OX + 1, OZ - 1, patternTexture('planks', '#9c6b43', '#8a5a35', 3));
  floorMesh(OX + 1, OZ - 6, OX + 8, OZ, patternTexture('planks', '#7d5a3c', '#6e4e33', 3));
  floorMesh(OX + 3, OZ - 9, OX + 7, OZ - 6, patternTexture('checker', '#3b3b46', '#2a2a33', 2));
  const rug = floorMesh(OX - 6, OZ + 1, OX - 1.5, OZ + 4.5, patternTexture('rug', '#7b2d3b', '#e8c27a', 1), FLOOR + 0.012);
  b.box(16.6, 0.25, 12.6, 0, FLOOR + WH + 0.12, 0, 0xfaf7f0, { col: 1 });
  b.box(4.6, 0.25, 3.4, 5, FLOOR + WH + 0.12, -7.5, 0x8d8d8d, { col: 1 });
  b.gable(17.4, 3.2, 13.4, 0, FLOOR + WH + 0.25, 0, 0xb03a2e, { ol: 1 });
  b.box(0.9, 2.4, 0.9, -5, FLOOR + WH + 2.2, -2.5, 0x8d6e63, { ol: 1, t: 0.03 });

  // ---- exterior walls ----
  const ext = 0xf3e1c7, int = 0xf7efe4;
  buildWall(b, -8, 6, 8, 6, [DOOR(-3), WIN(-6), WIN(5)], ext);
  buildWall(b, -8, -6, 8, -6, [WIN(-4), DOOR(5, 1.4)], ext);
  buildWall(b, -8, -6, -8, 6, [WIN(2.5)], ext);
  buildWall(b, 8, -6, 8, 6, [DOOR(3, 1.0), WIN(-3)], ext);
  // interior
  buildWall(b, -8, -1, 1, -1, [DOOR(-4.5, 1.0)], int);
  buildWall(b, 1, -6, 1, 6, [DOOR(-3.5, 1.0), DOOR(3, 1.4)], int);
  buildWall(b, 1, 0, 8, 0, [DOOR(4.5, 1.0)], int);
  // secret room
  buildWall(b, 3, -9, 7, -9, [], 0x9e9e9e); buildWall(b, 3, -9, 3, -6, [], 0x9e9e9e); buildWall(b, 7, -9, 7, -6, [], 0x9e9e9e);
  // baseboards & trims (front)
  b.box(16.4, 0.3, 0.3, 0, 0.3, 6.2, 0xd7c4a8);
  for (const x of [-8, 8]) for (const z of [-6, 6]) b.box(0.35, WH + 0.3, 0.35, x, (WH + 0.3) / 2, z, 0xffffff, { ol: 1, t: 0.02 });

  // ---- doors & windows ----
  makeDoor({ hx: OX - 3.55, hz: OZ + 6, width: 1.1, color: 0x2e5e8c, locked: 2.5, label: 'الباب الأمامي' });
  makeDoor({ hx: OX - 5.0, hz: OZ - 1, width: 1.0, color: 0xc8a27a, label: 'باب غرفة النوم' });
  makeDoor({ hx: OX + 1, hz: OZ - 3.0, width: 1.0, baseRot: Math.PI / 2, color: 0xc8a27a, label: 'باب المكتب' });
  makeDoor({ hx: OX + 4.0, hz: OZ, width: 1.0, color: 0xc8a27a, openDir: -1, label: 'الباب' });
  makeDoor({ hx: OX + 8, hz: OZ + 3.5, width: 1.0, baseRot: Math.PI / 2, openDir: -1, color: 0x6d4c41, label: 'باب المطبخ' });
  makeWindow({ x: OX - 6, y: 1.6, z: OZ + 6, w: 1.6, h: 1.7 });
  makeWindow({ x: OX + 5, y: 1.6, z: OZ + 6, w: 1.6, h: 1.7 });
  makeWindow({ x: OX - 4, y: 1.6, z: OZ - 6, w: 1.6, h: 1.7 });
  makeWindow({ x: OX - 8, y: 1.6, z: OZ + 2.5, w: 1.6, h: 1.7, axis: 'x' });
  makeWindow({ x: OX + 8, y: 1.6, z: OZ - 3, w: 1.6, h: 1.7, axis: 'x' });

  // ---- interior light ----
  const light = new THREE.PointLight(0xffe2b0, 22, 16, 1.6); light.position.copy(W(0, 3.0, 0)); G.scene.add(light);
  for (const [x, z] of [[-3.5, 2.5], [4.5, 3], [-4.5, -3.5], [4.5, -3]]) { b.cyl(0.35, 0.08, x, FLOOR + WH - 0.05, z, 0xfff6d0, { kind: 'glow' }); }

  // ===== LIVING ROOM (x -8..1, z -1..6) =====
  b.box(2.0, 0.5, 0.45, -3.5, FLOOR + 0.25, -0.65, 0x5d4037, { ol: 1, t: 0.02, col: 1 });
  spawnItem('tv', OX - 3.5, FLOOR + 0.5 + 0.43, OZ - 0.7, { home: 'house' });
  spawnItem('console', OX - 2.9, FLOOR + 0.55, OZ - 0.55, { home: 'house' });
  spawnItem('speaker', OX - 5.1, FLOOR + 0.4, OZ - 0.6, { home: 'house' });
  spawnItem('speaker', OX - 1.9, FLOOR + 0.4, OZ - 0.6, { home: 'house' });
  spawnItem('sofa', OX - 3.6, FLOOR + 0.43, OZ + 3.8, { ry: Math.PI, home: 'house' });
  b.box(1.2, 0.4, 0.7, -3.6, FLOOR + 0.2, 1.9, 0x8d6e63, { ol: 1, t: 0.02, col: 1 });
  spawnItem('laptop', OX - 3.9, FLOOR + 0.45, OZ + 1.9, { home: 'house' });
  spawnItem('phone', OX - 3.2, FLOOR + 0.43, OZ + 2.0, { ry: 0.6, home: 'house' });
  b.box(0.5, 0.6, 0.5, -7.4, FLOOR + 0.3, 5.3, 0x6d4c41, { col: 1 });
  spawnItem('vase', OX - 7.4, FLOOR + 0.6 + 0.31, OZ + 5.3, { home: 'house' });
  spawnItem('lamp', OX - 0.4, FLOOR + 0.46, OZ + 5.3, { home: 'house' });
  spawnItem('painting', OX - 7.86, 1.9, OZ + 4.4, { ry: Math.PI / 2, hung: true, artSeed: 0, home: 'house' });
  // bookcase (static) with drawer
  b.box(1.6, 2.0, 0.4, -7.75, FLOOR + 1.0, 0.2, 0x7a4b2a, { ry: Math.PI / 2, ol: 1, t: 0.02, col: 1 });
  for (let i = 0; i < 3; i++) for (let j = 0; j < 6; j++) b.box(0.25, 0.32, 0.08 + (j % 3) * 0.03, -7.6, FLOOR + 0.55 + i * 0.6, -0.4 + j * 0.24, [0xc0392b, 0x2e86c1, 0x27ae60, 0xf39c12][(i + j) % 4], { ry: Math.PI / 2 });

  // ===== KITCHEN (x 1..8, z 0..6) =====
  b.box(2.8, 0.9, 0.65, 2.8, FLOOR + 0.45, 5.6, 0xf5f5f5, { ol: 1, t: 0.02, col: 1 });
  b.box(2.9, 0.06, 0.7, 2.8, FLOOR + 0.92, 5.6, 0x37474f);
  b.box(0.65, 0.9, 2.0, 7.6, FLOOR + 0.45, 1.3, 0xf5f5f5, { ol: 1, t: 0.02, col: 1 });
  b.box(0.7, 0.06, 2.1, 7.6, FLOOR + 0.92, 1.3, 0x37474f);
  b.box(0.6, 0.02, 0.45, 2.2, FLOOR + 0.96, 5.6, 0xb0bec5); // sink
  spawnItem('microwave', OX + 7.6, FLOOR + 0.95 + 0.16, OZ + 1.0, { ry: -Math.PI / 2, home: 'house' });
  spawnItem('fridge', OX + 7.35, FLOOR + 0.93, OZ + 5.4, { ry: -Math.PI / 2, home: 'house' });
  spawnItem('table', OX + 3.2, FLOOR + 0.39, OZ + 2.6, { home: 'house' });
  spawnItem('chair', OX + 2.7, FLOOR + 0.48, OZ + 1.7, { home: 'house' });
  spawnItem('chair', OX + 3.7, FLOOR + 0.48, OZ + 3.5, { ry: Math.PI, home: 'house' });
  spawnItem('phone', OX + 3.4, FLOOR + 0.81, OZ + 2.7, { home: 'house' });
  // kitchen drawers (2) on front counter
  for (const [x, lbl] of [[2.2, 'درج المطبخ'], [3.4, 'درج المطبخ']]) {
    const front = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.2, 0.05), toon(0xdfe6ea));
    front.position.copy(W(x, FLOOR + 0.75, 5.26)); G.scene.add(front);
    makeContainer({ front, slide: new THREE.Vector3(0, 0, -0.35), at: W(x, FLOOR + 0.9, 4.9), label: lbl, loot: [['cash', 0.4], ['phone', 0.15], ['watch', 0.1]], home: 'house' });
  }
  // wet floor: puddle + sign  (slippery if you run!)
  const pud = new THREE.Mesh(new THREE.CircleGeometry(1.1, 24), new THREE.MeshPhongMaterial({ color: 0x8fd3ff, transparent: true, opacity: 0.55, shininess: 150 }));
  pud.rotation.x = -Math.PI / 2; pud.position.copy(W(5.6, FLOOR + 0.015, 4.2)); G.scene.add(pud);
  G.wetZones.push({ x1: OX + 4.5, x2: OX + 6.7, z1: OZ + 3.1, z2: OZ + 5.3 });
  b.box(0.45, 0.6, 0.04, 6.6, FLOOR + 0.3, 3.2, 0xffd400, { rx: 0.25, ol: 1, t: 0.02 });
  b.box(0.45, 0.6, 0.04, 6.6, FLOOR + 0.3, 3.4, 0xffd400, { rx: -0.25, ol: 1, t: 0.02 });

  // ===== BEDROOM (x -8..1, z -6..-1) =====
  b.box(2.2, 0.5, 2.0, -6.8, FLOOR + 0.25, -3.5, 0x8d6e63, { ol: 1, t: 0.02, col: 1 });
  b.box(2.1, 0.25, 1.95, -6.8, FLOOR + 0.62, -3.5, 0xfafafa);
  b.box(1.3, 0.12, 1.9, -6.2, FLOOR + 0.8, -3.5, 0x5c6bc0);
  b.box(0.45, 0.2, 0.7, -7.6, FLOOR + 0.82, -3.0, 0xffffff); b.box(0.45, 0.2, 0.7, -7.6, FLOOR + 0.82, -4.0, 0xffffff);
  b.box(0.15, 1.3, 2.1, -7.9, FLOOR + 0.65, -3.5, 0x5d4037, { ol: 1, t: 0.02, col: 1 });
  for (const z of [-5.0, -2.0]) {
    b.box(0.6, 0.55, 0.55, -7.55, FLOOR + 0.275, z, 0x6d4c41, { ol: 1, t: 0.02, col: 1 });
    const front = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.18, 0.45), toon(0x8d6e63));
    front.position.copy(W(-7.23, FLOOR + 0.4, z)); G.scene.add(front);
    makeContainer({ front, slide: new THREE.Vector3(0.3, 0, 0), at: W(-7.0, FLOOR + 0.6, z), label: 'درج الكومودينو', loot: [['watch', 0.35], ['ring', 0.25], ['cash', 0.3]], tries: 2, home: 'house' });
  }
  spawnItem('lamp', OX - 7.55, FLOOR + 0.55 + 0.46, OZ - 5.0, { home: 'house' });
  // wardrobe with doors
  b.box(1.4, 2.2, 0.6, -2.2, FLOOR + 1.1, -5.65, 0xa1887f, { ol: 1, t: 0.02, col: 1 });
  for (const s of [-1, 1]) {
    const g = new THREE.Group(); g.position.copy(W(-2.2 + s * 0.7, FLOOR + 1.1, -5.33)); G.scene.add(g);
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.69, 2.1, 0.04), toon(0xbcaaa4)); p.position.x = -s * 0.345; g.add(p);
    makeContainer({ front: g, rotate: s * 1.6, at: W(-2.2 + s * 0.35, FLOOR + 1.0, -4.9), label: 'الخزانة', loot: [['cash', 0.35], ['necklace', 0.12], ['laptop', 0.15], ['watch', 0.15]], tries: 2, home: 'house' });
  }
  // desk + laptop
  b.box(0.7, 0.75, 1.4, 0.45, FLOOR + 0.375, -2.6, 0xb5763f, { ol: 1, t: 0.02, col: 1 });
  spawnItem('laptop', OX + 0.45, FLOOR + 0.8, OZ - 2.6, { ry: Math.PI / 2, home: 'house' });
  // hidden wall safe behind painting (bedroom side of wall z=-1)
  b.box(0.6, 0.6, 0.1, -6.5, 1.85, -1.12, 0x37474f);
  const safeDoor = new THREE.Group(); safeDoor.position.copy(W(-6.78, 1.85, -1.18)); G.scene.add(safeDoor);
  const sdm = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.54, 0.04), toon(0x546e7a)); sdm.position.x = 0.27; safeDoor.add(sdm);
  const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 16), toon(0xd5dbe3)); dial.rotation.x = Math.PI / 2; dial.position.set(0.27, 0, -0.04); safeDoor.add(dial);
  const painting = spawnItem('painting', OX - 6.5, 1.85, OZ - 1.145, { ry: Math.PI, hung: true, artSeed: 1, home: 'house' });
  let wallSafeOpen = false;
  addInteract({
    pos: () => W(-6.5, 1.6, -1.6), r: 1.6, hold: 5,
    enabled: () => !wallSafeOpen && (painting.broken || !G.items.includes(painting) || painting.body.position.distanceTo(painting.homePos) > 0.45),
    label: () => 'افتح الخزنة الجدارية (فك الرقم السري)',
    use: () => {
      wallSafeOpen = true; safeDoor.rotation.y = 1.7; sfx.coin();
      const p = W(-6.5, 1.0, -1.6);
      ['goldbar', 'watch', 'ring', 'cash', 'cash'].forEach((t, i) => spawnItem(t, p.x - 0.3 + i * 0.15, p.y + 0.2 + i * 0.1, p.z, { home: 'house' }));
      toast('فتحت الخزنة الجدارية!', '#ffc94a');
    },
  });

  // ===== STUDY (x 1..8, z -6..0) =====
  b.box(1.6, 0.75, 0.8, 6.6, FLOOR + 0.375, -1.3, 0x5d4037, { ol: 1, t: 0.02, col: 1 });
  spawnItem('laptop', OX + 6.4, FLOOR + 0.8, OZ - 1.3, { home: 'house' });
  spawnItem('trophy', OX + 7.1, FLOOR + 0.75 + 0.31, OZ - 1.4, { home: 'house' });
  {
    const front = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.15, 0.05), toon(0x795548));
    front.position.copy(W(6.6, FLOOR + 0.62, -0.88)); G.scene.add(front);
    makeContainer({ front, slide: new THREE.Vector3(0, 0, 0.35), at: W(6.6, FLOOR + 0.8, -0.5), label: 'درج المكتب', loot: [['cash', 0.5], ['watch', 0.2], ['phone', 0.2]], tries: 2, home: 'house' });
  }
  b.box(1.0, 0.45, 1.0, 2.2, FLOOR + 0.22, -1.2, 0x2e7d32, { ol: 1, t: 0.02, col: 1 }); b.box(1.0, 0.6, 0.25, 2.2, FLOOR + 0.6, -1.6, 0x2e7d32);
  spawnItem('crate', OX + 2.0, FLOOR + 0.23, OZ - 4.8, { home: 'house' });
  spawnItem('crate', OX + 2.05, FLOOR + 0.7, OZ - 4.8, { ry: 0.2, home: 'house' });
  spawnItem('crate', OX + 2.9, FLOOR + 0.23, OZ - 5.3, { home: 'house' });
  spawnItem('painting', OX + 7.86, 1.9, OZ - 1.0 - 0.0, { ry: -Math.PI / 2, hung: true, artSeed: 2, home: 'house' });
  // sliding bookshelf hiding the secret room door (back wall opening at x=5)
  const shelf = new THREE.Group(); shelf.position.copy(W(5, FLOOR, -5.7)); G.scene.add(shelf);
  const sm = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.4, 0.45), toon(0x6d4326)); sm.position.y = 1.2; sm.castShadow = true; addOutline(sm, 1.02); shelf.add(sm);
  for (let i = 0; i < 4; i++) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.04, 0.4), toon(0x4e342e)); s.position.set(0, 0.35 + i * 0.55, 0.04); shelf.add(s);
    for (let j = 0; j < 7; j++) { const bk = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.38, 0.3), toon([0x8e2d2d, 0x2e5e8c, 0x2e7d32, 0xb8860b, 0x5b3a8e][(i * 7 + j) % 5])); bk.position.set(-0.65 + j * 0.21, 0.56 + i * 0.55, 0.06); shelf.add(bk); }
  }
  const shelfBody = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC, collisionFilterGroup: GROUP.STATIC, material: PM.ground });
  shelfBody.addShape(new CANNON.Box(new CANNON.Vec3(0.85, 1.2, 0.22)));
  shelfBody.position.set(OX + 5, FLOOR + 1.2, OZ - 5.7); G.world.addBody(shelfBody);
  let shelfOpen = false, shelfT = 0;
  addInteract({
    pos: () => W(5 + shelfT * 1.6, 1.2, -5.3), r: 1.7,
    label: () => shelfOpen ? 'أعد المكتبة لمكانها' : 'افحص المكتبة… كتاب غريب؟',
    use: () => { shelfOpen = !shelfOpen; sfx.door(); if (shelfOpen) toast('ممر سري خلف المكتبة!', '#c77dff'); },
  });
  G.animators = G.animators || [];
  G.animators.push(dt => {
    const target = shelfOpen ? 1 : 0;
    if (Math.abs(shelfT - target) > 0.001) { shelfT += Math.sign(target - shelfT) * Math.min(Math.abs(target - shelfT), dt * 0.8); shelf.position.x = OX + 5 + shelfT * 1.6; shelfBody.position.x = OX + 5 + shelfT * 1.6; }
  });

  // ===== SECRET ROOM (x 3..7, z -9..-6) =====
  const safe = spawnItem('safe', OX + 5.9, FLOOR + 0.41, OZ - 8.4, { home: 'house' });
  let safeCracked = false;
  addInteract({
    pos: () => safe.body.position, r: 1.6, hold: 6,
    enabled: () => !safeCracked && G.items.includes(safe) && !safe.held,
    label: () => 'اكسر الخزنة الأرضية',
    use: () => {
      safeCracked = true; safe.baseValue = 700; sfx.coin();
      const p = safe.body.position;
      ['goldbar', 'goldbar', 'necklace', 'diamond', 'cash', 'cash', 'cash'].forEach((t, i) => spawnItem(t, p.x - 0.5 + (i % 4) * 0.25, p.y + 0.6 + Math.floor(i / 4) * 0.15, p.z + 0.6, { home: 'house' }));
      toast('الخزنة الأرضية انفتحت!', '#ffc94a');
    },
  });
  spawnItem('sculpture', OX + 3.7, FLOOR + 0.56, OZ - 8.3, { home: 'house' });
  spawnItem('painting', OX + 5.0, FLOOR + 0.45, OZ - 8.85, { rx: -0.2, ry: 0, artSeed: 3, home: 'house' });
  const lightS = new THREE.PointLight(0xc77dff, 6, 5, 2); lightS.position.copy(W(5, 2.6, -7.5)); G.scene.add(lightS);

  // ===== YARD =====
  b.box(1.4, 0.04, 7, -3, 0.04, 9.5, 0xd7ccc8);                 // path
  b.box(3.4, 0.05, 17, 12.5, 0.035, 12.5, 0x9e9e9e);            // driveway
  for (let x = -20.6; x <= 20.6; x += 0.5) if (Math.abs(x + 3) > 1 && Math.abs(x - 12.5) > 2.0) b.box(0.1, 0.9, 0.06, x, 0.45, 12.6, 0xffffff);
  b.box(4.5, 0.9, 0.8, -12, 0.45, 7, 0x3f9b46, { ol: 1, t: 0.03 });
  tree(b, -14, 9); tree(b, 17, 4); tree(b, -17, -3, 'pine');
  b.cyl(0.05, 1.1, -1.5, 0.55, 12.9, 0x5d4037); b.box(0.3, 0.3, 0.5, -1.5, 1.2, 12.9, 0xc62828, { ol: 1, t: 0.02 });
  // garden gnome
  b.cone(0.15, 0.35, -6, 0.5, 8, 0xe53935, { ol: 1, t: 0.02 }); b.sphere(0.12, -6, 0.3, 8, 0xffe0b2); b.cyl(0.13, 0.25, -6, 0.12, 8, 0x1e88e5);
  return { light };
}
