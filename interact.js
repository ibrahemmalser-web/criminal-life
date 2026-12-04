// interact.js — doors, windows, drawers, cabinets, hidden things; the "E" interaction system
import { THREE, CANNON, G, GROUP, PM, toon, addOutline, lerp } from 'app/core';
import { spawnItem, rollLoot } from 'app/items';
import { sfx } from 'app/sound';
import { toast, showPrompt } from 'app/hud';

// interactable: { pos(): Vector3, r, label(): string, enabled(): bool, hold: seconds, use() }
export function addInteract(o) { o.id = G.interactables.length; o.r = o.r || 1.8; o.hold = o.hold || 0; o.enabled = o.enabled || (() => true); G.interactables.push(o); return o; }

let current = null, holdT = 0;
const _v = new THREE.Vector3();
export function updateInteract(dt, input, player) {
  // choose the closest enabled interactable in front of the player
  let best = null, bestD = 1e9;
  if (!player.down) {
    const p = player.pos(), f = player.forward();
    for (const it of G.interactables) {
      if (it.zone && (Math.abs(it.zone.x - p.x) > it.zone.r || Math.abs(it.zone.z - p.z) > it.zone.r)) continue;
      if (!it.enabled()) continue;
      const q = it.pos();
      _v.set(q.x - p.x, 0, q.z - p.z);
      const dy = Math.abs(q.y - (p.y + 0.9));
      const d = _v.length();
      if (d > it.r || dy > 2.2) continue;
      const facing = d < 0.6 ? 1 : _v.normalize().dot(f);
      if (facing < -0.1) continue;
      const score = d - facing * 0.6;
      if (score < bestD) { bestD = score; best = it; }
    }
  }
  if (player.vehicle) best = player.vehicle.exitInteract;
  if (best !== current) { current = best; holdT = 0; }
  if (!current) { showPrompt(null); return; }
  const label = current.label();
  const key = G.isMobile ? 'زر التفاعل:' : '[E]';
  if (current.hold > 0) {
    if (input.interactHeld) {
      holdT += dt;
      showPrompt(`${label}…`, holdT / current.hold);
      if (holdT >= current.hold) { holdT = 0; G.net.use(current); }
    } else { holdT = Math.max(0, holdT - dt * 2); showPrompt(`${key} اضغط مطوّلًا: ${label}`, holdT > 0 ? holdT / current.hold : -1); }
  } else {
    showPrompt(`${key} ${label}`);
    if (input.interactPressed) G.net.use(current);
  }
}

// ---------- hinged door (kinematic physics body that swings) ----------
// hinge at (hx,hz), door extends along +X (dir=1) or -X (dir=-1) when closed, rotated by baseRot
export function makeDoor({ parent = null, hx, hy = 0.15, hz, width = 1.0, height = 2.15, thick = 0.08, baseRot = 0, openDir = 1, color = 0x8d4a2b, glass = false, locked = 0, label = 'الباب' }) {
  const g = new THREE.Group();
  const mat = glass ? new THREE.MeshPhongMaterial({ color: 0xbfe9ff, transparent: true, opacity: 0.35, shininess: 120 }) : toon(color);
  const panel = new THREE.Mesh(new THREE.BoxGeometry(width, height, thick), mat);
  panel.position.set(width / 2, height / 2, 0); panel.castShadow = !glass; panel.receiveShadow = true;
  if (!glass) addOutline(panel, 1.02);
  g.add(panel);
  if (glass) { const fr = new THREE.Mesh(new THREE.BoxGeometry(width, 0.08, thick + 0.02), toon(0xc9a227)); fr.position.set(width / 2, 0.04, 0); g.add(fr); const fr2 = fr.clone(); fr2.position.y = height - 0.04; g.add(fr2); }
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), toon(0xffd54f));
  knob.position.set(width - 0.12, 1.0, thick / 2 + 0.04); g.add(knob);
  const k2 = knob.clone(); k2.position.z = -thick / 2 - 0.04; g.add(k2);
  g.position.set(hx, hy, hz); g.rotation.y = baseRot;
  (parent || G.scene).add(g);
  const body = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC, collisionFilterGroup: GROUP.STATIC, material: PM.ground });
  body.addShape(new CANNON.Box(new CANNON.Vec3(width / 2, height / 2, thick / 2)));
  G.world.addBody(body);
  const door = { g, body, angle: 0, target: 0, open: false, locked, width, height, hx, hy, hz, baseRot };
  const sync = () => {
    const a = baseRot + door.angle;
    g.rotation.y = a;
    // centre of the panel relative to hinge, rotated
    const cx = Math.cos(a) * width / 2, cz = -Math.sin(a) * width / 2;
    body.position.set(hx + cx, hy + height / 2, hz + cz);
    body.quaternion.setFromEuler(0, a, 0);
  };
  sync();
  door.update = dt => { if (Math.abs(door.angle - door.target) > 0.001) { door.angle = lerp(door.angle, door.target, Math.min(1, dt * 6)); sync(); } };
  door.toggle = () => { door.open = !door.open; door.target = door.open ? openDir * Math.PI * 0.55 : 0; sfx.door(); };
  addInteract({
    pos: () => new THREE.Vector3(hx + Math.cos(baseRot) * width / 2, hy + 1.0, hz - Math.sin(baseRot) * width / 2),
    r: 1.9,
    label: () => door.locked ? `اكسر قفل ${label}` : (door.open ? `أغلق ${label}` : `افتح ${label}`),
    hold: 0,
    use: () => { if (door.locked) return; door.toggle(); },
  });
  if (locked) {
    // separate hold interaction for lock-picking
    addInteract({
      pos: () => new THREE.Vector3(hx + Math.cos(baseRot) * width * 0.8, hy + 1.0, hz - Math.sin(baseRot) * width * 0.8),
      r: 1.9, hold: locked, enabled: () => door.locked,
      label: () => `فك قفل ${label}`,
      use: () => { door.locked = false; sfx.click(); toast('انفتح القفل'); G.suspicion = Math.min(100, G.suspicion + 3); },
    });
  }
  doors.push(door);
  return door;
}
export const doors = [];

// ---------- window that slides up (removes its glass collider) ----------
export function makeWindow({ parent = null, x, y, z, w, h, axis = 'z' }) {
  const geo = axis === 'z' ? new THREE.BoxGeometry(w, h, 0.05) : new THREE.BoxGeometry(0.05, h, w);
  const glass = new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ color: 0xbfe9ff, transparent: true, opacity: 0.35, shininess: 120, depthWrite: false }));
  glass.position.set(x, y, z); glass.renderOrder = 2; (parent || G.scene).add(glass);
  const frameMat = toon(0xffffff);
  const fr = new THREE.Mesh(axis === 'z' ? new THREE.BoxGeometry(w, 0.06, 0.07) : new THREE.BoxGeometry(0.07, 0.06, w), frameMat);
  fr.position.set(x, y + h / 2, z); (parent || G.scene).add(fr);
  const body = new CANNON.Body({ mass: 0, collisionFilterGroup: GROUP.STATIC });
  body.addShape(new CANNON.Box(axis === 'z' ? new CANNON.Vec3(w / 2, h / 2, 0.05) : new CANNON.Vec3(0.05, h / 2, w / 2)));
  body.position.set(x, y, z); G.world.addBody(body);
  const win = { open: false, t: 0 };
  addInteract({
    pos: () => new THREE.Vector3(x, y, z), r: 1.7,
    label: () => win.open ? 'أغلق النافذة' : 'افتح النافذة',
    use: () => {
      win.open = !win.open; sfx.click();
      if (win.open) G.world.removeBody(body); else G.world.addBody(body);
    },
  });
  win.update = dt => { win.t = lerp(win.t, win.open ? 1 : 0, Math.min(1, dt * 5)); glass.position.y = y + win.t * (h * 0.85); fr.position.y = y + h / 2 + win.t * (h * 0.85); };
  windows.push(win);
  return win;
}
export const windows = [];

// ---------- drawers / cabinets / wardrobes you can search ----------
// mesh: the moving front part (already in scene), slide: Vector3 offset when open, loot: table [[type,prob],...], n tries
export function makeContainer({ front, slide = null, rotate = null, at, label = 'الدرج', loot = [], tries = 1, home = null }) {
  const c = { open: false, searched: false, t: 0, base: front.position.clone(), baseRot: front.rotation.y };
  addInteract({
    pos: () => at, r: 1.6,
    label: () => c.open ? `أغلق ${label}` : (c.searched ? `افتح ${label}` : `فتّش ${label}`),
    use: () => {
      c.open = !c.open; sfx.door();
      if (c.open && !c.searched) {
        c.searched = true;
        if (G.replaying) return;       // a guest replays the opening only; the host sends the loot
        const found = [];
        for (let i = 0; i < tries; i++) {
          const type = rollLoot(loot);
          if (type) {
            const it = spawnItem(type, at.x + (Math.random() - 0.5) * 0.3, at.y + 0.35 + i * 0.12, at.z + (Math.random() - 0.5) * 0.3, { home });
            found.push(it.def.name);
          }
        }
        const msg = found.length ? `وجدت: ${found.join('، ')}` : 'لا شيء هنا…', col = found.length ? '#ffe082' : '#c9c2e0';
        if (G.net.toastAll) G.net.toastAll(msg, col); else toast(msg, col);
        if (found.length) sfx.coin();
      }
    },
  });
  c.update = dt => {
    c.t = lerp(c.t, c.open ? 1 : 0, Math.min(1, dt * 7));
    if (slide) front.position.copy(c.base).addScaledVector(slide, c.t);
    if (rotate) front.rotation.y = c.baseRot + rotate * c.t;
  };
  containers.push(c);
  return c;
}
export const containers = [];

export function updateDoors(dt) {
  for (const d of doors) d.update(dt);
  for (const w of windows) w.update(dt);
  for (const c of containers) c.update(dt);
}
