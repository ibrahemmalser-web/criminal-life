// police.js — witnesses and alarms call the police; officers chase whoever they recognise.
// Hide indoors / out of sight and change into citizen clothes and they lose you.
import { THREE, CANNON, G, GROUP, MAT, mergeParts } from 'app/core';
import { makeCharacter, animateCharacter, disposeCharacter } from 'app/character';
import { carParts } from 'app/city';
import { toast, money } from 'app/hud';
import { sfx } from 'app/sound';

const COP = { skin: 0xe5b183, top: 0x1e3a8a, topStyle: 'suit', tie: 0x111111, bottom: 0x1b2a55, hat: 'cap', hair: 0x1d1410, hairStyle: 'short', shoes: 0x111111, acc: 'none' };
const P = G.police = { active: false, eta: 0, cops: [], car: null, lostT: 0, seen: false, carT: 0 };
const _from = new CANNON.Vec3(), _to = new CANNON.Vec3(), rr = new CANNON.RaycastResult();
const say = (m, c) => { if (G.net.toastAll) G.net.toastAll(m, c); else toast(m, c); };

// who is a suspect? only players who really did something (their own heat), carry stolen goods, or flee in the loaded truck.
// Everybody else is a citizen: the police ignore them completely.
const heatOf = q => q.heat || 0;
const vehOf = q => q.vehicle || (q.driving ? G.truck : null);
function isSuspect(q) {
  if (heatOf(q) >= 20) return true;
  if (q.held && q.held.home) return true;
  const v = vehOf(q); if (v && G.truck && v === G.truck && G.truck.bedValue().n > 0) return true;
  return false;
}
export function callPolice(reason) {
  if (G.net.role === 'guest') return;
  const culprit = G.actor || G.player;                    // whoever caused this call is a suspect from now on
  if (culprit) culprit.heat = Math.max(heatOf(culprit), 30);
  if (P.active || P.eta > 0) return;
  P.eta = 11 + Math.random() * 4;
  say(`${reason} — اتصلوا بالشرطة!`, '#ff6b81');
}
function makeCop(x, z) {
  const char = makeCharacter(COP, { outline: true }), g = char.root; G.scene.add(g); g.position.set(x, 0, z);
  return { char, g, x, z, yaw: 0, speed: 0, lastX: x, lastZ: z, catchT: 0 };
}
function makeCar(x, z, ry) {
  const grp = new THREE.Group();
  const mesh = new THREE.Mesh(mergeParts(carParts('sedan', 0xf4f6fa).map(([g, c, m]) => [g, c, m])), MAT.solid); mesh.castShadow = true; grp.add(mesh);
  const red = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.16, 0.3), new THREE.MeshBasicMaterial({ color: 0xff2030 })), blue = red.clone(); blue.material = new THREE.MeshBasicMaterial({ color: 0x2a6bff });
  red.position.set(-0.3, 1.62, -0.2); blue.position.set(0.3, 1.62, -0.2); grp.add(red, blue);
  grp.position.set(x, 0, z); grp.rotation.y = ry; G.scene.add(grp);
  return { grp, red, blue };
}
function removeCar() { if (P.car) { G.scene.remove(P.car.grp); P.car = null; } }
function dispatch() {
  const players = G.players().filter(isSuspect);
  if (!players.length) { P.eta = 0; return; }              // nobody is a suspect: nobody to chase
  players.sort((p, q) => heatOf(q) - heatOf(p));
  const tp = players[0], pp = tp.pos();
  const a = Math.random() * Math.PI * 2, dist = 62 + Math.random() * 12;
  const clamp = v => Math.max(-190, Math.min(190, v));
  const x = clamp(pp.x + Math.cos(a) * dist), z = clamp(pp.z + Math.sin(a) * dist);
  P.active = true; P.lostT = 0; P.seen = false; P.noSuspectT = 0;
  const n = Math.min(4, 2 + (heatOf(tp) > 70 ? 1 : 0) + (players.length > 1 ? 1 : 0));
  for (let i = 0; i < n; i++) P.cops.push(makeCop(x + (i % 2) * 1.4, z + Math.floor(i / 2) * 1.4));
  P.car = makeCar(x + 3.4, z, Math.random() * 6);
  say('وصلت الشرطة إلى المنطقة! تبحث عن المشتبه به', '#ff4d6d');
}
export function endWanted(msg) {
  for (const c of P.cops) { G.scene.remove(c.g); disposeCharacter(c.char); }
  P.cops.length = 0; removeCar(); P.active = false; P.eta = 0; P.lostT = 0; P.seen = false;
  for (const q of G.players()) q.heat = Math.min(heatOf(q), 10);
  G.suspicion = Math.min(G.suspicion, 18);
  if (msg) say(msg, '#c9c2e0');
}
const inside = p => G.indoorZones.some(z => p.x > z.x1 && p.x < z.x2 && p.z > z.z1 && p.z < z.z2);
const disguisedOf = q => (q === G.player ? G.disguised : !!q.outfit && q.outfit !== 'thief');

// what happens to a caught player (runs on that player's own machine)
export function localArrest() {
  const pl = G.player;
  if (pl.vehicle && G.truck) { G.truck.driver && G.net.vehExit(G.truck); }
  pl.release(true);
  const lost = Math.round((G.money || 0) * 0.25);
  if (G.net.role !== 'guest') G.money = Math.max(0, (G.money || 0) - lost);
  pl.body.position.set(-3, 1.2, 19); pl.body.velocity.set(0, 0, 0);
  toast(`قبضت عليك الشرطة! أُطلق سراحك وخسرت ${money(lost)}`, '#ff8fa3', 6000);
}
function arrest(q) {
  say('تم القبض على لص!', '#ff8fa3');
  if (q === G.player) localArrest(); else { const lost = Math.round((G.money || 0) * 0.25); G.money = Math.max(0, G.money - lost); G.net.arrest(q.remoteId); }
  endWanted();
}
function blocked(x, z, dx, dz) {
  const l = Math.hypot(dx, dz) || 1;
  _from.set(x, 0.9, z); _to.set(x + dx / l * 0.9, 0.9, z + dz / l * 0.9); rr.reset();
  G.world.raycastClosest(_from, _to, { collisionFilterMask: GROUP.STATIC, skipBackfaces: true }, rr);
  return rr.hasHit;
}
function step(c, tx, tz, sp, dt) {
  let dx = tx - c.x, dz = tz - c.z; const l = Math.hypot(dx, dz);
  if (l < 0.3) { c.speed = 0; return; }
  dx /= l; dz /= l;
  let mx = dx, mz = dz;
  if (blocked(c.x, c.z, dx, dz)) { if (!blocked(c.x, c.z, Math.sign(dx), 0) && Math.abs(dx) > 0.2) { mx = Math.sign(dx); mz = 0; } else if (!blocked(c.x, c.z, 0, Math.sign(dz)) && Math.abs(dz) > 0.2) { mx = 0; mz = Math.sign(dz); } else { mx = 0; mz = 0; } }
  c.speed += ((mx || mz ? sp : 0) - c.speed) * Math.min(1, dt * 6);
  c.x += mx * c.speed * dt; c.z += mz * c.speed * dt;
  if (mx || mz) c.yaw = Math.atan2(mx, mz);
}

export function updatePolice(dt) {
  if (G.net.role === 'guest') return;
  const players = G.players();
  // everybody's personal heat cools down (fast if dressed as a citizen and carrying nothing)
  for (const q of players) { const h = heatOf(q); if (h > 0 && !(P.active && P.seen && isSuspect(q))) q.heat = Math.max(0, h - dt * (disguisedOf(q) && !q.held ? 3.5 : 1.2)); }
  let hot = 0; for (const q of players) hot = Math.max(hot, heatOf(q));
  if (hot >= 75 && !P.active && P.eta <= 0) callPolice('الاشتباه مرتفع جدًا');
  if (P.eta > 0) { P.eta -= dt; if (P.eta <= 0) dispatch(); }
  if (!P.active) return;
  const suspects = players.filter(isSuspect);
  if (!suspects.length) { P.noSuspectT = (P.noSuspectT || 0) + dt; if (P.noSuspectT > 4) endWanted('لم تجد الشرطة أي مشتبه به وانصرفت'); return; }
  P.noSuspectT = 0;
  let anySeen = false, nearDisguised = false;
  for (const c of P.cops) {
    // each officer only looks at the nearest SUSPECT; citizens (even standing right next to him) are ignored
    let tp = suspects[0], td = 1e9;
    for (const q of suspects) { const p = q.pos(); const d = Math.hypot(p.x - c.x, p.z - c.z); if (d < td) { td = d; tp = q; } }
    const pp = tp.pos(), disg = disguisedOf(tp), veh = vehOf(tp), driving = !!veh;
    let seen;
    if (driving) seen = td < 50;                         // the red getaway truck is recognised
    else if (disg) seen = !!tp.held && td < 8;           // a citizen outfit: only suspicious if carrying loot right in front of them
    else seen = inside(pp) ? td < 10 : td < 48;
    nearDisguised = nearDisguised || (disg && !driving);
    if (seen) { anySeen = true; c.lastX = pp.x; c.lastZ = pp.z; step(c, pp.x, pp.z, 8.6, dt); }
    else step(c, c.lastX, c.lastZ, 3.2, dt);
    if (seen && td < 1.5 && !driving) { c.catchT += dt; if (c.catchT > 0.9) { arrest(tp); return; } }
    else if (seen && driving && td < 3.6 && veh.body.velocity.length() < 3) { c.catchT += dt; if (c.catchT > 2) { arrest(tp); return; } }
    else c.catchT = Math.max(0, c.catchT - dt);
    c.g.position.set(c.x, 0, c.z); c.g.rotation.y = c.yaw;
  }
  P.seen = anySeen;
  P.lostT = anySeen ? 0 : P.lostT + dt;
  if (P.lostT > (nearDisguised ? 5 : 11)) endWanted('فقدت الشرطة أثرك');
  P.carT += dt;
  if (P.car) { const on = Math.floor(P.carT * 5) % 2; P.car.red.visible = !!on; P.car.blue.visible = !on; }
}
// visuals every frame on every machine
export function animateCops(dt, viewer) {
  const vp = viewer.pos();
  for (const c of P.cops) {
    c.g.visible = Math.hypot(vp.x - c.x, vp.z - c.z) < 110;
    if (c.g.visible) animateCharacter(c.char, dt, { speed: c.speed, armsUp: false });
  }
  if (P.car) { P.carT += G.net.role === 'guest' ? dt : 0; const on = Math.floor(P.carT * 5) % 2; P.car.red.visible = !!on; P.car.blue.visible = !on; }
}
// guest side: mirror the host's officers
export function puppetCops(list, car, dt) {
  const k = Math.min(1, dt * 10);
  while (P.cops.length < list.length) { const t = list[P.cops.length]; P.cops.push(makeCop(t[0], t[1])); }
  while (P.cops.length > list.length) { const c = P.cops.pop(); G.scene.remove(c.g); disposeCharacter(c.char); }
  list.forEach((t, i) => { const c = P.cops[i]; c.x += (t[0] - c.x) * k; c.z += (t[1] - c.z) * k; c.yaw = t[2]; c.speed = t[3]; c.g.position.set(c.x, 0, c.z); c.g.rotation.y = c.yaw; });
  if (car && !P.car) P.car = makeCar(car[0], car[1], car[2]);
  if (!car && P.car) removeCar();
  P.active = list.length > 0;
}
export function copState() { return P.cops.map(c => [Math.round(c.x * 100) / 100, Math.round(c.z * 100) / 100, Math.round(c.yaw * 100) / 100, Math.round(c.speed * 100) / 100]); }
export function carState() { return P.car ? [P.car.grp.position.x, P.car.grp.position.z, P.car.grp.rotation.y] : 0; }
