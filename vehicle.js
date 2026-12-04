// vehicle.js — drivable pickup truck with an open bed: load loot by hand, stack it, items slide & can fall off
import { THREE, CANNON, G, GROUP, PM, Builder, mergeParts, M4, GEO, MAT, addOutline, clamp, lerp } from 'app/core';
import { carParts, CAR_TYPES, carHeight } from 'app/city';
import { addInteract } from 'app/interact';
import { sfx } from 'app/sound';
import { makeNoise } from 'app/core';
import { toast, money } from 'app/hud';

const D = CAR_TYPES.pickup;
const BED = { cx: 0, cz: -1.55, hw: 0.95, hl: 1.1, floor: 0.45 + 0.08 };   // bed interior (local), floor top y

export class Truck {
  constructor(x, z, ry = 0, color = 0xd9382c) {
    this.group = new THREE.Group();
    const parts = carParts('pickup', color, { withTailgate: false });
    const outline = [], solid = [];
    for (const [geo, c, m, ol] of parts) { solid.push([geo, c, m]); if (ol) { const s = new THREE.Vector3(); m.decompose(new THREE.Vector3(), new THREE.Quaternion(), s); outline.push([geo, 0, m.clone().multiply(new THREE.Matrix4().makeScale((s.x + 0.07) / s.x, (s.y + 0.07) / s.y, (s.z + 0.07) / s.z))]); } }
    const mesh = new THREE.Mesh(mergeParts(solid), MAT.solid); mesh.castShadow = true; mesh.receiveShadow = true;
    const ol = new THREE.Mesh(mergeParts(outline), MAT.outline);
    this.group.add(mesh, ol);
    // tailgate (hinged, opens down)
    this.tail = new THREE.Group(); this.tail.position.set(0, 0.45 + 0.02, -2.66);
    const tg = new THREE.Mesh(new THREE.BoxGeometry(D.W, 0.75, 0.1), new THREE.MeshToonMaterial({ color, gradientMap: MAT.solid.gradientMap })); tg.position.y = 0.375; addOutline(tg, 1.03); this.tail.add(tg);
    this.group.add(this.tail);
    G.scene.add(this.group);

    const mat = PM.car;
    const b = this.body = new CANNON.Body({
      mass: 1100, material: mat, linearDamping: 0.05, angularDamping: 0.4, allowSleep: false,
      collisionFilterGroup: GROUP.CAR, collisionFilterMask: GROUP.STATIC | GROUP.ITEM | GROUP.PLAYER | GROUP.CAR | GROUP.NPC,
    });
    const add = (hx, hy, hz, x, y, z) => b.addShape(new CANNON.Box(new CANNON.Vec3(hx, hy, hz)), new CANNON.Vec3(x, y, z));
    add(D.W / 2 - 0.1, 0.3, 2.45, 0, 0.3, 0);       // chassis: its bottom sits exactly on the ground (y = 0), wheels touch the road
    add(D.W / 2, 0.45, 1.7, 0, 0.75, 1.0);          // cab + engine
    add(D.W / 2, 0.08, 1.2, 0, 0.5, -1.55);          // bed floor
    add(0.07, 0.4, 1.2, D.W / 2 - 0.07, 0.95, -1.55); add(0.07, 0.4, 1.2, -D.W / 2 + 0.07, 0.95, -1.55); // bed sides
    add(D.W / 2, 0.4, 0.07, 0, 0.95, 0.0);           // bed front wall (behind cab)
    add(0.85, 0.45, 1.0, 0, 1.55, 0.9);              // roof / cabin
    this.tailShape = null;
    b.position.set(x, 0.02, z); b.quaternion.setFromEuler(0, ry, 0);
    b.userData = { vehicle: this };
    G.world.addBody(b);
    // tailgate collider (kinematic follows hinge)
    this.tailBody = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC, collisionFilterGroup: GROUP.STATIC, material: mat });
    this.tailBody.addShape(new CANNON.Box(new CANNON.Vec3(D.W / 2, 0.37, 0.05)));
    G.world.addBody(this.tailBody);
    this.tailOpen = false; this.tailAngle = 0;

    this.steer = 0; this.driving = false; this.horn = 0;
    this.exitInteract = { local: true, pos: () => this.body.position, r: 99, label: () => 'انزل من الشاحنة', use: () => G.net.vehExit(this), enabled: () => true, hold: 0, r: 99 };

    this.group.position.copy(b.position);
    G.vehicles.push(this);
    this.setupInteracts();
  }
  localToWorld(x, y, z) { const v = new CANNON.Vec3(x, y, z); return this.body.pointToWorldFrame(v, new CANNON.Vec3()); }
  setupInteracts() {
    addInteract({
      pos: () => { const p = this.localToWorld(D.W / 2 + 0.3, 1, 1.0); return new THREE.Vector3(p.x, p.y, p.z); }, r: 1.8,
      local: true, enabled: () => !G.player.vehicle && !this.driver, label: () => 'اركب الشاحنة وقُد',
      use: () => G.net.vehEnter(this),
    });
    addInteract({
      pos: () => { const p = this.localToWorld(0, 0.9, -3.1); return new THREE.Vector3(p.x, p.y, p.z); }, r: 1.9,
      enabled: () => !G.player.vehicle, label: () => this.tailOpen ? 'أغلق باب الصندوق الخلفي' : 'افتح باب الصندوق الخلفي',
      use: () => { this.tailOpen = !this.tailOpen; sfx.door(); },
    });
  }
  // who: a Player (local) or a remote-player proxy on the host
  enter(who = G.player) { this.driver = who; if (who === G.player) { G.player.enterVehicle(this); sfx.door(); toast('WASD للقيادة، مسافة = فرامل، E للنزول', '#ffe9b8'); } }
  exitPos() { const p = this.localToWorld(-D.W / 2 - 1.1, 0.5, 1.0); return { x: p.x, z: p.z }; }
  exit(who = G.player) {
    const p = this.exitPos(); this.driver = null; this.driverInput = null;
    if (who === G.player) { G.player.exitVehicle(p.x, p.z); sfx.engine(false); sfx.door(); }
    return p;
  }

  // is item sitting in the bed? (local coordinates)
  itemInBed(item) {
    const lp = this.body.pointToLocalFrame(item.body.position, new CANNON.Vec3());
    return Math.abs(lp.x - BED.cx) < BED.hw + 0.2 && Math.abs(lp.z - BED.cz) < BED.hl + 0.3 && lp.y > 0.4 && lp.y < 2.6;
  }
  bedValue() {
    let v = 0, n = 0;
    for (const it of G.items) if (!it.held && it.body.sleepState !== undefined && this.itemInBed(it)) { v += it.value(); n++; }
    return { v, n };
  }

  update(dt, input) {
    const b = this.body;
    // ----- driving -----
    const fwd = b.vectorToWorldFrame(new CANNON.Vec3(0, 0, 1), new CANNON.Vec3());
    const right = b.vectorToWorldFrame(new CANNON.Vec3(1, 0, 0), new CANNON.Vec3());
    const vF = b.velocity.x * fwd.x + b.velocity.z * fwd.z, vR = b.velocity.x * right.x + b.velocity.z * right.z;
    let throttle = 0, brake = 0;
    if (this.driver) {
      const inp = this.driver === G.player ? input : (this.driverInput || { move: { x: 0, y: 0 } });
      throttle = inp.move.y; this.steer = lerp(this.steer, -inp.move.x, Math.min(1, dt * 6));
      if (inp.jump || inp.sprint) brake = 1;
      // reverse feel: pressing back while moving forward = brake
      if (throttle < 0 && vF > 1) { brake = 1; throttle = 0; }
      if (this.driver === G.player) sfx.engine(true, Math.abs(vF));
    } else { this.steer = lerp(this.steer, 0, dt * 4); brake = 0.6; }
    const maxF = 27, maxR = -10;
    const wet = G.wetOutdoor ? 0.6 : 1;
    if (this.driver) {
      // direct velocity control along the heading (no torque, so the truck never tips or digs in)
      const acc = throttle * (throttle > 0 ? 14 : 10) * (vF < maxF && vF > maxR ? 1 : 0);
      b.velocity.x += fwd.x * acc * dt; b.velocity.z += fwd.z * acc * dt;
    }
    if (brake) { b.velocity.x *= 1 - Math.min(1, dt * 3 * brake); b.velocity.z *= 1 - Math.min(1, dt * 3 * brake); }
    // lateral grip (kills sideways slide, less when wet) — keeps it car-like
    const grip = Math.min(1, dt * 5 * wet);
    b.velocity.x -= right.x * vR * grip; b.velocity.z -= right.z * vR * grip;
    // steering
    const sp = clamp(Math.abs(vF) / 6, 0, 1);
    b.angularVelocity.y = this.steer * 1.7 * sp * Math.sign(vF || 1) * (1 - Math.min(0.45, Math.abs(vF) / 60));
    // keep upright (cartoon stability)
    b.angularVelocity.x = 0; b.angularVelocity.z = 0;
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w), 'YXZ');
    b.quaternion.setFromEuler(0, e.y, 0);                      // always level: yaw only
    if (b.position.y < 0.02) { b.position.y = 0.02; if (b.velocity.y < 0) b.velocity.y = 0; }
    if (b.position.y > 0.6) b.velocity.y -= 0;

    this.updateTail(dt);
    if (this.driver === G.player && input.hornPressed) { sfx.horn(); makeNoise(b.position.x, b.position.z, 30); }
  }
  updateTail(dt) {
    const b = this.body;
    this.tailAngle = lerp(this.tailAngle, this.tailOpen ? Math.PI / 2 : 0, Math.min(1, dt * 6));
    this.tail.rotation.x = this.tailAngle;   // hinge at the bottom edge, rotating backward
    const hp = this.localToWorld(0, 0.47, -2.66);
    const cl = new CANNON.Vec3(0, 0.375 * Math.cos(this.tailAngle), -0.375 * Math.sin(this.tailAngle));
    const cw = b.vectorToWorldFrame(cl, new CANNON.Vec3());
    this.tailBody.position.set(hp.x + cw.x, hp.y + cw.y, hp.z + cw.z);
    const q = new CANNON.Quaternion(); q.setFromEuler(-this.tailAngle, 0, 0);
    this.tailBody.quaternion = new CANNON.Quaternion().copy(b.quaternion).mult(q);
  }
  sync() {
    const b = this.body;
    this.group.position.copy(b.position); this.group.quaternion.copy(b.quaternion);
  }
}
