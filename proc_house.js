// proc_house.js — procedurally generated, fully enterable houses (each lot in the city gets a different one)
import { THREE, CANNON, G, Builder, toon, addCull, makeNoise } from 'app/core';
import { spawnItem } from 'app/items';
import { makeDoor, makeWindow, makeContainer, addInteract } from 'app/interact';
import { buildWall } from 'app/house';
import { Resident } from 'app/residents';
import { tree, R as cityR } from 'app/city';
import { toast } from 'app/hud';
import { sfx } from 'app/sound';

const FLOOR = 0.15, WH = 3.2;
const WALLS = [0xf6d5a8, 0xf4b0a8, 0xa8d8f4, 0xc5e8b0, 0xfff1c1, 0xe0c3f5, 0xf7c59f, 0xb8e0d2, 0xfafafa, 0xffd6e0];
const ROOFS = [0xc0392b, 0x5b3a8e, 0x34495e, 0x6d4c41, 0x2e86c1, 0xd35400, 0x16a085, 0x8e2d2d];
const FLOORS_LIVING = [0xc98a4b, 0xb8783d, 0xd9a066, 0xa9744a];
const FLOORS_BED = [0x9c6b43, 0x7d5a8c, 0x5d8aa8, 0x8aa86b, 0xc49a8a];
const DOOR = (c, w = 1.0) => ({ c, w, y0: FLOOR, y1: FLOOR + 2.25 });
const WIN = c => ({ c, w: 1.6, y0: 0.75, y1: 2.45 });
const Y = new THREE.Vector3(0, 1, 0);

export function buildProcHouse(b) {
  const R = cityR;
  const RR = (a, c) => a + R() * (c - a), RP = a => a[Math.floor(R() * a.length)];
  const rotY = b.rotY, swap = Math.abs(Math.sin(rotY)) > 0.5;
  const W = RP([9, 10, 10.5, 11]), D = RP([8, 8.5, 9]);
  const zc = -1.5, zb = zc - D / 2, zf = zc + D / 2, x0 = -W / 2, x1 = W / 2;
  const zm = zb + RR(3.6, 4.1), xf = RR(-0.5, 0.8);
  const wall = RP(WALLS), roof = RP(ROOFS), inner = RP([0xf7efe4, 0xf2f0e6, 0xeef3f8, 0xf8eee9]);
  const start = G.interactables.length;
  const group = new THREE.Group(); G.scene.add(group);
  const cw = b.world(0, 0, zc); addCull(group, cw.x, cw.z, 80);

  const place = (type, lx, ly, lz, lry = 0, opts = {}) => {
    const p = b.world(lx, ly, lz);
    return spawnItem(type, p.x, p.y, p.z, Object.assign({ ry: rotY + lry, home: 'house2' }, opts));
  };
  const drawer = (lx, ly, lz, lry, loot, label, tries = 1, w = 0.5, color = 0x8d6e63) => {
    const front = new THREE.Mesh(new THREE.BoxGeometry(w, 0.17, 0.05), toon(color));
    const p = b.world(lx, ly, lz); front.position.copy(p); front.rotation.y = rotY + lry; group.add(front);
    const slide = new THREE.Vector3(0, 0, 0.32).applyAxisAngle(Y, rotY + lry);
    const at = p.clone().addScaledVector(new THREE.Vector3(0, 0, 0.4).applyAxisAngle(Y, rotY + lry), 1); at.y += 0.15;
    makeContainer({ front, slide, at, label, loot, tries, home: 'house2' });
  };
  const wardrobe = (lx, lz, lry) => {
    const bx = b.world(lx, 0, lz);
    b.box(1.5, 2.2, 0.6, lx, FLOOR + 1.1, lz, 0xa1887f, { ry: lry, ol: 1, t: 0.02 });
    b.collider(1.5, 2.2, 0.6, lx, FLOOR + 1.1, lz, lry);
    const fwd = new THREE.Vector3(0, 0, 1).applyAxisAngle(Y, rotY + lry);   // direction the doors face
    const side = new THREE.Vector3(1, 0, 0).applyAxisAngle(Y, rotY + lry);
    for (const s of [-1, 1]) {
      const g = new THREE.Group();
      g.position.set(bx.x + fwd.x * 0.32 + side.x * s * 0.74, FLOOR + 1.1, bx.z + fwd.z * 0.32 + side.z * s * 0.74);
      g.rotation.y = rotY + lry; group.add(g);
      const pm = new THREE.Mesh(new THREE.BoxGeometry(0.72, 2.1, 0.04), toon(0xbcaaa4)); pm.position.x = -s * 0.36; g.add(pm);
      makeContainer({ front: g, rotate: s * 1.6, at: new THREE.Vector3(bx.x + fwd.x * 0.9 + side.x * s * 0.4, FLOOR + 1.0, bx.z + fwd.z * 0.9 + side.z * s * 0.4), label: 'الخزانة', loot: [['cash', 0.3], ['necklace', 0.1], ['laptop', 0.12], ['watch', 0.15], ['moneybag', 0.05]], tries: 2, home: 'house2' });
    }
  };
  const bed = (bxc, bzc, withSleeper) => {
    b.box(1.7, 0.45, 2.1, bxc, FLOOR + 0.225, bzc, 0x8d6e63, { ol: 1, t: 0.02, col: 1 });
    b.box(1.62, 0.2, 2.02, bxc, FLOOR + 0.55, bzc, 0xfafafa);
    b.box(1.8, 1.1, 0.12, bxc, FLOOR + 0.8, bzc - 1.1, 0x5d4037, { ol: 1, t: 0.02 });
    b.box(1.45, 0.14, 0.45, bxc, FLOOR + 0.72, bzc - 0.8, 0xffffff);
    b.box(1.66, 0.32, 1.0, bxc, FLOOR + 0.78, bzc + 0.5, RP([0x5c6bc0, 0xc0392b, 0x2e8b57, 0xb8860b]), { ol: 1, t: 0.02 });
    if (withSleeper) {
      const p = b.world(bxc, 0, bzc + 0.75);   // feet end of the bed
      new Resident({ x: p.x, z: p.z, floorY: FLOOR, bedY: FLOOR + 0.65, yaw: rotY, pose: 'lie' });
    }
  };
  const nightstand = (lx, lz) => {
    b.box(0.55, 0.55, 0.5, lx, FLOOR + 0.275, lz, 0x6d4c41, { ol: 1, t: 0.02, col: 1 });
    drawer(lx, FLOOR + 0.4, lz + 0.26, 0, [['watch', 0.35], ['ring', 0.25], ['cash', 0.3]], 'درج الكومودينو', 2, 0.42);
    place('lamp', lx, FLOOR + 0.55 + 0.46, lz - 0.05);
  };
  const crack = (item, label, hold, drops) => {
    let done = false;
    addInteract({ pos: () => item.body.position, r: 1.6, hold, enabled: () => !done && G.items.includes(item) && !item.held, label: () => label,
      use: () => { done = true; item.baseValue = 600; sfx.coin(); const q = item.body.position; makeNoise(q.x, q.z, 9);
        drops.forEach((t, i) => spawnItem(t, q.x - 0.3 + (i % 4) * 0.22, q.y + 0.6 + Math.floor(i / 4) * 0.15, q.z + 0.55, { home: 'house2' }));
        toast('انفتحت الخزنة', '#ffc94a'); } });
  };
  const winGlass = (alongX, c, fixed) => {
    const y = 1.6;
    if (alongX) { b.box(1.6, 1.7, 0.07, c, y, fixed, 0x9cc7ec, { kind: R() < 0.5 ? 'winLit' : 'glass' }); b.box(1.8, 0.1, 0.2, c, y + 0.9, fixed, 0xffffff); b.box(1.9, 0.1, 0.3, c, y - 0.9, fixed + 0.04, 0xffffff); b.box(0.07, 1.7, 0.12, c, y, fixed, 0xffffff); }
    else { b.box(0.07, 1.7, 1.6, fixed, y, c, 0x9cc7ec, { kind: R() < 0.5 ? 'winLit' : 'glass' }); b.box(0.2, 0.1, 1.8, fixed, y + 0.9, c, 0xffffff); b.box(0.3, 0.1, 1.9, fixed + 0.04, y - 0.9, c, 0xffffff); b.box(0.12, 1.7, 0.07, fixed, y, c, 0xffffff); }
  };

  // ---------------- shell ----------------
  b.box(W + 0.7, FLOOR, D + 0.7, 0, FLOOR / 2, zc, 0xbdb5a6, { ol: 1, t: 0.02, col: 1 });
  const dA = (x0 + xf) / 2, dB = (xf + x1) / 2, dzK = zf - 0.95;
  const dxFront = Math.min(xf - 1.2, dA + 0.9), wLiving = x0 + 1.3;
  const frontOpen = [DOOR(dxFront, 1.1), WIN(dB)]; if (Math.abs(wLiving - dxFront) > 1.7) frontOpen.push(WIN(wLiving));
  buildWall(b, x0, zf, x1, zf, frontOpen, wall);
  const backOpen = [WIN((x0 + xf) / 2), WIN(dB)];
  buildWall(b, x0, zb, x1, zb, backOpen, wall);
  const zBedMid = (zb + zm) / 2, zLivMid = (zm + zf) / 2;
  buildWall(b, x0, zb, x0, zf, [WIN(zBedMid), WIN(zLivMid)], wall);
  buildWall(b, x1, zb, x1, zf, [WIN(zBedMid), WIN(zLivMid)], wall);
  buildWall(b, x0, zm, x1, zm, [DOOR(dA), DOOR(dB)], inner);
  buildWall(b, xf, zb, xf, zm, [], inner);
  buildWall(b, xf, zm, xf, zf, [DOOR(dzK)], inner);
  // glass for every opening except the one we make openable (back wall, east room)
  for (const o of frontOpen) if (o.y0 > FLOOR + 0.5) winGlass(true, o.c, zf);
  winGlass(true, (x0 + xf) / 2, zb);
  for (const z of [zBedMid, zLivMid]) { winGlass(false, z, x0); winGlass(false, z, x1); }
  // floors / ceiling / roof
  const fl = (xa, xb, za, zb2, col) => b.box(xb - xa, 0.02, zb2 - za, (xa + xb) / 2, FLOOR + 0.012, (za + zb2) / 2, col);
  fl(x0, xf, zm, zf, RP(FLOORS_LIVING)); fl(xf, x1, zm, zf, 0xe8e4da); fl(x0, xf, zb, zm, RP(FLOORS_BED)); fl(xf, x1, zb, zm, RP(FLOORS_BED));
  b.box(W + 0.4, 0.25, D + 0.4, 0, FLOOR + WH + 0.125, zc, 0xfaf7f0, { col: 1 });
  const top = FLOOR + WH + 0.25, rt = R();
  if (rt < 0.45) b.gable(W + 0.9, RR(1.8, 2.5), D + 1.0, 0, top, zc, roof, { ol: 1 });
  else if (rt < 0.7) b.gable(D + 1.0, RR(1.8, 2.5), W + 0.9, 0, top, zc, roof, { ol: 1, ry: Math.PI / 2 });
  else if (rt < 0.9) b.pyramid(W + 1.0, RR(1.9, 2.7), D + 1.1, 0, top, zc, roof, { ol: 1, t: 0.05 });
  else { b.box(W + 0.6, 0.35, D + 0.6, 0, top + 0.17, zc, 0xd7ccc8, { ol: 1 }); b.box(1.2, 0.8, 1.2, W / 4, top + 0.75, zc, 0xb0bec5, { ol: 1, t: 0.03 }); }
  if (R() < 0.6) b.box(0.7, 2.2, 0.7, x1 - 1.2, top + 1.1, zb + 1.2, 0x8d6e63, { ol: 1, t: 0.03 });
  // front awning + step + lamp
  b.box(2.4, 0.15, 1.3, dxFront, FLOOR + 2.75, zf + 0.65, roof, { ol: 1, t: 0.03 });
  b.box(1.9, 0.2, 0.9, dxFront, 0.1, zf + 0.55, 0xbdbdbd, { ol: 1, t: 0.02 });
  b.box(0.22, 0.3, 0.12, dxFront + 0.85, FLOOR + 2.5, zf + 0.06, 0xfff6d0, { kind: 'glow' });

  // ---------------- doors / window ----------------
  const hing = (lx, lz) => b.world(lx, 0, lz);
  const hf = hing(dxFront - 0.55, zf);
  const lockT = RP([0, 2, 2.5, 3, 4]);
  makeDoor({ parent: group, hx: hf.x, hz: hf.z, width: 1.1, baseRot: rotY, openDir: 1, color: RP([0x2e5e8c, 0x8d4a2b, 0xc0392b, 0x16a085, 0x2c3e50]), locked: lockT, label: 'الباب الأمامي' });
  { const h = hing(dA - 0.5, zm); makeDoor({ parent: group, hx: h.x, hz: h.z, width: 1.0, baseRot: rotY, openDir: -1, color: 0xc8a27a, label: 'باب غرفة النوم' }); }
  { const h = hing(dB - 0.5, zm); makeDoor({ parent: group, hx: h.x, hz: h.z, width: 1.0, baseRot: rotY, openDir: -1, color: 0xc8a27a, label: 'باب الغرفة' }); }
  { const h = hing(xf, dzK + 0.5); makeDoor({ parent: group, hx: h.x, hz: h.z, width: 1.0, baseRot: rotY + Math.PI / 2, openDir: -1, color: 0xc8a27a, label: 'باب المطبخ' }); }
  { const p = b.world(dB, 1.6, zb); makeWindow({ parent: group, x: p.x, y: 1.6, z: p.z, w: 1.6, h: 1.7, axis: swap ? 'x' : 'z' }); }

  // ---------------- living room ----------------
  const lz = zm + 2.6;
  b.box(0.5, 0.5, 2.0, x0 + 0.35, FLOOR + 0.25, lz, 0x5d4037, { ol: 1, t: 0.02, col: 1 });
  place('tv', x0 + 0.35, FLOOR + 0.5 + 0.44, lz, Math.PI / 2);
  if (R() < 0.8) place('console', x0 + 0.35, FLOOR + 0.55, lz + 0.8, Math.PI / 2);
  place('speaker', x0 + 0.4, FLOOR + 0.41, lz - 1.35, Math.PI / 2);
  place('speaker', x0 + 0.4, FLOOR + 0.41, lz + 1.35, Math.PI / 2);
  place('sofa', x0 + 2.4, FLOOR + 0.43, lz, -Math.PI / 2);
  b.box(0.7, 0.4, 1.1, x0 + 1.25, FLOOR + 0.2, lz, 0x8d6e63, { ol: 1, t: 0.02, col: 1 });
  place(RP(['laptop', 'phone', 'phone']), x0 + 1.25, FLOOR + 0.45, lz - 0.2);
  b.box(2.6, 0.015, 3.2, x0 + 1.9, FLOOR + 0.025, lz, RP([0x7b2d3b, 0x2d5b7b, 0x5b7b2d]));
  b.box(0.5, 0.6, 0.5, x0 + 0.45, FLOOR + 0.3, zm + 0.4, 0x6d4c41, { col: 1 });
  place('vase', x0 + 0.45, FLOOR + 0.6 + 0.31, zm + 0.4);
  place('lamp', x0 + 0.4, FLOOR + 0.46, zf - 0.45);
  place('painting', x0 + 1.0, 1.9, zm + 0.16, 0, { hung: true, artSeed: Math.floor(R() * 6) });
  if (R() < 0.5) place('crate', x0 + 1.2, FLOOR + 0.23, zf - 0.6);

  // ---------------- kitchen ----------------
  const kzc = zm + 1.8;
  b.box(0.65, 0.9, 3.0, x1 - 0.35, FLOOR + 0.45, kzc, 0xf5f5f5, { ol: 1, t: 0.02, col: 1 });
  b.box(0.7, 0.06, 3.1, x1 - 0.35, FLOOR + 0.92, kzc, 0x37474f);
  b.box(0.5, 0.02, 0.6, x1 - 0.35, FLOOR + 0.96, kzc + 0.8, 0xb0bec5);
  place('microwave', x1 - 0.4, FLOOR + 0.95 + 0.17, kzc - 0.7, -Math.PI / 2);
  drawer(x1 - 0.72, FLOOR + 0.72, kzc - 0.5, -Math.PI / 2, [['cash', 0.4], ['phone', 0.15], ['watch', 0.1]], 'درج المطبخ', 1, 0.8, 0xdfe6ea);
  drawer(x1 - 0.72, FLOOR + 0.72, kzc + 0.5, -Math.PI / 2, [['cash', 0.35], ['ring', 0.1]], 'درج المطبخ', 1, 0.8, 0xdfe6ea);
  place('fridge', x1 - 0.45, FLOOR + 0.94, zf - 0.55, -Math.PI / 2);
  place('table', xf + 1.6, FLOOR + 0.39, zm + 2.5);
  place('chair', xf + 1.6, FLOOR + 0.48, zm + 1.6, 0);
  place('chair', xf + 1.6, FLOOR + 0.48, zm + 3.4, Math.PI);
  place('phone', xf + 1.9, FLOOR + 0.81, zm + 2.5);

  // ---------------- master bedroom ----------------
  const bxc = x0 + 1.3, bzc = zb + 1.2;
  bed(bxc, bzc, true);
  nightstand(bxc + 1.25, zb + 0.4);
  if (R() < 0.7) nightstand(bxc - 1.25, zb + 0.4);
  wardrobe(xf - 0.35, zb + 1.5, -Math.PI / 2);
  place('painting', bxc, 2.0, zb + 0.14, 0, { hung: true, artSeed: Math.floor(R() * 6) });
  if (R() < 0.5) { const s = place('safe', x0 + 0.5, FLOOR + 0.41, zm - 0.6, 0); crack(s, 'اكسر الخزنة الأرضية', 6, ['goldbar', 'cash', 'cash', 'necklace', 'moneybag']); }
  if (R() < 0.6) place('laptop', bxc + 1.25, FLOOR + 0.7 + 0.03, zb + 0.9, 0.3);

  // ---------------- second room: bedroom or study ----------------
  if (R() < 0.5) {
    bed(dB - 0.2, zb + 1.2, R() < 0.55);
    nightstand(dB + 1.0, zb + 0.4);
    place('painting', dB - 0.2, 2.0, zb + 0.14, 0, { hung: true, artSeed: Math.floor(R() * 6) });
  } else {
    b.box(1.6, 0.75, 0.8, xf + 1.3, FLOOR + 0.375, zb + 0.55, 0x5d4037, { ol: 1, t: 0.02, col: 1 });
    place('laptop', xf + 1.0, FLOOR + 0.8, zb + 0.55);
    place('trophy', xf + 1.85, FLOOR + 0.75 + 0.31, zb + 0.5);
    drawer(xf + 1.3, FLOOR + 0.62, zb + 0.97, 0, [['cash', 0.5], ['watch', 0.2], ['phone', 0.2], ['pistol', 0.08]], 'درج المكتب', 2, 0.6, 0x795548);
    b.box(0.4, 2.0, 1.6, x1 - 0.3, FLOOR + 1.0, zb + 1.5, 0x7a4b2a, { ol: 1, t: 0.02, col: 1 });
    place('crate', xf + 0.7, FLOOR + 0.23, zm - 0.6); if (R() < 0.6) place('crate', xf + 0.75, FLOOR + 0.7, zm - 0.6, 0.2);
    if (R() < 0.45) { const s = place('safe', x1 - 0.55, FLOOR + 0.41, zm - 0.65, 0); crack(s, 'اكسر الخزنة الأرضية', 6, ['goldbar', 'goldbar', 'cash', 'diamond']); }
    if (R() < 0.6) place('sculpture', x1 - 0.5, FLOOR + 0.56, zb + 3.0);
  }

  // ---------------- yard ----------------
  const yz = 8.6;
  b.box(1.2, 0.04, yz - zf - 0.3, dxFront, 0.04, (zf + 0.3 + yz) / 2, 0xd7ccc8);
  const fc = RP([0xffffff, 0xffffff, 0x8d6e63, 0x5d4037]);
  if (R() < 0.7) {
    for (let x = -6.8; x <= 6.8; x += 0.5) if (Math.abs(x - dxFront) > 0.9) b.box(0.1, 0.9, 0.06, x, 0.45, yz, fc);
    b.box(Math.max(0.1, 6.8 + dxFront - 0.9), 0.08, 0.06, (-6.8 + dxFront - 0.9) / 2, 0.7, yz + 0.02, fc);
    b.box(Math.max(0.1, 6.8 - dxFront - 0.9), 0.08, 0.06, (6.8 + dxFront + 0.9) / 2, 0.7, yz + 0.02, fc);
  } else { b.box(5, 0.9, 0.8, -4.2, 0.45, yz - 0.2, 0x3f9b46, { ol: 1, t: 0.03 }); b.box(5, 0.9, 0.8, 4.2, 0.45, yz - 0.2, 0x3f9b46, { ol: 1, t: 0.03 }); }
  b.cyl(0.05, 1.1, dxFront + 1.4, 0.55, yz + 0.3, 0x5d4037); b.box(0.3, 0.3, 0.5, dxFront + 1.4, 1.2, yz + 0.3, RP([0x1565c0, 0xc62828, 0x2e7d32]), { ol: 1, t: 0.02 });
  if (R() < 0.8) tree(b, dxFront > 0 ? -4.5 : 4.5, 5.2);
  if (R() < 0.5) { b.box(2.4, 0.3, 0.7, dxFront > 0 ? -2.6 : 2.6, 0.15, zf + 0.7, 0x6d4c41, { ol: 1, t: 0.03 }); }

  // fast reject for interaction scanning
  const zone = { x: cw.x, z: cw.z, r: 14 };
  for (let i = start; i < G.interactables.length; i++) G.interactables[i].zone = zone;
  return { group, cx: cw.x, cz: cw.z };
}
