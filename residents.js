// residents.js — people living in the houses (and sleeping bank guards). They sleep until something loud happens nearby.
import { THREE, CANNON, G, GROUP, PM, rand } from 'app/core';
import { makeCharacter, animateCharacter, randomCitizen } from 'app/character';
import { sfx } from 'app/sound';
import { toast } from 'app/hud';
import { callPolice } from 'app/police';

export const residents = [];
let zTex = null;
function zSprite() {
  if (!zTex) {
    const c = document.createElement('canvas'); c.width = 128; c.height = 64; const x = c.getContext('2d');
    x.font = 'bold 44px Cairo, Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.lineWidth = 7; x.strokeStyle = '#1d1830'; x.fillStyle = '#ffffff';
    x.strokeText('Z', 24, 38); x.fillText('Z', 24, 38); x.font = 'bold 34px Cairo, Arial'; x.strokeText('z', 64, 28); x.fillText('z', 64, 28); x.font = 'bold 24px Cairo, Arial'; x.strokeText('z', 100, 18); x.fillText('z', 100, 18);
    zTex = new THREE.CanvasTexture(c);
  }
  return new THREE.Sprite(new THREE.SpriteMaterial({ map: zTex, transparent: true, depthWrite: false }));
}

export class Resident {
  // x,z world; floorY = floor top; sleep pose: 'lie' (on a bed, head toward headDir angle) or 'sit' (asleep on a chair)
  constructor({ x, z, floorY = 0.15, bedY = 0.85, yaw = 0, pose = 'lie', spec = null, role = 'resident', label = 'صاحب البيت', radius = 14 }) {
    this.char = makeCharacter(spec || randomCitizen(), { outline: true });
    this.g = new THREE.Group(); this.g.add(this.char.root); G.scene.add(this.g);
    this.home = { x, z, floorY, bedY, yaw, pose }; this.role = role; this.label = label; this.hearing = radius;
    this.state = 'sleep'; this.hostile = false; this.wake = 0; this.farT = 0; this.t = Math.random() * 6; this.cool = 0;
    const b = this.body = new CANNON.Body({
      mass: 0, type: CANNON.Body.KINEMATIC, material: PM.player, fixedRotation: true, linearDamping: 0.05,
      collisionFilterGroup: GROUP.NPC, collisionFilterMask: 0,
    });
    b.addShape(new CANNON.Sphere(0.4), new CANNON.Vec3(0, 0.4, 0)); b.addShape(new CANNON.Sphere(0.4), new CANNON.Vec3(0, 1.15, 0));
    b.userData = { npc: this }; G.world.addBody(b);
    this.zz = zSprite(); this.zz.scale.set(0.9, 0.45, 1); this.g.add(this.zz);
    this.sleepPose();
    residents.push(this);
  }
  sleepPose() {
    const h = this.home, r = this.char.root;
    this.state = 'sleep'; this.hostile = false; this.wake = 0;
    const b = this.body;
    b.type = CANNON.Body.KINEMATIC; b.mass = 0; b.updateMassProperties(); b.velocity.setZero(); b.collisionFilterMask = 0;
    b.position.set(h.x, h.floorY, h.z);
    r.rotation.set(0, 0, 0); r.position.set(0, 0, 0);
    this.g.rotation.set(0, h.yaw, 0);
    this.char.body.rotation.set(0, 0, 0);
    if (h.pose === 'lie') {
      r.rotation.x = -Math.PI / 2;
      this.g.position.set(h.x, h.bedY + 0.3, h.z);
      this.char.armL.rotation.set(0, 0, -0.15); this.char.armR.rotation.set(0, 0, 0.15);
      this.char.legL.rotation.x = 0; this.char.legR.rotation.x = 0;
      this.zz.position.set(0, 0.7, -1.3);
    } else {
      this.g.position.set(h.x, h.floorY + 0.45, h.z);
      this.char.legL.rotation.x = -1.45; this.char.legR.rotation.x = -1.45;
      this.char.armL.rotation.set(-0.4, 0, -0.1); this.char.armR.rotation.set(-0.4, 0, 0.1);
      this.char.body.rotation.x = 0.28;
      this.zz.position.set(0, 2.4, 0.2);
    }
    this.zz.visible = true;
  }
  wakeUp(cause) {
    if (this.state !== 'sleep') return;
    const h = this.home, b = this.body, p = G.player.pos();
    this.state = 'awake'; this.hostile = true; this.farT = 0; this.zz.visible = false;
    // stand beside the bed / chair, facing the thief
    const side = new THREE.Vector3(Math.cos(h.yaw), 0, -Math.sin(h.yaw)).multiplyScalar(h.pose === 'lie' ? 1.4 : 0.9);
    b.type = CANNON.Body.DYNAMIC; b.mass = 70; b.fixedRotation = true; b.updateMassProperties();
    b.collisionFilterMask = GROUP.STATIC | GROUP.ITEM | GROUP.PLAYER | GROUP.NPC;
    b.position.set(h.x + side.x, h.floorY + 0.1, h.z + side.z); b.velocity.setZero(); b.wakeUp();
    this.char.root.rotation.set(0, 0, 0); this.g.rotation.set(0, 0, 0); this.char.body.rotation.set(0, 0, 0);
    { const m = this.role === 'guard' ? 'استيقظ الحارس من النوم!' : `استيقظ ${this.label}! ${cause}`; if (G.net.toastAll) G.net.toastAll(m, '#ff8fa3'); else toast(m, '#ff8fa3', 3500); }
    sfx.scream();
    G.suspicion = Math.min(100, G.suspicion + 18);
  }
  // guest side: follow the host's state
  puppet(st, x, y, z, yaw, dt) {
    if (st === 0) { if (this.state !== 'sleep') this.sleepPose(); this.t += dt; this.zz.material.opacity = 0.65 + 0.35 * Math.sin(this.t * 2); return; }
    if (this.state === 'sleep') { this.state = 'awake'; this.hostile = true; this.zz.visible = false; this.char.root.rotation.set(0, 0, 0); this.g.rotation.set(0, 0, 0); this.char.body.rotation.set(0, 0, 0); this.body.collisionFilterMask = 0; }
    const sp = Math.hypot(x - this.g.position.x, z - this.g.position.z) / Math.max(dt, 0.001);
    this.g.position.set(x, y, z); this.g.rotation.y = yaw; this.body.position.set(x, y, z);
    this.t += dt; animateCharacter(this.char, dt, { speed: Math.min(4, sp), armsUp: Math.sin(this.t * 6) > 0.3 });
  }
  update(dt, player) {
    // chase whoever is closest (host: the local player or a remote friend)
    const bx = this.body.position.x, bz = this.body.position.z;
    let pl = player, dBest = 1e9;
    for (const q of G.players()) { const qp = q.pos(); const dd = Math.hypot(qp.x - bx, qp.z - bz); if (dd < dBest) { dBest = dd; pl = q; } }
    player = pl;
    const pp = player.pos();
    const d = Math.hypot(pp.x - bx, pp.z - bz);
    this.t += dt;
    if (d > 90) { this.g.visible = false; if (this.state !== 'sleep') { this.farT += dt; if (this.farT > 8) this.sleepPose(); } return; }
    this.g.visible = true;
    if (this.state === 'sleep') {
      // loud noises
      for (const n of G.noises) {
        const nd = Math.hypot(n.x - bx, n.z - bz);
        if (nd < n.r) this.wake += (0.7 + 1.4 * (1 - nd / n.r)) * (this.role === 'guard' ? 0.8 : 1);
      }
      // heavy footsteps right next to the bed
      if (d < 3.2 && player.speedH() > 9.5 && Math.abs(pp.y - this.home.floorY) < 1.5) this.wake += dt * 0.7;
      this.wake = Math.max(0, this.wake - dt * 0.2);
      if (this.wake >= 1) this.wakeUp(G.noises.length ? 'سمع صوتًا عاليًا' : 'سمع خطواتك');
      this.zz.material.opacity = 0.65 + 0.35 * Math.sin(this.t * 2); this.zz.position.y += Math.sin(this.t * 2) * 0.0015;
      this.g.position.x = this.home.x; this.g.position.z = this.home.z;
      return;
    }
    // ----- awake: chase and shout -----
    const b = this.body;
    const dx = pp.x - bx, dz = pp.z - bz, dl = Math.hypot(dx, dz) || 1;
    if (d < 40 && !player.vehicle) { b.velocity.x += (dx / dl * 6.2 - b.velocity.x) * Math.min(1, dt * 8); b.velocity.z += (dz / dl * 6.2 - b.velocity.z) * Math.min(1, dt * 8); this.farT = 0; }
    else { b.velocity.x *= 0.9; b.velocity.z *= 0.9; this.farT += dt; if (this.farT > 12) { this.sleepPose(); toast('رجع صاحب البيت للنوم', '#c9c2e0'); return; } }
    if (player.remoteId && d < 1.0 && this.cool <= 0) { this.cool = 1.5; G.net.knock(player.remoteId, dx / dl, dz / dl, 'دفعك صاحب البيت!'); }
    this.cool -= dt;
    if (player.held && d < 14) { G.suspicion = Math.min(100, G.suspicion + dt * 6); callPolice('صاحب البيت رآك تسرق'); }   // he is calling the police
    this.g.position.set(b.position.x, b.position.y, b.position.z);
    if (Math.abs(b.velocity.x) + Math.abs(b.velocity.z) > 0.2) this.g.rotation.y = Math.atan2(b.velocity.x, b.velocity.z);
    animateCharacter(this.char, dt, { speed: Math.hypot(b.velocity.x, b.velocity.z), armsUp: Math.sin(this.t * 6) > 0.3 });
  }
}

export function updateResidents(dt, player) { for (const r of residents) r.update(dt, player); }
