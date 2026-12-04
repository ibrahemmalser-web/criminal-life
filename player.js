// player.js — controllable thief: movement, balance & logical falls, grabbing / carrying / dragging / throwing
import { THREE, CANNON, G, GROUP, PM, clamp, inZone, makeNoise } from 'app/core';
import { makeCharacter, animateCharacter, disposeCharacter, OUTFITS } from 'app/character';
import { unhang } from 'app/items';
import { toast, money } from 'app/hud';
import { sfx } from 'app/sound';

export const CARRY_MAX = 25;      // kg one player can lift; heavier items can only be dragged
const HALF = 0.75;                // half height of the physics capsule (body origin = centre)
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _c = new CANNON.Vec3(), _c2 = new CANNON.Vec3();
const ray = new CANNON.RaycastResult();

export class Player {
  constructor(x, z) {
    this.outfitId = 'thief'; this.changeT = 0; this.pendingOutfit = null;
    this.char = makeCharacter(Object.assign({ skin: 0xffdcc0 }, OUTFITS[0].spec));
    this.g = new THREE.Group(); this.char.root.position.y = -HALF; this.g.add(this.char.root);
    G.scene.add(this.g);
    const b = this.body = new CANNON.Body({
      mass: 70, material: PM.player, fixedRotation: true, linearDamping: 0.01, allowSleep: false,
      collisionFilterGroup: GROUP.PLAYER, collisionFilterMask: GROUP.STATIC | GROUP.ITEM | GROUP.CAR | GROUP.NPC | GROUP.PLAYER,
    });
    b.addShape(new CANNON.Sphere(0.38), new CANNON.Vec3(0, -0.37, 0));
    b.addShape(new CANNON.Sphere(0.38), new CANNON.Vec3(0, 0.37, 0));
    b.position.set(x, HALF + 0.2, z);
    b.userData = { player: this };
    G.world.addBody(b);
    this.hand = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC, collisionFilterGroup: 0, collisionFilterMask: 0 });
    G.world.addBody(this.hand);

    this.yaw = Math.PI; this.balance = 100; this.down = false; this.downT = 0; this.fallYaw = new THREE.Quaternion();
    this.held = null; this.constraint = null; this.mode = null; this.holdDist = 1; this.rotOffset = 0; this.pivot = null;
    this.grounded = false; this.prevVy = 0; this.jumpLoad = 0; this.turnRate = 0; this.lastYaw = this.yaw;
    this.pending = [];   // balance hits gathered from collision events: {amount, cause, dir}
    this.vehicle = null; this.target = null;
    b.addEventListener('collide', e => this.onCollide(e));
    this._pos = new THREE.Vector3();
  }
  startChange(id) {
    if (this.vehicle || this.down || this.changeT > 0 || id === this.outfitId) return false;
    this.release(true); this.pendingOutfit = id; this.changeT = 1.6; return true;
  }
  applyOutfit(id) {
    const o = OUTFITS.find(x => x.id === id); if (!o) return;
    this.g.remove(this.char.root); disposeCharacter(this.char);
    this.char = makeCharacter(Object.assign({ skin: this.char.spec.skin }, o.spec));
    this.char.root.position.y = -HALF; this.g.add(this.char.root);
    this.outfitId = id; G.disguised = !o.thief;
  }
  pos() { const p = this.body.position; return this._pos.set(p.x, p.y - HALF, p.z); }   // feet position
  forward() { return _w.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  speedH() { const v = this.body.velocity; return Math.hypot(v.x, v.z); }

  // ---------- collisions → logical balance loss ----------
  onCollide(e) {
    if (this.down || this.vehicle) return;
    const o = e.body, v = Math.abs(e.contact.getImpactVelocityAlongNormal());
    const dir = new THREE.Vector3(this.body.position.x - o.position.x, 0, this.body.position.z - o.position.z).normalize();
    const ud = o.userData || {};
    if (ud.vehicle || ud.traffic) {
      const sp = o.velocity.length();
      if (sp > 3.5) this.pending.push({ amount: 999, cause: 'صدمتك سيارة!', dir, push: Math.min(14, sp * 1.1) });
      return;
    }
    if (ud.item) {
      const it = ud.item;
      if (it === this.held) return;
      const m = it.def.mass, ov = o.velocity.length();
      if (ov > 2 && m * ov > 110) this.pending.push({ amount: m * ov * 0.45, cause: o.position.y > this.body.position.y + 0.3 ? 'سقط عليك غرض ثقيل!' : 'ضربك غرض طائر!', dir: dir.clone() });
      // tripping over low objects while running
      o.updateAABB && o.aabbNeedsUpdate && o.updateAABB();
      const low = o.aabb.upperBound.y < this.body.position.y - HALF + 0.55;
      if (this.speedH() > 9.5 && m > 2.5 && low) {
        const v2 = this.body.velocity;
        this.pending.push({ amount: 80, cause: 'تعثّرت بغرض على الأرض!', dir: new THREE.Vector3(v2.x, 0, v2.z).normalize() });
      }
      return;
    }
    if (ud.npc) { if (ud.npc.hostile) this.pending.push({ amount: 34, cause: 'دفعك صاحب البيت!', dir }); else if (this.speedH() > 9) this.pending.push({ amount: 35, cause: 'اصطدمت بأحد المارة!', dir }); return; }
    if (ud.player) { if (o.velocity.length() > 9) this.pending.push({ amount: 40, cause: 'دفعك لاعب!', dir }); return; }
    // static wall / object: only a hard sprint impact hurts balance
    if (v > 11) this.pending.push({ amount: (v - 11) * 22 + 25, cause: 'ارتطمت بقوة!', dir });
  }

  knockDown(dir, cause, push = 4) {
    if (this.down) return;
    this.down = true; this.downT = 0; this.balance = 0;
    this.release(true);
    const b = this.body;
    this.fallYaw.setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw);
    b.fixedRotation = false; b.updateMassProperties();
    b.material = PM.item; b.linearDamping = 0.25; b.angularDamping = 0.35;
    const d = dir.lengthSq() > 0.01 ? dir.clone().normalize() : this.forward().clone();
    const axis = new THREE.Vector3(d.z, 0, -d.x);                 // tumble in the push direction
    b.angularVelocity.set(axis.x * 6, (Math.random() - 0.5) * 2, axis.z * 6);
    b.velocity.x += d.x * push; b.velocity.z += d.z * push; b.velocity.y += 2.5;
    sfx.fall(); makeNoise(this.body.position.x, this.body.position.z, 7); toast(cause, '#ffb3c1');
  }
  getUp() {
    const b = this.body;
    b.quaternion.set(0, 0, 0, 1); b.angularVelocity.setZero();
    b.fixedRotation = true; b.updateMassProperties();
    b.material = PM.player; b.linearDamping = 0.01; b.angularDamping = 0.01;
    b.position.y += 0.35; b.velocity.set(0, 2, 0);
    this.down = false; this.balance = 55;
    const e = new THREE.Euler().setFromQuaternion(this.g.quaternion, 'YXZ');
    this.yaw = e.y;
  }

  // ---------- grabbing ----------
  findTarget() {
    if (this.held || this.down || this.vehicle) return null;
    const chest = this.pos().clone(); chest.y += 0.9;
    const f = this.forward();
    let best = null, bestD = 1.35;
    for (const it of G.items) {
      if (it.broken || it.held) continue;
      const bp = it.body.position;
      if (Math.abs(bp.x - chest.x) > 3.5 || Math.abs(bp.z - chest.z) > 3.5) continue;
      if (it.body.aabbNeedsUpdate) it.body.updateAABB();
      const lb = it.body.aabb.lowerBound, ub = it.body.aabb.upperBound;
      _v.set(clamp(chest.x, lb.x, ub.x), clamp(chest.y, lb.y, ub.y), clamp(chest.z, lb.z, ub.z));
      const d = _v.distanceTo(chest);
      const flat = new THREE.Vector3(_v.x - chest.x, 0, _v.z - chest.z);
      const facing = flat.length() < 0.3 ? 1 : flat.normalize().dot(f);
      if (facing < 0.25) continue;
      const score = d - facing * 0.25;
      if (score < bestD) { bestD = score; best = { it, point: _v.clone() }; }
    }
    return best;
  }
  grab(t) {
    const it = t.it;
    const guest = G.net.role === 'guest';
    if (it.hung && !guest) unhang(it);
    const heavy = it.def.mass > CARRY_MAX;
    this.mode = heavy ? 'drag' : 'carry';
    const b = it.body;
    if (this.mode === 'carry') {
      this.pivot = new CANNON.Vec3(0, 0, 0);
      const s = it.def.size; this.holdDist = clamp(Math.max(s[0], s[2]) / 2 + 0.6, 0.75, 1.5);
      b.collisionFilterMask &= ~GROUP.PLAYER;
      b.angularDamping = 0.9;
      const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w), 'YXZ');
      this.rotOffset = e.y - this.yaw;
    } else {
      this.pivot = b.pointToLocalFrame(new CANNON.Vec3(t.point.x, t.point.y, t.point.z));
      const p = this.pos(); this.holdDist = clamp(Math.hypot(t.point.x - p.x, t.point.z - p.z), 0.6, 1.4);
      b.angularDamping = 0.5;
    }
    this.updateHand(0);
    if (guest) {           // the host owns the physics: ask it to grip the item for us
      G.net.send({ t: 'grab', id: it.id, mode: this.mode, pv: [this.pivot.x, this.pivot.y, this.pivot.z] });
    } else {
      this.constraint = new CANNON.PointToPointConstraint(b, this.pivot, this.hand, new CANNON.Vec3(0, 0, 0), this.mode === 'carry' ? 2600 : 1800);
      G.world.addConstraint(this.constraint);
      b.wakeUp();
    }
    it.held = 1; this.held = it; it.holder = this;
    if (it.home) it.stolen = true;
    sfx.pick();
    if (heavy) toast(it.def.mass >= 60 ? `${it.def.name} ثقيلة جدًا (${it.def.mass} كغ) — تُجرّ فقط، ورفعها يحتاج لاعبَين` : `ثقيل (${it.def.mass} كغ) — اسحبه على الأرض`, '#ffe9b8');
  }
  release(silent = false) {
    if (!this.held) return;
    if (G.net.role === 'guest') G.net.send({ t: 'rel' });
    if (this.constraint) G.world.removeConstraint(this.constraint);
    const b = this.held.body;
    this.held.holder = null;
    b.collisionFilterMask |= GROUP.PLAYER;
    b.angularDamping = 0.15;
    this.held.held = 0;
    this.held = null; this.constraint = null; this.mode = null;
    if (!silent) sfx.drop();
  }
  throwHeld() {
    const it = this.held;
    if (!it || this.mode !== 'carry') return;
    if (it.def.mass > 12) { toast('ثقيل جدًا للرمي — أفلته بدلًا من ذلك', '#ffe9b8'); return; }
    const f = this.forward(), sp = clamp(15 / Math.sqrt(it.def.mass + 0.4), 3, 13), v = this.body.velocity;
    if (G.net.role === 'guest') {
      G.net.send({ t: 'throw', id: it.id, v: [f.x * sp + v.x, 3.5, f.z * sp + v.z] });
      this.release(true);
    } else {
      this.release(true);
      it.body.velocity.set(f.x * sp + v.x, 3.5, f.z * sp + v.z);
      it.body.angularVelocity.set(Math.random() * 6 - 3, Math.random() * 6 - 3, Math.random() * 6 - 3);
    }
    sfx.whoosh();
  }
  updateHand(dt) {
    const p = this.pos(), f = this.forward(), it = this.held;
    if (!it) return;
    if (this.mode === 'carry') {
      const s = it.def.size;
      const y = Math.max(p.y + 1.05, p.y + s[1] / 2 + 0.2);
      this.hand.position.set(p.x + f.x * this.holdDist, y, p.z + f.z * this.holdDist);
    } else {
      const wp = it.body.pointToWorldFrame(this.pivot, _c);
      this.hand.position.set(p.x + f.x * this.holdDist, clamp(wp.y, p.y + 0.15, p.y + 1.3), p.z + f.z * this.holdDist);
    }
  }

  enterVehicle(v) {
    this.release(true);
    this.vehicle = v;
    this.body.collisionFilterMask = 0; this.body.collisionResponse = false;
    this.g.visible = false;
  }
  exitVehicle(x, z) {
    this.vehicle = null;
    this.body.collisionFilterMask = GROUP.STATIC | GROUP.ITEM | GROUP.CAR | GROUP.NPC | GROUP.PLAYER; this.body.collisionResponse = true;
    this.body.position.set(x, HALF + 0.3, z); this.body.velocity.setZero();
    this.g.visible = true;
  }

  // ---------- per-frame, before physics ----------
  preStep(dt, input, camYaw) {
    const b = this.body;
    if (this.vehicle) { const vp = this.vehicle.body.position; b.position.set(vp.x, vp.y + 1, vp.z); b.velocity.setZero(); return; }

    if (this.changeT > 0) {
      this.changeT -= dt; b.velocity.x *= 0.8; b.velocity.z *= 0.8;
      if (this.changeT <= 0) { this.applyOutfit(this.pendingOutfit); toast('غيّرت ملابسك', '#ffe9b8'); }
      else return;
    }
    // ground check
    _c.set(b.position.x, b.position.y, b.position.z); _c2.set(b.position.x, b.position.y - HALF - 0.18, b.position.z);
    ray.reset();
    G.world.raycastClosest(_c, _c2, { collisionFilterMask: GROUP.STATIC | GROUP.ITEM | GROUP.CAR, skipBackfaces: true }, ray);
    const wasGrounded = this.grounded;
    this.grounded = ray.hasHit;
    // landing impact
    if (this.grounded && !wasGrounded && !this.down) {
      if (this.prevVy < -10) this.pending.push({ amount: (-this.prevVy - 10) * 14, cause: 'هبطت بقوة!', dir: this.forward().clone() });
      if (this.jumpLoad > 12) this.pending.push({ amount: this.jumpLoad * 1.4, cause: 'قفزت وأنت تحمل وزنًا ثقيلًا!', dir: this.forward().clone() });
      this.jumpLoad = 0;
    }
    this.prevVy = b.velocity.y;

    // ----- fallen -----
    if (this.down) {
      this.downT += dt;
      if ((input.jumpPressed && this.downT > 1.0) || this.downT > 3.2) this.getUp();
      return;
    }

    // ----- movement -----
    const mx = input.move.x, my = input.move.y;
    const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw), rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
    let dx = fx * my + rx * mx, dz = fz * my + rz * mx;
    const mag = Math.min(1, Math.hypot(dx, dz));
    if (mag > 0.01) { dx /= Math.hypot(dx, dz); dz /= Math.hypot(dx, dz) || 1; }
    const it = this.held, m = it ? it.def.mass : 0;
    let slow = 1;
    if (it) slow = this.mode === 'carry' ? clamp(1 - m / 60, 0.55, 1) : clamp(1 - m / 320, 0.3, 1);
    const sprint = input.sprint && (!it || this.mode === 'carry');
    const spd = (sprint ? 13 : 7.6) * slow * mag;
    const p = this.pos();
    const wet = inZone(G.wetZones, p.x, p.z) || (G.wetOutdoor && !inZone(G.indoorZones, p.x, p.z));
    let accel = this.grounded ? 26 : 5;
    if (wet && this.speedH() > 8) accel = 4;
    let tx = dx * spd, tz = dz * spd;
    // dragging: the item resists – the stretched grip pulls back
    if (it && this.mode === 'drag') {
      const wp = it.body.pointToWorldFrame(this.pivot, _c);
      const st = Math.hypot(wp.x - this.hand.position.x, wp.z - this.hand.position.z);
      if (st > 0.5) { tx *= 0.5; tz *= 0.5; }
    }
    const k = Math.min(1, accel * dt);
    b.velocity.x += (tx - b.velocity.x) * k;
    b.velocity.z += (tz - b.velocity.z) * k;

    // facing
    let targetYaw = this.yaw;
    if (it && this.mode === 'drag') { const wp = it.body.pointToWorldFrame(this.pivot, _c); targetYaw = Math.atan2(wp.x - p.x, wp.z - p.z); }
    else if (mag > 0.1) targetYaw = Math.atan2(dx, dz);
    let dy = ((targetYaw - this.yaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
    this.yaw += dy * Math.min(1, dt * (it && this.mode === 'carry' ? 6 : 12));
    this.turnRate = Math.abs(dy) > 0.05 && mag > 0.1 ? Math.min(6, Math.abs(dy) * 6) : 0;

    // jump
    if (input.jumpPressed && this.grounded) { b.velocity.y = 7.2; this.jumpLoad = this.mode === 'carry' ? m : 0; }

    // ----- grab controls -----
    if (input.grabPressed) {
      if (this.held) this.release();
      else { const t = this.findTarget(); if (t) this.grab(t); }
    }
    if (input.dropPressed && this.held) this.release();
    if (input.throwPressed) this.throwHeld();
    if (this.held) {
      if (input.push) this.holdDist = Math.min(this.mode === 'carry' ? 1.9 : 1.8, this.holdDist + dt * 1.3);
      if (input.pull) this.holdDist = Math.max(0.55, this.holdDist - dt * 1.3);
      const rot = (input.rotR ? 1 : 0) - (input.rotL ? 1 : 0);
      const hb = this.held.body, guest = G.net.role === 'guest';
      if (guest) { if (this.mode === 'carry') this.rotOffset += rot * dt * 2.2; }
      else if (this.mode === 'carry') {
        this.rotOffset += rot * dt * 2.2;
        const tq = new CANNON.Quaternion(); tq.setFromEuler(0, this.yaw + this.rotOffset, 0);
        const q = hb.quaternion, qi = new CANNON.Quaternion(-q.x, -q.y, -q.z, q.w);
        const e = tq.mult(qi);
        if (e.w < 0) { e.x = -e.x; e.y = -e.y; e.z = -e.z; e.w = -e.w; }
        const ang = 2 * Math.acos(Math.min(1, e.w)), s = Math.sqrt(1 - e.w * e.w);
        if (s > 1e-4) { const g = Math.min(12, ang * 10) / s; hb.angularVelocity.set(e.x * g, e.y * g, e.z * g); }
        else hb.angularVelocity.set(0, 0, 0);
      } else if (rot) { hb.torque.y += rot * hb.mass * 8; hb.wakeUp(); }
      this.updateHand(dt);
      // grip slips if the item gets stuck (doorway, furniture) far from the hands
      const wp = hb.pointToWorldFrame(this.pivot, _c);
      const d = guest ? 0 : Math.hypot(wp.x - this.hand.position.x, wp.y - this.hand.position.y, wp.z - this.hand.position.z);
      if (d > (this.mode === 'carry' ? 1.6 : 1.9)) { this.release(true); toast('انفلت الغرض من يدك! (علِق بشيء)', '#ffe9b8'); }
    }

    // ----- balance -----
    let drain = 0;
    const sh = this.speedH();
    if (this.held && this.mode === 'carry' && m > 8) drain += (m / CARRY_MAX) * (this.turnRate * 9 + (sprint && sh > 9 ? 14 : 0));
    if (wet && sh > 9) { drain += 28 + this.turnRate * 22; if (this.balance > 30 && this.turnRate > 3) this.pending.push({ amount: 45, cause: 'انزلقت على أرض مبللة!', dir: new THREE.Vector3(b.velocity.x, 0, b.velocity.z) }); }
    this.balance = Math.min(100, this.balance + (24 - drain) * dt);
    let fallCause = null, fallDir = null, push = 4;
    if (drain > 24 && this.balance <= 0) { fallCause = wet ? 'انزلقت على أرض مبللة!' : 'فقدت توازنك بسبب الحمل الثقيل!'; fallDir = new THREE.Vector3(b.velocity.x, 0, b.velocity.z); }
    for (const h of this.pending) { this.balance -= h.amount; if (this.balance <= 0 && !fallCause) { fallCause = h.cause; fallDir = h.dir; push = h.push || 4; } }
    this.pending.length = 0;
    if (fallCause) this.knockDown(fallDir || new THREE.Vector3(), fallCause, push);
  }

  // ---------- per-frame, after physics ----------
  postStep(dt) {
    const b = this.body;
    if (this.vehicle) return;
    this.g.position.set(b.position.x, b.position.y, b.position.z);
    if (this.down) {
      const q = new THREE.Quaternion(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
      this.g.quaternion.copy(q.multiply(this.fallYaw));
    } else {
      this.g.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw);
    }
    if (b.position.y < -10) { b.position.set(0, 3, 26); b.velocity.setZero(); }
    this.target = this.findTarget();
    animateCharacter(this.char, dt, {
      speed: this.down ? 0 : this.speedH(), grab: this.mode === 'drag' ? 1 : 0, carry: this.mode === 'carry' ? 1 : 0,
      wobble: this.down ? 0 : (100 - this.balance) / 100, down: this.down, armsUp: !this.grounded && !this.held,
    });
  }
}
