// stores.js — enterable banks, jewelry stores and weapon shops (cartoon props, stealable loot only)
import { THREE, CANNON, G, GROUP, Builder, toon, addCull, makeNoise } from 'app/core';
import { spawnItem, shatter, removeItem, forceRelease } from 'app/items';
import { makeCharacter } from 'app/character';
import { makeDoor, makeContainer, addInteract } from 'app/interact';
import { buildWall } from 'app/house';
import { sign, R } from 'app/city';
import { triggerAlarm } from 'app/jewelry';
import { Resident } from 'app/residents';
import { toast, money } from 'app/hud';
import { sfx } from 'app/sound';

const FLOOR = 0.15, H = 4.2;
const Y = new THREE.Vector3(0, 1, 0);
const PAL = {
  jewelry: { wall: 0x1f4d3a, outer: 0x23202e, floor: 0xf3efe6, trim: 0xd4a62a, sign: '#16131f', fg: '#ffd36b', border: '#d4a62a' },
  bank:    { wall: 0xe9e2d0, outer: 0x394a63, floor: 0xd2cbb8, trim: 0x8aa0c0, sign: '#10243e', fg: '#ffffff', border: '#8aa0c0' },
  fence:   { wall: 0x3b2a4f, outer: 0x2a1f3a, floor: 0x5b4a6e, trim: 0xb77bff, sign: '#1a1226', fg: '#e9c8ff', border: '#b77bff' },
  weapons: { wall: 0x4a3b32, outer: 0x2f3a2f, floor: 0x5a4636, trim: 0xc8802a, sign: '#1d2a1d', fg: '#ffd9a0', border: '#c8802a' },
};
const GUARD = { skin: 0xe5b183, top: 0x2b4a7a, topStyle: 'suit', tie: 0x111111, bottom: 0x2b4a7a, hat: 'cap', hair: 0x1d1410, hairStyle: 'short', shoes: 0x111111, acc: 'none' };

export function buildStore(lot) {
  const { type, W, D, name, rotY } = lot, pal = PAL[type];
  const b = new Builder(lot.x, 0, lot.z, rotY);
  const zb = -D / 2, zf = D / 2, x0 = -W / 2, x1 = W / 2, zr = zb + 3.4;
  const start = G.interactables.length;
  const group = new THREE.Group(); G.scene.add(group);
  const c = b.world(0, 0, 0); addCull(group, c.x, c.z, 90);
  const corners = [b.world(x0, 0, zb), b.world(x1, 0, zf)];
  G.indoorZones.push({ x1: Math.min(corners[0].x, corners[1].x), x2: Math.max(corners[0].x, corners[1].x), z1: Math.min(corners[0].z, corners[1].z), z2: Math.max(corners[0].z, corners[1].z), name: 'متجر' });

  const place = (t, lx, ly, lz, lry = 0, o = {}) => { const p = b.world(lx, ly, lz); return spawnItem(t, p.x, p.y, p.z, Object.assign({ ry: rotY + lry, home: 'store' }, o)); };
  const drawer = (lx, ly, lz, lry, loot, label, tries, w, color = 0x546e7a) => {
    const front = new THREE.Mesh(new THREE.BoxGeometry(w, 0.15, 0.05), toon(color));
    const p = b.world(lx, ly, lz); front.position.copy(p); front.rotation.y = rotY + lry; group.add(front);
    const fwd = new THREE.Vector3(0, 0, 1).applyAxisAngle(Y, rotY + lry);
    const at = p.clone().addScaledVector(fwd, 0.4); at.y += 0.1;
    makeContainer({ front, slide: fwd.clone().multiplyScalar(0.32), at, label, loot, tries, home: 'store' });
  };
  const showcase = (lx, lz, w, d, items, alarmText = 'انكسر الزجاج وانطلق الإنذار!') => {
    b.box(w, 0.9, d, lx, FLOOR + 0.45, lz, type === 'weapons' ? 0x2b2b2b : 0x2b2738, { ol: 1, t: 0.02, col: 1 });
    b.box(w + 0.06, 0.06, d + 0.06, lx, FLOOR + 0.92, lz, pal.trim);
    b.box(w - 0.1, 0.02, d - 0.1, lx, FLOOR + 0.95, lz, type === 'weapons' ? 0x3b3b3b : 0x8e1b3a);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(w, 0.5, d), new THREE.MeshPhongMaterial({ color: 0xd8f6ff, transparent: true, opacity: 0.28, shininess: 150, depthWrite: false }));
    lid.position.copy(b.world(lx, FLOOR + 1.2, lz)); lid.renderOrder = 3; group.add(lid);
    const body = new CANNON.Body({ mass: 0, collisionFilterGroup: GROUP.STATIC }); body.addShape(new CANNON.Box(new CANNON.Vec3(w / 2, 0.25, d / 2)));
    body.position.copy(lid.position); G.world.addBody(body);
    const along = d > w, n = items.length;
    items.forEach((t, i) => { const off = n > 1 ? (i - (n - 1) / 2) * ((along ? d : w) - 0.45) / (n - 1) : 0; place(t, lx + (along ? 0 : off), FLOOR + 1.1, lz + (along ? off : 0), Math.random() * 3); });
    let broken = false;
    addInteract({ pos: () => lid.position, r: 1.8, hold: 1.5, enabled: () => !broken, label: () => 'اكسر زجاج الواجهة',
      use: () => { broken = true; group.remove(lid); G.world.removeBody(body); shatter(lid.position.x, lid.position.y, lid.position.z, 0xd8f6ff, 16, 0.18); sfx.glass(); triggerAlarm(lid.position, alarmText); } });
  };
  const vault = (lx, lz, loot, hold, label) => {
    b.box(1.8, 2.3, 1.1, lx, FLOOR + 1.15, lz, 0x455a64, { ol: 1, t: 0.03, col: 1 });
    const hinge = b.world(lx - 0.7, FLOOR + 1.1, lz + 0.58);
    const dg = new THREE.Group(); dg.position.copy(hinge); dg.rotation.y = rotY; group.add(dg);
    const pm = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.0, 0.1), toon(0x78909c)); pm.position.x = 0.7; dg.add(pm);
    const wh = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.04, 8, 20), toon(0xd5dbe3)); wh.position.set(0.7, 0, 0.08); dg.add(wh);
    let open = false; const at = b.world(lx, FLOOR + 1.1, lz + 1.5);
    addInteract({ pos: () => at, r: 2.0, hold, enabled: () => !open, label: () => label,
      use: () => { open = true; dg.rotation.y = rotY - 1.8; sfx.coin(); const p = b.world(lx, FLOOR + 0.5, lz + 1.1);
        loot.forEach((t, i) => spawnItem(t, p.x - 0.5 + (i % 5) * 0.28, p.y + 0.15 + Math.floor(i / 5) * 0.2, p.z, { home: 'store' }));
        toast('فتحت القبو!', '#ffc94a'); triggerAlarm(p, 'إنذار القبو!'); } });
  };

  // ---------------- shell ----------------
  b.box(W + 0.5, FLOOR, D + 0.5, 0, FLOOR / 2, 0, 0x9e9e9e, { col: 1 });
  b.box(W, 0.02, D, 0, FLOOR + 0.012, 0, pal.floor);
  if (type === 'bank') for (let x = x0 + 1; x < x1; x += 2) b.box(0.9, 0.022, D, x, FLOOR + 0.014, 0, 0xc4bca6);
  if (type === 'jewelry') b.box(1.6, 0.025, D - 3, 0, FLOOR + 0.02, 0.8, 0x9b1b30);
  if (type === 'weapons') for (let z = zb + 1; z < zf; z += 2) b.box(W, 0.022, 0.9, 0, FLOOR + 0.014, z, 0x4b3a2b);
  buildWall(b, x0, zb, x1, zb, [], pal.outer, { h: H });
  buildWall(b, x0, zb, x0, zf, [], pal.wall, { h: H });
  buildWall(b, x1, zb, x1, zf, [], pal.wall, { h: H });
  const staffX = type === 'bank' ? x1 - 1.6 : 0;
  buildWall(b, x0, zr, x1, zr, [{ c: staffX, w: 1.1, y0: FLOOR, y1: FLOOR + 2.25 }], pal.wall, { h: H });
  // glass front with a door gap
  for (const [xa, xb] of [[x0, -0.8], [0.8, x1]]) {
    const cc = (xa + xb) / 2, w = xb - xa;
    b.box(w, 3.2, 0.1, cc, FLOOR + 1.6, zf, 0xbfe9ff, { kind: 'glass', col: 1 });
    b.box(w, 0.12, 0.2, cc, FLOOR + 3.2, zf, pal.trim); b.box(w, 0.4, 0.25, cc, FLOOR + 0.2, zf, pal.outer);
    for (let x = xa; x <= xb + 0.01; x += w / 4) b.box(0.12, 3.3, 0.18, x, FLOOR + 1.65, zf, pal.trim);
  }
  b.box(W + 0.2, 1.1, 0.4, 0, FLOOR + 3.75, zf, pal.outer, { ol: 1, t: 0.04, col: 1 });
  b.box(W + 0.4, 0.15, 0.5, 0, FLOOR + 4.3, zf, pal.trim);
  b.box(W + 0.2, 0.3, D + 0.2, 0, FLOOR + 4.35, 0, 0x2b2738, { ol: 1, t: 0.05, col: 1 });
  if (type === 'bank') { b.gable(W + 1, 1.6, D + 1, 0, FLOOR + 4.5, 0, 0x6d7a8f, { ol: 1 }); for (const x of [-W / 3, 0, W / 3]) b.cyl(0.35, 4.0, x, FLOOR + 2.0, zf + 0.9, 0xeceff1, { ol: 1, t: 0.03 }); b.box(W * 0.9, 0.3, 1.6, 0, FLOOR + 4.1, zf + 0.9, 0xeceff1, { ol: 1, t: 0.03 }); }
  const sp = b.world(0, FLOOR + 3.75, zf + 0.23);
  sign(name, sp.x, sp.y, sp.z, rotY, Math.min(8, W * 0.6), 1.0, { bg: pal.sign, fg: pal.fg, border: pal.border, size: 74 });
  for (const x of [-1.5, 1.5]) b.box(0.25, 0.4, 0.2, x, FLOOR + 2.7, zf + 0.1, 0xfff6d0, { kind: 'glow' });
  for (let x = x0 + 2; x < x1 - 1; x += 3) b.box(0.9, 0.12, 0.9, x, FLOOR + H - 0.05, 0.5, 0xfff6d0, { kind: 'glow' });
  const dh = b.world(-0.8, 0, zf); makeDoor({ parent: group, hx: dh.x, hz: dh.z, width: 1.6, baseRot: rotY, openDir: 1, glass: true, label: 'باب المتجر' });
  // staff door (locked)
  const sh = b.world(staffX - 0.55, 0, zr); makeDoor({ parent: group, hx: sh.x, hz: sh.z, width: 1.1, baseRot: rotY, openDir: -1, color: 0x4e342e, locked: type === 'bank' ? 5 : 4, label: 'باب الموظفين' });
  // wall camera
  b.box(0.22, 0.2, 0.45, x1 - 0.3, FLOOR + 3.6, zf - 0.6, 0xeceff1); b.box(0.06, 0.06, 0.06, x1 - 0.3, FLOOR + 3.72, zf - 0.85, 0xff2040, { kind: 'glow' });

  // ---------------- contents ----------------
  if (type === 'jewelry') {
    showcase(x0 + 1.0, 0.2, 0.8, 2.2, ['ring', 'ring', 'watch', 'necklace']);
    showcase(x0 + 1.0, 3.5, 0.8, 2.2, ['watch', 'watch', 'ring', 'necklace']);
    showcase(x1 - 1.0, 0.2, 0.8, 2.2, ['necklace', 'necklace', 'ring', 'watch']);
    showcase(x1 - 1.0, 3.5, 0.8, 2.2, ['ring', 'watch', 'necklace', 'goldbar']);
    showcase(0, 2.4, 1.1, 1.1, ['diamond']);
    showcase(-3.4, zr + 0.9, 2.2, 0.8, ['watch', 'ring', 'ring']);
    b.box(2.4, 1.0, 0.7, x1 - 3.2, FLOOR + 0.5, zr + 0.8, 0x2b2738, { ol: 1, t: 0.02, col: 1 });
    drawer(x1 - 3.2, FLOOR + 0.85, zr + 1.17, 0, [['cash', 0.9]], 'درج الكاشير', 4, 0.5);
    vault(x0 + 1.5, zb + 0.75, ['goldbar', 'goldbar', 'goldbar', 'diamond', 'diamond', 'cash', 'cash', 'necklace'], 7, 'افتح القبو (تكسير الرمز)');
    b.box(3, 0.06, 0.6, 3, FLOOR + 1.2, zb + 0.4, 0x6d4c41, { col: 1 }); place('crate', 2.3, FLOOR + 1.45, zb + 0.4); place('trophy', 3.4, FLOOR + 1.55, zb + 0.4);
    b.box(1.4, 0.75, 0.8, 3, FLOOR + 0.375, zb + 2.3, 0x795548, { ol: 1, t: 0.02, col: 1 }); place('laptop', 3, FLOOR + 0.8, zb + 2.3);
  } else if (type === 'bank') {
    // teller counter with glass, open at the right end
    const cz = zr + 2.0, cl = W - 6;
    b.box(cl, 1.0, 0.8, x0 + 0.5 + cl / 2, FLOOR + 0.5, cz, 0x6d5a3c, { ol: 1, t: 0.03, col: 1 });
    b.box(cl + 0.1, 0.08, 1.0, x0 + 0.5 + cl / 2, FLOOR + 1.02, cz, 0x2b2b2b);
    b.box(cl, 1.3, 0.06, x0 + 0.5 + cl / 2, FLOOR + 1.7, cz + 0.2, 0xbfe9ff, { kind: 'glass', col: 1 });
    for (let i = 0; i < 4; i++) place('cash', x0 + 1.5 + i * 1.5, FLOOR + 1.1, cz - 0.1 + (i % 2) * 0.1, i);
    place('moneybag', x0 + 2.2, FLOOR + 1.28, cz - 0.15); place('laptop', x0 + 4.5, FLOOR + 1.1, cz - 0.15);
    drawer(x0 + 1.6, FLOOR + 0.8, cz - 0.43, Math.PI, [['cash', 0.8]], 'درج الصندوق', 4, 0.9, 0x4e4636);
    drawer(x0 + 4.4, FLOOR + 0.8, cz - 0.43, Math.PI, [['cash', 0.8], ['watch', 0.1]], 'درج الصندوق', 3, 0.9, 0x4e4636);
    // ATMs on the left wall
    for (const z of [zf - 3.2, zf - 5.0]) {
      b.box(0.7, 1.9, 0.8, x0 + 0.45, FLOOR + 0.95, z, 0x37474f, { ol: 1, t: 0.03, col: 1 });
      b.box(0.04, 0.5, 0.55, x0 + 0.83, FLOOR + 1.45, z, 0x4fc3f7, { kind: 'glow' });
      let done = false; const p = b.world(x0 + 1.4, FLOOR + 1.1, z);
      addInteract({ pos: () => p, r: 1.6, hold: 3.5, enabled: () => !done, label: () => 'اكسر الصراف الآلي',
        use: () => { done = true; sfx.coin(); makeNoise(p.x, p.z, 20); triggerAlarm(p, 'انطلق إنذار الصراف الآلي!'); ['cash', 'cash', 'cash', 'cash'].forEach((t, i) => spawnItem(t, p.x + (i - 1.5) * 0.12, p.y + 0.3, p.z, { home: 'store' })); } });
    }
    // waiting benches + plants
    for (const x of [-1.8, 1.8]) { b.box(2.2, 0.45, 0.6, x, FLOOR + 0.225, zf - 2.6, 0x37474f, { ol: 1, t: 0.02, col: 1 }); b.box(2.2, 0.5, 0.1, x, FLOOR + 0.7, zf - 2.9, 0x37474f); }
    // sleeping guard on a chair by the door
    b.box(0.6, 0.45, 0.6, x1 - 1.2, FLOOR + 0.225, zf - 1.3, 0x5d4037, { ol: 1, t: 0.02, col: 1 });
    const gp = b.world(x1 - 1.2, 0, zf - 1.3);
    new Resident({ x: gp.x, z: gp.z, floorY: FLOOR, yaw: rotY, pose: 'sit', spec: GUARD, role: 'guard', radius: 12 });
    // back room: big vault
    vault(x0 + 2.0, zb + 0.75, ['goldbar', 'goldbar', 'goldbar', 'goldbar', 'goldbar', 'moneybag', 'moneybag', 'moneybag', 'cash', 'cash', 'cash', 'cash'], 9, 'افتح قبو البنك (تكسير الرمز)');
    for (let i = 0; i < 3; i++) place('crate', x1 - 1.0, FLOOR + 0.23 + (i === 2 ? 0.46 : 0), zb + 0.8 + (i % 2) * 0.7, i * 0.3);
    place('safe', x1 - 3.0, FLOOR + 0.41, zb + 0.6, 0);
  } else if (type === 'fence') {
    // the fence: put stolen goods on the glowing pad (or park the truck outside) and he pays cash, 55% of their worth
    const padL = { x: 0, z: 1.6 };
    b.cyl(1.9, 0.05, padL.x, FLOOR + 0.03, padL.z, 0x2a1f3a); b.cyl(1.6, 0.06, padL.x, FLOOR + 0.05, padL.z, 0xb77bff, { kind: 'glow' }); b.cyl(1.35, 0.07, padL.x, FLOOR + 0.06, padL.z, 0x3b2a4f);
    const pw = b.world(padL.x, FLOOR, padL.z);
    const psp = b.world(0, FLOOR + 2.7, zr + 0.4); sign('ضع المسروقات على المنصة', psp.x, psp.y, psp.z, rotY, 4.6, 0.7, { bg: '#1a1226', fg: '#e9c8ff', border: '#b77bff', size: 52 });
    // counter + dealer behind it
    b.box(4.2, 1.0, 0.8, 0, FLOOR + 0.5, zr + 1.0, 0x4a3a60, { ol: 1, t: 0.03, col: 1 }); b.box(4.3, 0.08, 1.0, 0, FLOOR + 1.02, zr + 1.0, 0x2b2b2b);
    const dealer = makeCharacter({ skin: 0xd9a066, top: 0x3d2b56, topStyle: 'suit', tie: 0xffc94a, bottom: 0x241a33, hat: 'cap', hair: 0x1d1410, hairStyle: 'short', shoes: 0x111111, acc: 'none' }, { outline: true });
    const dp = b.world(0, FLOOR, zr + 0.2); dealer.root.position.copy(dp); dealer.root.rotation.y = rotY; group.add(dealer.root);
    for (const x of [x0 + 0.5, x1 - 0.5]) for (const y of [0.6, 1.3, 2.0]) b.box(0.5, 0.06, 5.0, x, FLOOR + y, 2.2, 0x6d4c41, { col: 1 });
    for (const x of [x0 + 0.5, x1 - 0.5]) b.box(0.5, 2.3, 0.1, x, FLOOR + 1.15, -0.4, 0x3a2e26); 
    const sellable = () => {
      const list = [];
      for (const it of G.items) {
        if (it.held || it.hung || it.broken) continue;
        const p = it.body.position;
        const onPad = Math.hypot(p.x - pw.x, p.z - pw.z) < 1.9 && p.y > FLOOR - 0.1 && p.y < FLOOR + 2.4;
        if (onPad || (G.truck && !G.truck.driver && Math.hypot(G.truck.body.position.x - pw.x, G.truck.body.position.z - pw.z) < 14 && G.truck.itemInBed(it))) list.push(it);
      }
      return list;
    };
    addInteract({ pos: () => pw.clone().setY(1), r: 3.0, hold: 0, label: () => { const l = sellable(); return l.length ? `بِع ${l.length} غرضًا مقابل ${money(l.reduce((s, it) => s + it.value() * 0.55, 0))}` : 'ضع غنائمك على المنصة (أو أوقف الشاحنة قربها) ثم تفاعل'; },
      use: () => {
        if (G.replaying) { sfx.coin(); return; }
        const l = sellable(); if (!l.length) { toast('لا يوجد شيء للبيع على المنصة', '#c9c2e0'); return; }
        const total = Math.round(l.reduce((s, it) => s + it.value() * 0.55, 0)), ids = l.map(it => it.id);
        for (const it of l) { forceRelease(it); removeItem(it); }
        G.money = (G.money || 0) + total; sfx.coin();
        G.net.onRemove(ids);
        const m = `بعت ${l.length} غرضًا مقابل ${money(total)}`; if (G.net.toastAll) G.net.toastAll(m, '#ffd36b'); else toast(m, '#ffd36b');
      } });
  } else if (type === 'weapons') {
    // wall shelves (left & right) with boards that items rest on
    const shelf = (lx, face) => {
      b.box(0.5, 2.3, 5.8, lx, FLOOR + 1.15, 2.2, 0x3a2e26, { ol: 1, t: 0.02 });
      for (const y of [0.55, 1.15, 1.75]) b.box(0.62, 0.06, 5.6, lx + face * 0.06, FLOOR + y, 2.2, 0x6d4c41, { col: 1 });
    };
    shelf(x0 + 0.4, 1); shelf(x1 - 0.4, -1);
    for (let i = 0; i < 5; i++) place('pistol', x0 + 0.5, FLOOR + 0.55 + 0.12, -0.2 + i * 1.0, Math.PI / 2);
    for (let i = 0; i < 4; i++) place('rifle', x0 + 0.5, FLOOR + 1.15 + 0.1, 0.1 + i * 1.3, Math.PI / 2);
    for (let i = 0; i < 4; i++) place('vest', x0 + 0.5, FLOOR + 1.75 + 0.3, 0.1 + i * 1.3, Math.PI / 2);
    for (let i = 0; i < 4; i++) place('vest', x1 - 0.5, FLOOR + 0.55 + 0.3, 0.2 + i * 1.3, -Math.PI / 2);
    for (let i = 0; i < 5; i++) place('bat', x1 - 0.5, FLOOR + 1.15 + 0.07, -0.2 + i * 1.0, -Math.PI / 2);
    for (let i = 0; i < 4; i++) place('shield', x1 - 0.5, FLOOR + 1.75 + 0.45, 0.1 + i * 1.3, -Math.PI / 2);
    showcase(0, 2.8, 2.6, 0.9, ['pistol', 'pistol', 'pistol', 'pistol'], 'انكسر زجاج محل الأسلحة وانطلق الإنذار!');
    b.box(2.2, 1.0, 0.7, 2.7, FLOOR + 0.5, zr + 0.8, 0x2b2b2b, { ol: 1, t: 0.02, col: 1 });
    drawer(2.7, FLOOR + 0.85, zr + 1.17, 0, [['cash', 0.9], ['pistol', 0.1]], 'درج الكاشير', 4, 0.5);
    place('crate', -4, FLOOR + 0.23, zb + 0.6); place('crate', -3.2, FLOOR + 0.23, zb + 0.6); place('crate', -3.6, FLOOR + 0.7, zb + 0.6, 0.3);
    place('rifle', 3.5, FLOOR + 0.4, zb + 0.5, 0.2); place('moneybag', 4.8, FLOOR + 0.23, zb + 0.9);
    const s = place('safe', 0.8, FLOOR + 0.41, zb + 0.6, 0);
    let cracked = false;
    addInteract({ pos: () => s.body.position, r: 1.6, hold: 6, enabled: () => !cracked && G.items.includes(s) && !s.held, label: () => 'اكسر الخزنة الأرضية',
      use: () => { cracked = true; s.baseValue = 600; sfx.coin(); const q = s.body.position; makeNoise(q.x, q.z, 10); ['rifle', 'pistol', 'pistol', 'cash', 'cash', 'moneybag'].forEach((t, i) => spawnItem(t, q.x - 0.3 + (i % 4) * 0.25, q.y + 0.6 + Math.floor(i / 4) * 0.15, q.z + 0.55, { home: 'store' })); toast('انفتحت الخزنة', '#ffc94a'); } });
  }
  const zone = { x: c.x, z: c.z, r: 14 };
  for (let i = start; i < G.interactables.length; i++) G.interactables[i].zone = zone;
}
