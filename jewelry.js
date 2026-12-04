// jewelry.js — enterable luxury jewelry store: glass cases, alarm, security camera, locked back room & vault
import { THREE, CANNON, G, GROUP, Builder, toon, patternTexture, makeNoise } from 'app/core';
import { spawnItem } from 'app/items';
import { shatter } from 'app/items';
import { addInteract, makeDoor, makeContainer } from 'app/interact';
import { buildWall } from 'app/house';
import { shop, sign } from 'app/city';
import { toast } from 'app/hud';
import { sfx } from 'app/sound';
import { callPolice } from 'app/police';

const FLOOR = 0.15;
let alarmTimer = 0, alarmLight, camHead, camLed;
const camState = { yaw: 0 };

export function triggerAlarm(pos, reason = 'انطلق الإنذار!') {
  if (!G.alarm) toast(`${reason} المارة سيبلغون`, '#ff4d6d', 3500);
  G.alarm = true; G.alarmPos = pos.clone ? pos.clone() : new THREE.Vector3(pos.x, pos.y, pos.z);
  alarmTimer = 60; makeNoise(G.alarmPos.x, G.alarmPos.z, 38); callPolice('انطلق إنذار السرقة');
  if (alarmLight) alarmLight.position.set(G.alarmPos.x, G.alarmPos.y + 3, G.alarmPos.z);
  G.suspicion = Math.min(100, G.suspicion + 30);
  sfx.alarm(true);
}

export function buildJewelry(OX = 60, OZ = 12) {
  const b = new Builder(OX, 0, OZ);
  const W = (x, y, z) => new THREE.Vector3(OX + x, y, OZ + z);
  G.indoorZones.push({ x1: OX - 9, x2: OX + 9, z1: OZ - 6, z2: OZ + 6, name: 'محل المجوهرات' });

  // neighbours on the same street
  shop(new Builder(OX - 15, 0, OZ + 2), 10, 10, 'مخبز السعادة', 0xffcc80, { awning: 0xe53935, bg: '#3e2723', fg: '#ffe082' });
  shop(new Builder(OX + 15, 0, OZ + 2), 10, 10, 'إلكترونيات تك', 0x90caf9, { awning: 0x1e88e5, bg: '#0d1b2a', fg: '#7fdbff' });

  // ---- shell ----
  const outer = 0x23202e, inner = 0x1f4d3a, gold = 0xd4a62a;
  b.box(18.4, FLOOR, 12.4, 0, FLOOR / 2, 0, 0x9e9e9e, { col: 1 });
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(18, 12), new THREE.MeshToonMaterial({ map: patternTexture('marble', '#f3efe6', '#cfc6b4', 4), gradientMap: toon(0xffffff).gradientMap }));
  fl.rotation.x = -Math.PI / 2; fl.position.copy(W(0, FLOOR + 0.005, 0)); fl.receiveShadow = true; G.scene.add(fl);
  const runner = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 7), toon(0x9b1b30)); runner.rotation.x = -Math.PI / 2; runner.position.copy(W(0, FLOOR + 0.01, 2.5)); G.scene.add(runner);
  buildWall(b, -9, -6, 9, -6, [], outer, { h: 4.2 });
  buildWall(b, -9, -6, -9, 6, [], inner, { h: 4.2 });
  buildWall(b, 9, -6, 9, 6, [], inner, { h: 4.2 });
  buildWall(b, -9, -2, 9, -2, [{ c: 0, w: 1.1, y0: FLOOR, y1: FLOOR + 2.25 }], inner, { h: 4.2 });
  // glass facade with door gap (x -0.8..0.8)
  for (const [x0, x1] of [[-9, -0.8], [0.8, 9]]) {
    const c = (x0 + x1) / 2, w = x1 - x0;
    b.box(w, 3.2, 0.1, c, FLOOR + 1.6, 6, 0xbfe9ff, { kind: 'glass', col: 1 });
    b.box(w, 0.12, 0.2, c, FLOOR + 3.2, 6, gold);
    b.box(w, 0.4, 0.25, c, FLOOR + 0.2, 6, outer);
    for (let x = x0; x <= x1 + 0.01; x += w / 3) b.box(0.12, 3.3, 0.18, x, FLOOR + 1.65, 6, gold);
  }
  b.box(18.6, 1.1, 0.4, 0, FLOOR + 3.75, 6, outer, { ol: 1, t: 0.04, col: 1 });
  b.box(18.8, 0.15, 0.5, 0, FLOOR + 4.3, 6, gold);
  b.box(18.6, 0.3, 12.6, 0, FLOOR + 4.35, 0, 0x2b2738, { ol: 1, t: 0.05, col: 1 });
  sign('مجوهرات الماسة', OX, FLOOR + 3.75, OZ + 6.22, 0, 7.5, 1.0, { bg: '#16131f', fg: '#ffd36b', border: '#d4a62a', size: 74 });
  // velvet rope & entrance lamps
  for (const x of [-2.2, -1.2, 1.2, 2.2]) { b.cyl(0.05, 0.9, x, 0.45, 7.2, gold); b.sphere(0.08, x, 0.95, 7.2, gold); }
  b.box(0.95, 0.06, 0.06, -1.7, 0.75, 7.2, 0x9b1b30); b.box(0.95, 0.06, 0.06, 1.7, 0.75, 7.2, 0x9b1b30);
  for (const x of [-1.3, 1.3]) b.box(0.25, 0.4, 0.2, x, FLOOR + 2.7, 6.2, 0xfff6d0, { kind: 'glow' });
  makeDoor({ hx: OX - 0.8, hz: OZ + 6, width: 1.6, glass: true, label: 'باب المحل' });

  // interior gold pilasters, chandelier, lights
  for (const x of [-6, -3, 3, 6]) b.box(0.25, 4.0, 0.2, x, FLOOR + 2.0, -1.88, gold);
  b.cyl(0.08, 0.8, 0, FLOOR + 3.85, 2, gold);
  b.cyl(0.9, 0.1, 0, FLOOR + 3.4, 2, gold, { ol: 1, t: 0.02 });
  for (let a = 0; a < 8; a++) b.sphere(0.13, Math.cos(a * Math.PI / 4) * 0.85, FLOOR + 3.25, 2 + Math.sin(a * Math.PI / 4) * 0.85, 0xfff6d0, { kind: 'glow' });
  const pl = new THREE.PointLight(0xfff0d0, 30, 18, 1.5); pl.position.copy(W(0, 3.4, 2)); G.scene.add(pl);
  alarmLight = new THREE.PointLight(0xff0030, 0, 22, 1.4); alarmLight.position.copy(W(0, 3.6, 1)); G.scene.add(alarmLight);

  // ---- display cases ----
  const cases = [
    { x: -7.5, z: 0.4, w: 0.8, d: 2.0, items: ['ring', 'ring', 'watch', 'necklace'] },
    { x: -7.5, z: 3.6, w: 0.8, d: 2.0, items: ['watch', 'watch', 'ring', 'necklace'] },
    { x: 7.5, z: 0.4, w: 0.8, d: 2.0, items: ['necklace', 'necklace', 'ring', 'watch'] },
    { x: 7.5, z: 3.6, w: 0.8, d: 2.0, items: ['ring', 'watch', 'necklace', 'goldbar'] },
    { x: 0, z: 2.0, w: 1.1, d: 1.1, items: ['diamond'] },
    { x: -3.5, z: -0.9, w: 2.0, d: 0.8, items: ['watch', 'ring', 'ring'] },
  ];
  for (const c of cases) {
    b.box(c.w, 0.9, c.d, c.x, FLOOR + 0.45, c.z, 0x2b2738, { ol: 1, t: 0.02, col: 1 });
    b.box(c.w + 0.06, 0.06, c.d + 0.06, c.x, FLOOR + 0.92, c.z, gold);
    b.box(c.w - 0.1, 0.02, c.d - 0.1, c.x, FLOOR + 0.95, c.z, 0x8e1b3a); // velvet
    const lidH = 0.5;
    const lid = new THREE.Mesh(new THREE.BoxGeometry(c.w, lidH, c.d), new THREE.MeshPhongMaterial({ color: 0xd8f6ff, transparent: true, opacity: 0.28, shininess: 150, depthWrite: false }));
    lid.position.copy(W(c.x, FLOOR + 0.95 + lidH / 2, c.z)); lid.renderOrder = 3; G.scene.add(lid);
    const lidBody = new CANNON.Body({ mass: 0, collisionFilterGroup: GROUP.STATIC }); lidBody.addShape(new CANNON.Box(new CANNON.Vec3(c.w / 2, lidH / 2, c.d / 2)));
    lidBody.position.copy(lid.position); G.world.addBody(lidBody);
    c.items.forEach((t, i) => {
      const n = c.items.length, along = c.d > c.w;
      const off = (i - (n - 1) / 2) * (Math.max(c.w, c.d) - 0.4) / Math.max(1, n - 1 || 1);
      spawnItem(t, OX + c.x + (along ? 0 : off), FLOOR + 1.08, OZ + c.z + (along ? off : 0), { home: 'jewelry', ry: Math.random() * 3 });
    });
    let broken = false;
    addInteract({
      pos: () => W(c.x, 1.1, c.z), r: 1.7, hold: 1.5, enabled: () => !broken,
      label: () => 'اكسر زجاج الواجهة',
      use: () => {
        broken = true; G.scene.remove(lid); G.world.removeBody(lidBody);
        shatter(lid.position.x, lid.position.y, lid.position.z, 0xd8f6ff, 16, 0.18); sfx.glass();
        triggerAlarm(lid.position, 'انكسر الزجاج وانطلق الإنذار!');
      },
    });
  }
  // cash register counter with drawer
  b.box(2.4, 1.0, 0.7, 4.5, FLOOR + 0.5, -1.0, 0x2b2738, { ol: 1, t: 0.02, col: 1 });
  b.box(0.5, 0.3, 0.4, 4.5, FLOOR + 1.15, -1.0, 0x37474f);
  const reg = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.05), toon(0x546e7a)); reg.position.copy(W(4.5, FLOOR + 0.85, -0.63)); G.scene.add(reg);
  makeContainer({ front: reg, slide: new THREE.Vector3(0, 0, 0.3), at: W(4.5, FLOOR + 1.0, -0.3), label: 'درج الكاشير', loot: [['cash', 0.9]], tries: 4, home: 'jewelry' });

  // ---- back room (locked) & vault ----
  makeDoor({ hx: OX - 0.55, hz: OZ - 2, width: 1.1, color: 0x4e342e, locked: 4, openDir: -1, label: 'باب غرفة الموظفين' });
  b.box(1.6, 2.2, 1.0, -6.5, FLOOR + 1.1, -5.3, 0x455a64, { ol: 1, t: 0.03, col: 1 });
  b.box(1.0, 0.9, 0.05, -6.5, FLOOR + 1.4, -4.79, 0x546e7a);
  const vaultDoor = new THREE.Group(); vaultDoor.position.copy(W(-7.2, FLOOR + 1.1, -4.76)); G.scene.add(vaultDoor);
  const vd = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.0, 0.1), toon(0x78909c)); vd.position.x = 0.7; vaultDoor.add(vd);
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.04, 8, 20), toon(0xd5dbe3)); wheel.position.set(0.7, 0, 0.08); vaultDoor.add(wheel);
  let vaultOpen = false;
  addInteract({
    pos: () => W(-6.5, 1.1, -4.3), r: 1.8, hold: 7, enabled: () => !vaultOpen,
    label: () => 'افتح القبو (تكسير الرمز)',
    use: () => {
      vaultOpen = true; vaultDoor.rotation.y = -1.8; sfx.coin();
      const p = W(-6.5, FLOOR + 0.4, -4.2);
      ['goldbar', 'goldbar', 'goldbar', 'goldbar', 'diamond', 'diamond', 'cash', 'cash'].forEach((t, i) => spawnItem(t, p.x - 0.5 + (i % 4) * 0.3, p.y + 0.2 + Math.floor(i / 4) * 0.15, p.z, { home: 'jewelry' }));
      toast('فتحت قبو المحل!', '#ffc94a');
      if (!G.alarm) triggerAlarm(p, 'إنذار القبو!');
    },
  });
  // shelves with boxes
  b.box(3, 0.06, 0.6, 4, FLOOR + 1.2, -5.6, 0x6d4c41, { col: 1 }); b.box(3, 0.06, 0.6, 4, FLOOR + 0.4, -5.6, 0x6d4c41, { col: 1 });
  spawnItem('crate', OX + 3.2, FLOOR + 0.7, OZ - 5.6, { home: 'jewelry' });
  spawnItem('crate', OX + 4.6, FLOOR + 0.7, OZ - 5.6, { home: 'jewelry' });
  spawnItem('trophy', OX + 4.0, FLOOR + 1.55, OZ - 5.6, { home: 'jewelry' });
  spawnItem('laptop', OX + 1.5, FLOOR + 0.82, OZ - 4.0, { home: 'jewelry' });
  b.box(1.4, 0.75, 0.8, 1.5, FLOOR + 0.375, -4.0, 0x795548, { ol: 1, t: 0.02, col: 1 });
  const bl = new THREE.PointLight(0xffe0b0, 8, 9, 1.6); bl.position.copy(W(0, 3.2, -4)); G.scene.add(bl);

  // ---- security camera (watches the shop floor) ----
  camHead = new THREE.Group(); camHead.position.copy(W(8.4, 3.7, 5.4)); G.scene.add(camHead);
  const ch = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, 0.45), toon(0xeceff1)); ch.position.z = -0.15; camHead.add(ch);
  camLed = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), new THREE.MeshBasicMaterial({ color: 0x00ff66 })); camLed.position.set(0, 0.05, -0.38); camHead.add(camLed);
  camHead.userData.base = Math.PI * 0.25; camHead.rotation.order = 'YXZ';
}

const _v = new THREE.Vector3(), _f = new THREE.Vector3();
export function updateJewelry(dt) {
  if (G.alarm) {
    alarmTimer -= dt;
    alarmLight.intensity = (Math.sin(G.time * 12) > 0 ? 40 : 0);
    const d = G.player ? G.player.pos().distanceTo(G.alarmPos) : 0;
    sfx.setAlarmVolume(Math.max(0.005, 0.06 - d * 0.0008));
    if (alarmTimer <= 0) { G.alarm = false; alarmLight.intensity = 0; sfx.alarm(false); toast('توقف الإنذار'); }
  }
  // camera sweep + detection: sees you carrying loot inside the shop
  if (!camHead) return;
  camState.yaw = camHead.userData.base + Math.sin(G.time * 0.5) * 0.7;
  camHead.rotation.set(-0.45, camState.yaw, 0);
  const p = G.player && G.player.pos();
  let sees = false;
  if (p) {
    _v.set(p.x, p.y + 1, p.z).sub(camHead.position);
    const dist = _v.length();
    camHead.getWorldDirection(_f).negate();
    const zone = G.indoorZones.find(z => z.name === 'محل المجوهرات');
    const inside = p.x > zone.x1 && p.x < zone.x2 && p.z > zone.z1 + 4 && p.z < zone.z2;
    sees = inside && dist < 14 && _v.normalize().dot(_f) > 0.8;
    if (sees && G.player.held) G.suspicion = Math.min(100, G.suspicion + dt * (G.disguised ? 3 : 10));
  }
  camLed.material.color.setHex(sees ? 0xff2040 : 0x00ff66);
}
