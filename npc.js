// npc.js — pedestrians walking sidewalks + traffic cars driving the road grid (physics-light, safe to run over the player logic)
import { THREE, CANNON, G, GROUP, PM, Builder, mergeParts, MAT, addOutline, rand, pick, randi } from 'app/core';
import { makeCharacter, animateCharacter } from 'app/character';
import { carParts, CAR_TYPES, carHeight, ROADS, CAR_COLORS } from 'app/city';
import { toast } from 'app/hud';
import { sfx } from 'app/sound';
import { callPolice } from 'app/police';

const WALK_LINES = ROADS.flatMap(r => [r - 3.5, r + 3.5]);   // sidewalk centre lines (just beside the roads)

export class Pedestrian {
  constructor() {
    this.char = makeCharacter();
    this.g = this.char.root; G.scene.add(this.g);
    const horizontal = Math.random() < 0.5, line = pick(WALK_LINES);
    this.horizontal = horizontal; this.line = line;
    this.t = rand(-180, 180); this.dir = Math.random() < 0.5 ? 1 : -1; this.speed = rand(1.1, 1.8);
    this.scared = 0; this.cx = 0; this.cz = 0; this.vx = 0; this.vz = 0; this.turnT = rand(5, 18);
    const b = this.body = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC, collisionFilterGroup: GROUP.NPC, collisionFilterMask: GROUP.PLAYER | GROUP.ITEM });
    b.addShape(new CANNON.Sphere(0.4), new CANNON.Vec3(0, 0.5, 0)); b.addShape(new CANNON.Sphere(0.4), new CANNON.Vec3(0, 1.2, 0));
    b.userData = { npc: this }; G.world.addBody(b);
    this.place();
  }
  place() {
    this.x = this.horizontal ? this.t : this.line; this.z = this.horizontal ? this.line : this.t;
  }
  puppet(x, z, yaw, speed, scared, dt, near) {
    this.x = x; this.z = z; this.g.visible = near;
    this.g.position.set(x, 0, z); this.g.rotation.y = yaw; this.body.position.set(x, 0, z);
    if (near) animateCharacter(this.char, dt, { speed, armsUp: scared > 0 });
  }
  update(dt, player) {
    const pp = player.pos();
    const d = Math.hypot(pp.x - this.x, pp.z - this.z);
    this.g.visible = d < 85;
    // reaction: people see a thief carrying loot nearby, a crashed item, or the alarm → they get scared; bystanders call police
    const seesLoot = player.held && d < 9 && !G.indoorZones.find(z => pp.x > z.x1 && pp.x < z.x2 && pp.z > z.z1 && pp.z < z.z2);
    if (seesLoot && this.scared <= 0 && !(G.disguised && Math.random() < 0.85)) { this.scared = 5; callPolice('أحد المارة رآك تسرق'); if (Math.random() < 0.5) { G.suspicion = Math.min(100, G.suspicion + 6); toast('أحد المارة رآك تحمل غرضًا مسروقًا!', '#ff8fa3'); sfx.scream(); } }
    if (G.alarm && d < 25 && this.scared <= 0) { this.scared = 6; callPolice('الناس سمعوا الإنذار'); }
    this.scared = Math.max(0, this.scared - dt);
    let vx, vz, speed;
    if (this.scared > 0) {
      const ax = this.x - pp.x, az = this.z - pp.z, l = Math.hypot(ax, az) || 1;
      vx = ax / l * 4.2; vz = az / l * 4.2; speed = 4.2;
      this.x += vx * dt; this.z += vz * dt;
      // stay on the map
      this.x = THREE.MathUtils.clamp(this.x, -200, 200); this.z = THREE.MathUtils.clamp(this.z, -200, 200);
    } else {
      this.t += this.dir * this.speed * dt;
      if (Math.abs(this.t) > 190) this.dir *= -1;
      this.turnT -= dt; if (this.turnT <= 0) { this.turnT = rand(6, 20); if (Math.random() < 0.4) { this.horizontal = !this.horizontal; this.line = pick(WALK_LINES); this.t = this.horizontal ? this.x : this.z; } }
      const ox = this.x, oz = this.z; this.place(); vx = (this.x - ox) / dt; vz = (this.z - oz) / dt; speed = this.speed;
      // snap onto new line smoothly
    }
    this.g.position.set(this.x, 0, this.z);
    if (Math.abs(vx) + Math.abs(vz) > 0.1) this.g.rotation.y = Math.atan2(vx, vz);
    this.body.position.set(this.x, 0, this.z); this.body.velocity.set(vx, 0, vz);
    if (d < 60) animateCharacter(this.char, dt, { speed, armsUp: this.scared > 0 });
  }
}

export class TrafficCar {
  constructor() {
    const type = pick(['sedan', 'hatch', 'suv', 'sports', 'van']);
    this.type = type; const d = CAR_TYPES[type]; this.d = d;
    const parts = carParts(type, pick(CAR_COLORS));
    const solid = parts.map(([g, c, m]) => [g, c, m]);
    this.g = new THREE.Group();
    const mesh = new THREE.Mesh(mergeParts(solid), MAT.solid); mesh.castShadow = true;
    this.g.add(mesh); G.scene.add(this.g);
    this.axis = Math.random() < 0.5 ? 'x' : 'z';
    this.lane = pick(ROADS) + pick([-3, 3]); this.dir = this.lane - 0 < 0 ? 1 : -1;
    // right-hand traffic: lane offset sign decides direction
    const off = this.lane - ROADS.find(r => Math.abs(this.lane - r) < 4);
    this.dir = (this.axis === 'x') ? (off > 0 ? -1 : 1) : (off > 0 ? 1 : -1);
    this.p = rand(-190, 190); this.speed = 0; this.maxSpeed = rand(7, 12); this.crash = 0; this.honkT = 0;
    const b = this.body = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC, collisionFilterGroup: GROUP.CAR, collisionFilterMask: GROUP.PLAYER | GROUP.ITEM, material: PM.car });
    b.addShape(new CANNON.Box(new CANNON.Vec3(d.W / 2, 0.7, d.L / 2)), new CANNON.Vec3(0, 0.8, 0));
    b.userData = { traffic: this }; G.world.addBody(b);
    this.updatePose(0);
  }
  updatePose() {
    const x = this.axis === 'x' ? this.p : this.lane, z = this.axis === 'x' ? this.lane : this.p;
    const ry = this.axis === 'x' ? (this.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (this.dir > 0 ? 0 : Math.PI);
    this.x = x; this.z = z; this.ry = ry;
    this.g.position.set(x, 0, z); this.g.rotation.y = ry;
    this.body.position.set(x, 0, z); this.body.quaternion.setFromEuler(0, ry, 0);
  }
  puppet(x, z, ry) { this.x = x; this.z = z; this.ry = ry; this.g.position.set(x, 0, z); this.g.rotation.y = ry; this.body.position.set(x, 0, z); this.body.quaternion.setFromEuler(0, ry, 0); }
  update(dt, player, others) {
    // obstacle ahead? brake for the player, trucks, items, other cars
    let want = this.maxSpeed;
    const fx = this.axis === 'x' ? this.dir : 0, fz = this.axis === 'z' ? this.dir : 0;
    const check = (x, z, r = 1.4) => {
      const rx = x - this.x, rz = z - this.z, a = rx * fx + rz * fz, l = Math.abs(rx * fz - rz * fx);
      return a > 0 && a < 12 + this.speed && l < r ? a : null;
    };
    const targets = [];
    const pp = player.vehicle ? player.vehicle.body.position : player.pos();
    targets.push([pp.x, pp.z, player.vehicle ? 1.8 : 1.0]);
    for (const it of G.items) if (it.def.mass > 15 && !it.held) targets.push([it.body.position.x, it.body.position.z, 1.1]);
    for (const o of others) if (o !== this) targets.push([o.x, o.z, 1.9]);
    for (const rp of G.remote) { const q = rp.pos(); targets.push([q.x, q.z, 1.0]); }
    for (const v of G.vehicles) targets.push([v.body.position.x, v.body.position.z, 2.0]);
    for (const [x, z, r] of targets) { const a = check(x, z, r); if (a != null) { want = Math.min(want, Math.max(0, (a - 4.5) * 1.2)); if (a < 7 && this.honkT <= 0 && Math.hypot(x - pp.x, z - pp.z) < 30) { this.honkT = 3; if (Math.hypot(pp.x - this.x, pp.z - this.z) < 40) sfx.horn(); } } }
    this.honkT -= dt;
    this.speed += (want - this.speed) * Math.min(1, dt * 2.5);
    this.p += this.dir * this.speed * dt;
    if (Math.abs(this.p) > 195) { this.p = -Math.sign(this.p) * 195; }
    this.updatePose();
    this.body.velocity.set(fx * this.speed, 0, fz * this.speed);
  }
}
