// net.js — cooperative play over WebRTC (PeerJS). Host-authoritative:
//  * the host simulates items, truck, pedestrians, traffic and residents and streams snapshots (12 Hz)
//  * guests simulate only their own character, send their state + requests (grab, use, drive) to the host
//  * the room code is the PeerJS id suffix: friends type it and connect to the host directly
import { THREE, CANNON, G, GROUP, PM } from 'app/core';
import { makeCharacter, animateCharacter, disposeCharacter, OUTFITS } from 'app/character';
import { spawnItem, removeItem, makeRemoteItem, unhang, shatter } from 'app/items';
import { doors } from 'app/interact';
import { residents } from 'app/residents';
import { getSky, setSky } from 'app/sky';
import { input } from 'app/controls';
import { toast } from 'app/hud';
import { puppetCops, copState, carState, localArrest } from 'app/police';
import { sfx } from 'app/sound';

const HALF = 0.75, MAX_PLAYERS = 4, SNAP_HZ = 12, ST_HZ = 15;
const PEER_URLS = [
  ...(window.__PEER_LOCAL ? [window.__PEER_LOCAL] : []),
  'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js',
  'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/peerjs/1.5.4/peerjs.min.js',
];
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

const S = {
  role: 'solo', peer: null, code: '', myId: 'h', name: 'لاعب', ctx: null, ui: {},
  conns: new Map(),          // host: id -> connection
  names: new Map(),          // id -> name
  avatars: new Map(),        // id -> Avatar
  hostConn: null, started: false, nextId: 1, snapT: 0, stT: 0, seq: 0,
  heldIds: new Set(),
  tgt: { peds: [], cars: [], res: [] },
};
const r3 = v => Math.round(v * 1000) / 1000, r2 = v => Math.round(v * 100) / 100;
// personal suspicion of every player (the police only hunt real suspects; everybody sees their own value)
function heatMap() { const o = { h: Math.round((G.player.heat || 0) * 10) / 10 }; for (const [id, av] of S.avatars) o[id] = Math.round((av.heat || 0) * 10) / 10; return o; }
const $ = id => document.getElementById(id);

// ------------------------------------------------------------------ loading PeerJS
function loadPeer() {
  return new Promise((res, rej) => {
    if (window.Peer) return res();
    let i = 0;
    const next = () => {
      if (i >= PEER_URLS.length) return rej(new Error('peerjs'));
      const s = document.createElement('script'); s.src = PEER_URLS[i++];
      s.onload = () => (window.Peer ? res() : next()); s.onerror = next; document.head.appendChild(s);
    };
    next();
  });
}
const peerErr = e => {
  const t = e && e.type;
  if (t === 'peer-unavailable') return 'الرمز غير صحيح أو الغرفة غير موجودة';
  if (t === 'network' || t === 'server-error' || t === 'socket-error' || t === 'socket-closed') return 'تعذّر الاتصال بخادم الربط. تأكد من الإنترنت';
  if (t === 'webrtc') return 'فشل الاتصال المباشر بين الجهازين (قد تمنعه الشبكة)';
  return 'خطأ في الاتصال' + (t ? ` (${t})` : '');
};

// ------------------------------------------------------------------ avatar of another player
let tagTex = new Map();
function nameTag(name) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const x = c.getContext('2d'); x.font = 'bold 34px Cairo, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.lineWidth = 8; x.strokeStyle = 'rgba(0,0,0,.7)'; x.strokeText(name, 128, 34); x.fillStyle = '#ffe9b8'; x.fillText(name, 128, 34);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false }));
  sp.scale.set(1.6, 0.4, 1); sp.renderOrder = 10; return sp;
}
const _q = new THREE.Quaternion(), _e = new THREE.Vector3(0, 1, 0);

class Avatar {
  constructor(id, name, conn = null) {
    this.remoteId = id; this.name = name; this.conn = conn;
    this.outfit = 'thief';
    this.char = makeCharacter(Object.assign({ skin: 0xffdcc0 }, OUTFITS[0].spec));
    this.g = new THREE.Group(); this.char.root.position.y = -HALF; this.g.add(this.char.root);
    this.tag = nameTag(name); this.tag.position.y = 1.2; this.g.add(this.tag);
    G.scene.add(this.g);
    const b = this.body = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC, material: PM.player, collisionFilterGroup: GROUP.PLAYER, collisionFilterMask: GROUP.ITEM | GROUP.PLAYER });
    b.addShape(new CANNON.Sphere(0.38), new CANNON.Vec3(0, -0.37, 0)); b.addShape(new CANNON.Sphere(0.38), new CANNON.Vec3(0, 0.37, 0));
    b.userData = { player: this }; G.world.addBody(b);
    this.cur = new THREE.Vector3(0, HALF + 0.2, 0); this.tp = this.cur.clone();
    this.yaw = 0; this.speed = 0; this.mode = null; this.wob = 0; this.down = false; this.dq = null; this.vehicle = null; this.driving = false;
    this.held = null; this.constraint = null; this.handBody = null; this.ry = 0; this.slipT = 0; this._p = new THREE.Vector3();
    G.remote.push(this);
  }
  pos() { return this._p.set(this.cur.x, this.cur.y - HALF, this.cur.z); }
  speedH() { return this.speed; }
  setState(st) {
    this.tp.set(st.p[0], st.p[1], st.p[2]); this.yaw = st.y; this.down = !!st.dn; this.dq = st.q || null;
    this.speed = st.s || 0; this.mode = st.md || null; this.wob = st.w || 0; this.driving = !!st.v;
    if (st.o && st.o !== this.outfit) this.applyOutfit(st.o);
    if (S.role === 'host' && st.vi && G.truck && G.truck.driver === this) G.truck.driverInput = { move: { x: st.vi[0], y: st.vi[1] }, jump: !!st.vi[2] };
  }
  applyOutfit(id) {
    const o = OUTFITS.find(x => x.id === id); if (!o) return;
    this.g.remove(this.char.root); disposeCharacter(this.char);
    this.char = makeCharacter(Object.assign({ skin: 0xffdcc0 }, o.spec)); this.char.root.position.y = -HALF; this.g.add(this.char.root);
    this.outfit = id;
  }
  update(dt) {
    const k = Math.min(1, dt * 14), old = this.body.position;
    if (this.cur.distanceTo(this.tp) > 6) this.cur.copy(this.tp); else this.cur.lerp(this.tp, k);
    const vx = (this.cur.x - old.x) / Math.max(dt, 0.001), vz = (this.cur.z - old.z) / Math.max(dt, 0.001);
    this.body.position.set(this.cur.x, this.cur.y, this.cur.z); this.body.velocity.set(vx, 0, vz);
    this.body.collisionFilterMask = this.driving ? 0 : (GROUP.ITEM | GROUP.PLAYER);
    this.g.visible = !this.driving; this.g.position.copy(this.cur);
    if (this.down && this.dq) this.g.quaternion.set(this.dq[0], this.dq[1], this.dq[2], this.dq[3]);
    else this.g.quaternion.setFromAxisAngle(_e, this.yaw);
    animateCharacter(this.char, dt, { speed: this.down ? 0 : this.speed, grab: this.mode === 'drag' ? 1 : 0, carry: this.mode === 'carry' ? 1 : 0, wobble: this.down ? 0 : this.wob, down: this.down });
    if (S.role === 'host') this.tickHold(dt);
  }
  // ----- host only: this player's grip on an item -----
  send(m) { if (this.conn && this.conn.open) this.conn.send(m); }
  hold(msg) {
    const it = G.itemById.get(msg.id);
    if (!it || it.broken || it.held) { this.send({ t: 'drop' }); return; }
    if (this.held) this.release('nosend');
    if (it.hung) unhang(it);
    const b = it.body; this.mode = msg.mode; this.pivot = new CANNON.Vec3(msg.pv[0], msg.pv[1], msg.pv[2]);
    if (!this.handBody) { this.handBody = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC, collisionFilterGroup: 0, collisionFilterMask: 0 }); G.world.addBody(this.handBody); }
    const w = b.pointToWorldFrame(this.pivot, new CANNON.Vec3()); this.handBody.position.copy(w);
    if (msg.mode === 'carry') { b.collisionFilterMask &= ~GROUP.PLAYER; b.angularDamping = 0.9; } else b.angularDamping = 0.5;
    this.constraint = new CANNON.PointToPointConstraint(b, this.pivot, this.handBody, new CANNON.Vec3(0, 0, 0), msg.mode === 'carry' ? 2600 : 1800);
    G.world.addConstraint(this.constraint); b.wakeUp();
    it.held = 1; it.holder = this; this.held = it; if (it.home) it.stolen = true; this.slipT = 0; this.ry = this.yaw;
  }
  tickHold(dt) {
    const it = this.held; if (!it) return;
    const hb = it.body;
    if (this.mode === 'carry') {
      const tq = new CANNON.Quaternion(); tq.setFromEuler(0, this.ry, 0);
      const q = hb.quaternion, qi = new CANNON.Quaternion(-q.x, -q.y, -q.z, q.w);
      const e = tq.mult(qi); if (e.w < 0) { e.x = -e.x; e.y = -e.y; e.z = -e.z; e.w = -e.w; }
      const ang = 2 * Math.acos(Math.min(1, e.w)), s = Math.sqrt(1 - e.w * e.w);
      if (s > 1e-4) { const g = Math.min(12, ang * 10) / s; hb.angularVelocity.set(e.x * g, e.y * g, e.z * g); } else hb.angularVelocity.set(0, 0, 0);
    }
    const wp = hb.pointToWorldFrame(this.pivot, new CANNON.Vec3());
    const d = wp.distanceTo(this.handBody.position);
    this.slipT = d > (this.mode === 'carry' ? 2.3 : 2.7) ? this.slipT + dt : 0;
    if (this.slipT > 0.5) { this.release(); this.send({ t: 'toast', m: 'انفلت الغرض من يدك! (علِق بشيء)', c: '#ffe9b8' }); }
  }
  release(flag) {
    const it = this.held; if (!it) return;
    if (this.constraint) G.world.removeConstraint(this.constraint);
    it.body.collisionFilterMask |= GROUP.PLAYER; it.body.angularDamping = 0.15;
    it.held = 0; it.holder = null; this.held = null; this.constraint = null;
    if (flag !== 'nosend') this.send({ t: 'drop' });
  }
  dispose() {
    this.release('nosend');
    if (this.handBody) G.world.removeBody(this.handBody);
    G.world.removeBody(this.body); G.scene.remove(this.g); disposeCharacter(this.char);
    const i = G.remote.indexOf(this); if (i >= 0) G.remote.splice(i, 1);
  }
}

// ------------------------------------------------------------------ helpers
const list = () => [...S.names.entries()].map(([id, name]) => ({ id, name }));
function badge() {
  const el = $('netBadge'); if (!el) return;
  if (S.role === 'solo' || !S.started) { el.style.display = 'none'; return; }
  el.style.display = 'block'; el.textContent = `غرفة ${S.code} · ${S.names.size} لاعبين`;
}
function bcast(m) { for (const c of S.conns.values()) if (c.open) c.send(m); }
function avatarFor(id) {
  if (id === S.myId) return null;
  let a = S.avatars.get(id);
  if (!a) { a = new Avatar(id, S.names.get(id) || 'لاعب'); S.avatars.set(id, a); }
  return a;
}
function itemRow(it) {
  const b = it.body, p = b.position, q = b.quaternion;
  return [it.id, it.type, it.baseValue, r3(p.x), r3(p.y), r3(p.z), r3(q.x), r3(q.y), r3(q.z), r3(q.w), it.hung ? 1 : 0, Math.round(it.health)];
}
function ownState() {
  const P = G.player, b = P.body;
  const st = { p: [r3(b.position.x), r3(b.position.y), r3(b.position.z)], y: r3(P.yaw), dn: P.down ? 1 : 0, v: P.vehicle ? 1 : 0, o: P.outfitId, md: P.mode, s: r2(P.speedH()), w: r2((100 - P.balance) / 100) };
  if (P.down) { const q = P.g.quaternion; st.q = [r3(q.x), r3(q.y), r3(q.z), r3(q.w)]; }
  return st;
}
const breakColor = it => it.type === 'vase' ? 0x2a6fdb : it.type === 'tv' ? 0x222233 : it.type === 'sculpture' ? 0xf5f5f5 : 0xbfe9ff;

// ------------------------------------------------------------------ hooks installed into G.net
function installHooks(role) {
  const N = G.net; N.role = role;
  if (role === 'host') {
    N.use = it => { it.use(); if (!it.local) bcast({ t: 'use', id: it.id }); };
    N.toastAll = (m, c) => { toast(m, c); bcast({ t: 'toast', m, c }); };
    N.send = () => {};
    N.onSpawn = it => { const r = itemRow(it); bcast({ t: 'spawn', r, ry: it.rot, art: it.artSeed, home: typeof it.home === 'string' ? it.home : null }); };
    N.onBreak = it => bcast({ t: 'brk', id: it.id });
    N.onRemove = ids => bcast({ t: 'rm', ids });
    N.arrest = id => { const c = S.conns.get(id); if (c && c.open) c.send({ t: 'arrest' }); };
    N.knock = (id, dx, dz, cause) => { const c = S.conns.get(id); if (c && c.open) c.send({ t: 'knock', dx, dz, cause }); };
    N.vehEnter = tk => { if (!tk.driver) tk.enter(G.player); };
    N.vehExit = tk => { if (tk.driver === G.player) tk.exit(G.player); };
  } else {
    N.use = it => { if (it.local) it.use(); else S.hostConn.send({ t: 'use', id: it.id }); };
    N.toastAll = null;
    N.send = m => { if (S.hostConn && S.hostConn.open) S.hostConn.send(m); };
    N.onSpawn = () => {}; N.onBreak = () => {}; N.onRemove = () => {}; N.knock = () => {}; N.arrest = () => {};
    N.vehEnter = () => N.send({ t: 'venter' });
    N.vehExit = () => N.send({ t: 'vexit' });
  }
}
// solo: no-ops for the hooks that exist only because of co-op
G.net.knock = () => {}; G.net.arrest = () => {}; G.net.vehEnter = tk => { if (!tk.driver) tk.enter(G.player); }; G.net.vehExit = tk => { if (tk.driver === G.player) tk.exit(G.player); };

// ------------------------------------------------------------------ HOST
export async function createRoom(name, ui) {
  S.ui = ui; S.name = name || 'المضيف'; S.role = 'host-lobby';
  try { await loadPeer(); } catch (e) { ui.error('تعذّر تحميل مكتبة الاتصال (PeerJS). تأكد من الإنترنت وأنك تفتح ملف HTML المستقل'); return false; }
  for (let attempt = 0; attempt < 6; attempt++) {
    let code = ''; for (let i = 0; i < 5; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    const ok = await new Promise(res => {
      const peer = new window.Peer('criminallife-' + code, { debug: 0 });
      const to = setTimeout(() => { try { peer.destroy(); } catch (e) {} res('timeout'); }, 12000);
      peer.on('open', () => { clearTimeout(to); S.peer = peer; res('ok'); });
      peer.on('error', e => { clearTimeout(to); try { peer.destroy(); } catch (x) {} res(e && e.type === 'unavailable-id' ? 'retry' : e); });
    });
    if (ok === 'ok') {
      S.code = code; S.myId = 'h'; S.names.clear(); S.names.set('h', S.name);
      S.peer.on('connection', onGuestConnection);
      S.peer.on('error', e => ui.error(peerErr(e)));
      S.peer.on('disconnected', () => { try { S.peer.reconnect(); } catch (e) {} });
      ui.players(list()); ui.code(code);
      return true;
    }
    if (ok === 'timeout') { ui.error('تعذّر الاتصال بخادم الربط. تأكد من الإنترنت'); return false; }
    if (ok !== 'retry') { ui.error(peerErr(ok)); return false; }
  }
  ui.error('تعذّر إنشاء غرفة، حاول مرة أخرى'); return false;
}
function onGuestConnection(conn) {
  conn.on('data', msg => onHostData(conn, msg));
  conn.on('close', () => onGuestGone(conn));
  conn.on('error', () => onGuestGone(conn));
}
function onGuestGone(conn) {
  const id = conn._cid; if (!id || !S.conns.has(id)) return;
  S.conns.delete(id);
  const nm = S.names.get(id); S.names.delete(id);
  const a = S.avatars.get(id);
  if (a) { if (G.truck && G.truck.driver === a) { G.truck.exit(a); } a.dispose(); S.avatars.delete(id); }
  if (S.started) { G.net.toastAll(`${nm || 'لاعب'} غادر اللعبة`, '#c9c2e0'); badge(); } else { bcast({ t: 'lobby', players: list() }); S.ui.players(list()); }
}
// everything a guest triggers runs on the host with G.actor = that guest, so suspicion/heat is charged to the right person
function onHostData(conn, m) {
  try { G.actor = (conn._cid && S.avatars.get(conn._cid)) || null; onHostData0(conn, m); } finally { G.actor = null; }
}
function onHostData0(conn, m) {
  if (!m || typeof m !== 'object') return;
  const id = conn._cid;
  switch (m.t) {
    case 'hi': {
      if (S.started || S.conns.size + 1 >= MAX_PLAYERS) { conn.send({ t: 'full', started: S.started }); setTimeout(() => conn.close(), 300); return; }
      const nid = 'g' + (S.nextId++); conn._cid = nid; S.conns.set(nid, conn);
      S.names.set(nid, String(m.name || 'لاعب').slice(0, 12));
      conn.send({ t: 'wel', id: nid, code: S.code, players: list() });
      bcast({ t: 'lobby', players: list() }); S.ui.players(list());
      break;
    }
    case 'st': { const a = S.avatars.get(id); if (a) a.setState(m); break; }
    case 'hand': { const a = S.avatars.get(id); if (a && a.handBody) { a.handBody.position.set(m.x, m.y, m.z); a.ry = m.ry; } break; }
    case 'grab': { const a = S.avatars.get(id); if (a) a.hold(m); break; }
    case 'rel': { const a = S.avatars.get(id); if (a) a.release('nosend'); break; }
    case 'throw': {
      const a = S.avatars.get(id); if (!a || !a.held || a.held.id !== m.id) break;
      const it = a.held; a.release('nosend'); it.body.velocity.set(m.v[0], m.v[1], m.v[2]);
      it.body.angularVelocity.set(Math.random() * 6 - 3, Math.random() * 6 - 3, Math.random() * 6 - 3); break;
    }
    case 'use': {
      const it = G.interactables[m.id]; if (!it || it.local) break;
      let ok = true; try { ok = it.enabled(); } catch (e) {}
      if (!ok) break;
      it.use(); bcast({ t: 'use', id: it.id }); break;
    }
    case 'noise': G.noises.push({ x: m.x, z: m.z, r: Math.min(60, m.r) }); break;
    case 'venter': {
      const a = S.avatars.get(id), tk = G.truck; if (!a || !tk || tk.driver) { conn.send({ t: 'vok', ok: 0 }); break; }
      const dd = Math.hypot(a.cur.x - tk.body.position.x, a.cur.z - tk.body.position.z);
      if (dd > 8) { conn.send({ t: 'vok', ok: 0 }); break; }
      a.release(); tk.enter(a); tk.driverInput = { move: { x: 0, y: 0 } }; a.driving = true; conn.send({ t: 'vok', ok: 1 }); sfx.door(); break;
    }
    case 'vexit': {
      const a = S.avatars.get(id), tk = G.truck; if (!a || !tk || tk.driver !== a) break;
      const p = tk.exit(a); a.driving = false; conn.send({ t: 'vx', x: p.x, z: p.z }); break;
    }
  }
}
export function startRoomGame() {
  if (S.role !== 'host-lobby') return false;
  S.role = 'host'; S.started = true; installHooks('host'); G.truck = S.ctx.truck;
  // everyone who joined gets an avatar here
  for (const [id, name] of S.names) if (id !== 'h') S.avatars.set(id, new Avatar(id, name, S.conns.get(id)));
  const items = G.items.map(itemRow), dl = doors.map(d => (d.locked ? 1 : 0));
  let idx = 0;
  for (const [id, c] of S.conns) {
    idx++;
    c.send({ t: 'start', players: list(), code: S.code, items, dl, sky: getSky(), spawn: [-3 + 1.6 * idx, 19], tk: truckPose() });
    const a = S.avatars.get(id); a.cur.set(-3 + 1.6 * idx, HALF + 0.3, 19); a.tp.copy(a.cur);
  }
  badge();
  return true;
}
const truckPose = () => { const b = G.truck.body, p = b.position, q = b.quaternion; return [r3(p.x), r3(p.y), r3(p.z), r3(q.x), r3(q.y), r3(q.z), r3(q.w)]; };

function buildSnap() {
  const it = [];
  for (const x of G.items) {
    const b = x.body, sl = b.sleepState === CANNON.Body.SLEEPING, n = x._n, p = b.position, q = b.quaternion;
    if (sl && n && n.sl) continue;
    if (n && Math.abs(p.x - n.x) < 0.004 && Math.abs(p.y - n.y) < 0.004 && Math.abs(p.z - n.z) < 0.004 && Math.abs(q.x - n.qx) < 0.003 && Math.abs(q.y - n.qy) < 0.003 && Math.abs(q.z - n.qz) < 0.003) { if (sl) n.sl = 1; continue; }
    x._n = { x: p.x, y: p.y, z: p.z, qx: q.x, qy: q.y, qz: q.z, sl: sl ? 1 : 0 };
    it.push([x.id, r3(p.x), r3(p.y), r3(p.z), r3(q.x), r3(q.y), r3(q.z), r3(q.w)]);
  }
  const held = []; for (const x of G.items) if (x.held) held.push(x.id);
  const pl = [{ i: 'h', ...ownState() }];
  for (const [id, a] of S.avatars) pl.push({ i: id, p: [r3(a.tp.x), r3(a.tp.y), r3(a.tp.z)], y: r3(a.yaw), dn: a.down ? 1 : 0, v: a.driving ? 1 : 0, o: a.outfit, md: a.mode, s: a.speed, w: a.wob, q: a.dq });
  const tk = G.truck, drv = tk.driver ? (tk.driver === G.player ? 'h' : tk.driver.remoteId) : null;
  return {
    t: 'snap', k: ++S.seq, mo: G.money, pw: G.police && G.police.active ? 1 : 0, sky: getSky(), su: Math.round(G.suspicion * 10) / 10, hh: heatMap(), lv: Math.round(G.lostValue),
    it, h: held, pl, tk: truckPose(), drv,
    pd: G.npcs.map(p => [r2(p.x), r2(p.z), r2(p.g.rotation.y), r2(Math.hypot(p.vx || 0, p.vz || 0) || p.speed), p.scared > 0 ? 1 : 0]),
    cr: G.traffic.map(c => [r2(c.x), r2(c.z), r2(c.ry)]),
    cp: copState(), pc: carState(),
    rs: residents.map(r => (r.state === 'sleep' ? [0] : [1, r2(r.body.position.x), r2(r.body.position.y), r2(r.body.position.z), r2(r.g.rotation.y)])),
  };
}

// ------------------------------------------------------------------ GUEST
export async function joinRoom(code, name, ui) {
  S.ui = ui; S.name = name || 'لاعب'; S.code = code.toUpperCase().trim(); S.role = 'guest-lobby';
  try { await loadPeer(); } catch (e) { ui.error('تعذّر تحميل مكتبة الاتصال (PeerJS). تأكد من الإنترنت وأنك تفتح ملف HTML المستقل'); return false; }
  return new Promise(res => {
    const peer = new window.Peer({ debug: 0 }); S.peer = peer; let done = false;
    const fail = msg => { if (done) return; done = true; ui.error(msg); try { peer.destroy(); } catch (e) {} res(false); };
    peer.on('error', e => fail(peerErr(e)));
    peer.on('open', () => {
      const conn = peer.connect('criminallife-' + S.code, { reliable: true }); S.hostConn = conn;
      const to = setTimeout(() => fail('انتهت المهلة. قد تكون الشبكة تمنع الاتصال المباشر'), 15000);
      conn.on('open', () => { clearTimeout(to); conn.send({ t: 'hi', name: S.name }); });
      conn.on('data', m => { if (m && m.t === 'wel' && !done) { done = true; res(true); } onGuestData(m); });
      conn.on('close', onHostLost); conn.on('error', () => fail('فشل الاتصال بالمضيف'));
    });
  });
}
function onHostLost() {
  if (S.role === 'solo') return;
  toast('انقطع الاتصال بالمضيف', '#ff8fa3', 8000);
  const el = $('netBadge'); if (el) { el.style.display = 'block'; el.textContent = 'انقطع الاتصال بالمضيف'; el.style.color = '#ff8fa3'; }
  S.ui.lost && S.ui.lost();
}
function onGuestData(m) {
  if (!m || typeof m !== 'object') return;
  switch (m.t) {
    case 'full': S.ui.error(m.started ? 'اللعبة بدأت بالفعل في هذه الغرفة' : 'الغرفة ممتلئة'); break;
    case 'wel': S.myId = m.id; S.names.clear(); m.players.forEach(p => S.names.set(p.id, p.name)); S.ui.players(list()); break;
    case 'lobby': S.names.clear(); m.players.forEach(p => S.names.set(p.id, p.name)); S.ui.players(list()); break;
    case 'start': applyStart(m); break;
    case 'snap': if (S.started) applySnap(m); break;
    case 'use': { const it = G.interactables[m.id]; if (it) { G.replaying = true; try { it.use(); } catch (e) { console.warn(e); } G.replaying = false; } break; }
    case 'spawn': {
      const r = m.r; if (G.itemById.has(r[0])) break;
      const it = spawnItem(r[1], r[3], r[4], r[5], { id: r[0], ry: m.ry, artSeed: m.art, home: m.home, hung: !!r[10], fromNet: true });
      if (it) { it.baseValue = r[2]; setBodyPose(it, r); }
      break;
    }
    case 'brk': {
      const it = G.itemById.get(m.id); if (!it) break;
      if (G.player.held === it) G.player.release(true);
      const p = it.body.position; shatter(p.x, p.y, p.z, breakColor(it), 12, Math.min(0.3, Math.max(...it.def.size) * 0.4)); sfx.glass();
      it.broken = true; removeItem(it); break;
    }
    case 'toast': toast(m.m, m.c); break;
    case 'rm': for (const id of m.ids) { const it = G.itemById.get(id); if (!it) continue; if (G.player.held === it) G.player.release(true); removeItem(it); } break;
    case 'arrest': localArrest(); break;
    case 'drop': if (G.player.held) G.player.release(true); break;
    case 'knock': G.player.pending.push({ amount: 34, cause: m.cause, dir: new THREE.Vector3(m.dx, 0, m.dz) }); break;
    case 'vok': if (m.ok) { G.truck.driver = G.player; G.player.enterVehicle(G.truck); sfx.door(); toast('WASD للقيادة، مسافة = فرامل، E للنزول', '#ffe9b8'); } else toast('الشاحنة مشغولة', '#ffe9b8'); break;
    case 'vx': G.player.exitVehicle(m.x, m.z); G.truck.driver = null; sfx.engine(false); sfx.door(); break;
  }
}
function setBodyPose(it, r) {
  const b = it.body; b.position.set(r[3], r[4], r[5]); b.quaternion.set(r[6], r[7], r[8], r[9]);
  it.tp.set(r[3], r[4], r[5]); it.tq.set(r[6], r[7], r[8], r[9]);
  it.mesh.position.copy(b.position); it.mesh.quaternion.copy(b.quaternion);
}
function applyStart(m) {
  S.role = 'guest'; S.started = true; installHooks('guest');
  S.names.clear(); m.players.forEach(p => S.names.set(p.id, p.name)); S.code = m.code;
  G.truck = S.ctx.truck;
  let bad = 0;
  for (const r of m.items) {
    const it = G.itemById.get(r[0]);
    if (!it || it.type !== r[1]) { bad++; continue; }
    it.baseValue = r[2]; it.health = r[11]; if (it.hung && !r[10]) it.hung = false;
    makeRemoteItem(it); setBodyPose(it, r); it._n = null;
  }
  for (const it of G.items) if (!it.tp) makeRemoteItem(it);
  m.dl.forEach((l, i) => { if (doors[i]) doors[i].locked = l; });
  setSky(m.sky);
  const tb = G.truck.body; tb.type = CANNON.Body.KINEMATIC; tb.mass = 0; tb.updateMassProperties(); tb.collisionFilterMask = GROUP.PLAYER | GROUP.NPC;
  G.truck.tp = new THREE.Vector3(m.tk[0], m.tk[1], m.tk[2]); G.truck.tq = new THREE.Quaternion(m.tk[3], m.tk[4], m.tk[5], m.tk[6]);
  tb.position.copy(G.truck.tp); tb.quaternion.set(m.tk[3], m.tk[4], m.tk[5], m.tk[6]);
  G.player.body.position.set(m.spawn[0], HALF + 0.3, m.spawn[1]); G.player.body.velocity.setZero();
  for (const [id] of S.names) if (id !== S.myId) avatarFor(id);
  // pedestrians / cars / residents are puppets here
  for (const p of G.npcs) { p.body.collisionFilterMask = GROUP.PLAYER | GROUP.ITEM; }
  for (const r of residents) r.body.collisionFilterMask = 0;
  badge();
  if (bad) toast(`تنبيه: ${bad} غرض غير متطابق مع عالم المضيف. إن وجدت مشاكل فأعد تحميل الصفحة على الجميع`, '#ffb3c1', 8000);
  S.ui.started && S.ui.started();
}
function applySnap(m) {
  setSky(m.sky); G.suspicion = (m.hh && m.hh[S.myId] != null) ? m.hh[S.myId] : m.su; G.player.heat = G.suspicion; G.lostValue = m.lv; G.money = m.mo || 0; if (G.police) G.police.active = !!m.pw;
  for (const r of m.it) { const it = G.itemById.get(r[0]); if (it && it.tp) { it.tp.set(r[1], r[2], r[3]); it.tq.set(r[4], r[5], r[6], r[7]); } }
  // who holds what (our own grip is authoritative locally)
  const now = new Set(m.h);
  for (const id of S.heldIds) if (!now.has(id)) { const it = G.itemById.get(id); if (it && it !== G.player.held) it.held = 0; }
  for (const id of now) { const it = G.itemById.get(id); if (it && it !== G.player.held) it.held = 1; }
  S.heldIds = now;
  for (const p of m.pl) { if (p.i === S.myId) continue; const a = avatarFor(p.i); if (a) a.setState(p); }
  const tk = G.truck; tk.tp.set(m.tk[0], m.tk[1], m.tk[2]); tk.tq.set(m.tk[3], m.tk[4], m.tk[5], m.tk[6]);
  tk.driver = m.drv ? (m.drv === S.myId ? G.player : (S.avatars.get(m.drv) || null)) : null;
  S.tgt.peds = m.pd; S.tgt.cars = m.cr; S.tgt.res = m.rs; S.tgt.cp = m.cp || []; S.tgt.pc = m.pc || 0;
}

// ------------------------------------------------------------------ per frame
const lerpAng = (a, b, k) => { let d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; return a + d * k; };
export function updateNet(dt) {
  if (!S.started) return;
  for (const a of S.avatars.values()) a.update(dt);
  if (S.role === 'host') {
    if (G.truck.driver && G.truck.driver !== G.player && !G.truck.driver.conn) G.truck.driver = null;
    S.snapT -= dt;
    if (S.snapT <= 0 && S.conns.size) {
      S.snapT = 1 / SNAP_HZ;
      const snap = buildSnap();
      for (const c of S.conns.values()) { if (c.open && !(c.dataChannel && c.dataChannel.bufferedAmount > 262144)) c.send(snap); }
    }
    return;
  }
  // ----- guest -----
  const P = G.player, k = Math.min(1, dt * 12), pp = P.pos();
  const tk = G.truck, tb = tk.body;
  if (tk.tp) {
    tb.position.x += (tk.tp.x - tb.position.x) * k; tb.position.y += (tk.tp.y - tb.position.y) * k; tb.position.z += (tk.tp.z - tb.position.z) * k;
    _q.set(tb.quaternion.x, tb.quaternion.y, tb.quaternion.z, tb.quaternion.w).slerp(tk.tq, k); tb.quaternion.set(_q.x, _q.y, _q.z, _q.w);
  }
  const T = S.tgt;
  puppetCops(T.cp || [], T.pc || 0, dt);
  G.npcs.forEach((p, i) => {
    const t = T.peds[i]; if (!t) return;
    const nx = p.x + (t[0] - p.x) * k, nz = p.z + (t[1] - p.z) * k;
    p.puppet(nx, nz, lerpAng(p.g.rotation.y, t[2], k), t[3], t[4], dt, Math.hypot(pp.x - nx, pp.z - nz) < 85);
  });
  G.traffic.forEach((c, i) => { const t = T.cars[i]; if (!t) return; c.puppet(c.x + (t[0] - c.x) * k, c.z + (t[1] - c.z) * k, lerpAng(c.ry, t[2], k)); });
  residents.forEach((r, i) => {
    const t = T.res[i]; if (!t) return;
    if (!t[0]) { r.puppet(0, 0, 0, 0, 0, dt); const d = Math.hypot(pp.x - r.home.x, pp.z - r.home.z); r.g.visible = d < 90; return; }
    const g = r.g.position, first = r.state === 'sleep';
    const nx = first ? t[1] : g.x + (t[1] - g.x) * k, nz = first ? t[3] : g.z + (t[3] - g.z) * k;
    r.puppet(1, nx, t[2], nz, lerpAng(r.g.rotation.y, t[4], k), dt); r.g.visible = Math.hypot(pp.x - nx, pp.z - nz) < 90;
  });
  S.stT -= dt;
  if (S.stT <= 0) {
    S.stT = 1 / ST_HZ;
    const st = ownState(); st.t = 'st'; st.vi = [r2(input.move.x), r2(input.move.y), (input.jump || input.sprint) ? 1 : 0];
    G.net.send(st);
    if (P.held && P.mode) G.net.send({ t: 'hand', x: r3(P.hand.position.x), y: r3(P.hand.position.y), z: r3(P.hand.position.z), ry: r3(P.yaw + P.rotOffset) });
  }
}

export function initNet(ctx) { S.ctx = ctx; }
export function netRole() { return S.role; }
export function roomCode() { return S.code; }
export function leaveRoom() { try { S.peer && S.peer.destroy(); } catch (e) {} location.reload(); }
