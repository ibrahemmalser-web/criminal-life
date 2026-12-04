// items.js — stealable physical items: weight, size, value, rarity, condition, breaking
import { THREE, CANNON, G, GEO, MAT, PM, GROUP, mergeParts, M4, addOutline, paintingTexture, rand, pick, makeNoise } from 'app/core';
import { sfx } from 'app/sound';
import { toast, money } from 'app/hud';

const B = GEO.box, C = GEO.cyl, S = GEO.sphere, T = GEO.torus, K = GEO.cone;
const GOLD = 0xffc94a, SILVER = 0xd5dbe3, BLACK = 0x23232b;

// size: full dimensions in metres. build(s) returns [[geo,color,matrix]] centred at 0
export const CATALOG = {
  phone:   { name: 'هاتف ذكي', mass: 0.3, size: [0.1, 0.03, 0.19], value: 700, rarity: 'شائع', breakable: true, breakSpeed: 10,
    build: s => [[B, BLACK, M4(0, 0, 0, ...s)], [B, 0x3a7bd5, M4(0, s[1] / 2, 0, s[0] * 0.88, 0.005, s[2] * 0.88)]] },
  laptop:  { name: 'حاسوب محمول', mass: 2, size: [0.38, 0.05, 0.27], value: 1400, rarity: 'غير شائع', breakable: true, breakSpeed: 9,
    build: s => [[B, SILVER, M4(0, -0.012, 0, s[0], 0.025, s[2])], [B, 0x9aa3ad, M4(0, 0.013, 0, s[0], 0.024, s[2])], [S, 0xffffff, M4(0, 0.026, 0, 0.03, 0.003, 0.03)]] },
  watch:   { name: 'ساعة ذهبية', mass: 0.2, size: [0.12, 0.05, 0.12], value: 3500, rarity: 'نادر',
    build: s => [[C, GOLD, M4(0, 0, 0, 0.055, 0.04, 0.055)], [C, 0xfafafa, M4(0, 0.021, 0, 0.045, 0.004, 0.045)], [B, 0x5d4037, M4(0, -0.01, 0, 0.04, 0.02, 0.12)]] },
  ring:    { name: 'خاتم ألماس', mass: 0.05, size: [0.1, 0.1, 0.06], value: 4200, rarity: 'نادر',
    build: s => [[T, GOLD, M4(0, -0.01, 0, 0.035, 0.035, 0.08)], [K, 0xbff4ff, M4(0, 0.04, 0, 0.022, 0.03, 0.022, Math.PI)]] },
  necklace:{ name: 'عقد لؤلؤ وذهب', mass: 0.15, size: [0.22, 0.04, 0.22], value: 6500, rarity: 'نادر جدًا',
    build: s => [[T, GOLD, M4(0, 0, 0, 0.09, 0.09, 0.06, Math.PI / 2)], [S, 0xfff5e6, M4(0, 0, 0.1, 0.03, 0.03, 0.03)], [S, 0xe91e63, M4(0, 0, 0.1, 0.018, 0.018, 0.018)]] },
  diamond: { name: 'ألماسة نادرة', mass: 0.1, size: [0.16, 0.2, 0.16], value: 18000, rarity: 'أسطوري',
    build: s => [[K, 0xa8f0ff, M4(0, -0.04, 0, 0.08, 0.12, 0.08, Math.PI)], [K, 0xe0fbff, M4(0, 0.06, 0, 0.08, 0.06, 0.08)]] },
  goldbar: { name: 'سبيكة ذهب', mass: 1, size: [0.24, 0.07, 0.11], value: 9000, rarity: 'أسطوري',
    build: s => [[B, GOLD, M4(0, 0, 0, ...s)], [B, 0xffe08a, M4(0, s[1] / 2, 0, s[0] * 0.8, 0.005, s[2] * 0.7)]] },
  cash:    { name: 'رزمة نقود', mass: 0.15, size: [0.17, 0.04, 0.08], value: 500, rarity: 'شائع',
    build: s => [[B, 0x6abf69, M4(0, 0, 0, ...s)], [B, 0xfff3c4, M4(0, 0, 0, 0.03, s[1] + 0.004, s[2] + 0.004)]] },
  console: { name: 'جهاز ألعاب', mass: 3, size: [0.32, 0.08, 0.26], value: 600, rarity: 'شائع', breakable: true, breakSpeed: 9,
    build: s => [[B, 0xf5f5f5, M4(0, 0, 0, ...s)], [B, BLACK, M4(0, 0.041, 0, s[0], 0.004, 0.05)], [S, 0x58b6ff, M4(0.12, 0.042, 0.1, 0.01, 0.004, 0.01)]] },
  tv:      { name: 'تلفاز كبير', mass: 16, size: [1.3, 0.85, 0.3], value: 1600, rarity: 'غير شائع', breakable: true, breakSpeed: 6.5,
    build: s => [[B, BLACK, M4(0, 0.07, 0, 1.3, 0.75, 0.07)], [B, 0x1e3d7a, M4(0, 0.07, 0.04, 1.22, 0.67, 0.01)], [B, 0x3a3a46, M4(0, -0.38, 0, 0.5, 0.06, 0.3)], [B, 0x3a3a46, M4(0, -0.3, 0, 0.08, 0.16, 0.06)]] },
  painting:{ name: 'لوحة فنية', mass: 5, size: [1.1, 0.85, 0.07], value: 4500, rarity: 'نادر',
    build: s => [[B, 0xb8860b, M4(0, 0, 0, ...s)], [B, 0xf5f0e1, M4(0, 0, 0.01, 0.98, 0.73, 0.06)]], art: true },
  vase:    { name: 'مزهرية أثرية', mass: 4, size: [0.36, 0.6, 0.36], value: 2600, rarity: 'نادر', breakable: true, breakSpeed: 4.5,
    build: s => [[S, 0x2a6fdb, M4(0, -0.08, 0, 0.18, 0.2, 0.18)], [C, 0x2a6fdb, M4(0, 0.15, 0, 0.08, 0.3, 0.08)], [C, 0xfafafa, M4(0, -0.05, 0, 0.183, 0.05, 0.183)], [C, 0x1d4fa0, M4(0, 0.29, 0, 0.11, 0.03, 0.11)]] },
  lamp:    { name: 'أباجورة', mass: 3, size: [0.4, 0.9, 0.4], value: 250, rarity: 'شائع', breakable: true, breakSpeed: 6,
    build: s => [[C, 0x6d4c41, M4(0, -0.42, 0, 0.18, 0.06, 0.18)], [C, 0xc9a66b, M4(0, -0.1, 0, 0.025, 0.6, 0.025)], [K, 0xfff1c1, M4(0, 0.3, 0, 0.2, 0.3, 0.2)]] },
  microwave:{ name: 'ميكروويف', mass: 12, size: [0.55, 0.32, 0.4], value: 300, rarity: 'شائع',
    build: s => [[B, 0xeeeeee, M4(0, 0, 0, ...s)], [B, BLACK, M4(-0.06, 0, 0.201, 0.36, 0.24, 0.01)], [B, 0x9e9e9e, M4(0.2, 0, 0.201, 0.08, 0.24, 0.01)]] },
  speaker: { name: 'سماعة فاخرة', mass: 8, size: [0.35, 0.8, 0.35], value: 900, rarity: 'غير شائع',
    build: s => [[B, 0x3e2723, M4(0, 0, 0, ...s)], [C, BLACK, M4(0, 0.18, 0.176, 0.12, 0.01, 0.12, Math.PI / 2)], [C, BLACK, M4(0, -0.15, 0.176, 0.08, 0.01, 0.08, Math.PI / 2)]] },
  chair:   { name: 'كرسي', mass: 6, size: [0.5, 0.95, 0.5], value: 80, rarity: 'شائع',
    build: s => { const c = 0xa1673b, p = [[B, c, M4(0, 0, 0, 0.5, 0.06, 0.5)], [B, c, M4(0, 0.25, -0.22, 0.5, 0.45, 0.06)]]; for (const x of [-0.21, 0.21]) for (const z of [-0.21, 0.21]) p.push([B, 0x6d4326, M4(x, -0.24, z, 0.05, 0.45, 0.05)]); return p.map(q => (q[2].premultiply(M4(0, 0.0, 0)), q)); } },
  table:   { name: 'طاولة خشبية', mass: 25, size: [1.6, 0.78, 0.9], value: 300, rarity: 'شائع',
    build: s => { const p = [[B, 0xb5763f, M4(0, 0.35, 0, 1.6, 0.08, 0.9)]]; for (const x of [-0.7, 0.7]) for (const z of [-0.35, 0.35]) p.push([B, 0x7a4b24, M4(x, -0.04, z, 0.08, 0.7, 0.08)]); return p; } },
  sofa:    { name: 'أريكة جلد', mass: 70, size: [2.1, 0.85, 0.95], value: 1200, rarity: 'غير شائع', heavy: true,
    build: s => { const c = 0x8e3b46, p = [[B, c, M4(0, -0.15, 0.05, 2.1, 0.45, 0.85)], [B, c, M4(0, 0.15, -0.38, 2.1, 0.55, 0.2)], [B, 0xa6505b, M4(-0.5, 0.1, 0.07, 0.95, 0.12, 0.7)], [B, 0xa6505b, M4(0.5, 0.1, 0.07, 0.95, 0.12, 0.7)]];
      for (const x of [-0.97, 0.97]) p.push([B, c, M4(x, 0.0, 0.05, 0.16, 0.6, 0.85)]); return p; } },
  fridge:  { name: 'ثلاجة', mass: 110, size: [0.8, 1.85, 0.75], value: 1300, rarity: 'غير شائع', heavy: true,
    build: s => [[B, 0xf2f6f8, M4(0, 0, 0, ...s)], [B, 0xbfc8cf, M4(0, 0.3, 0.376, 0.78, 0.015, 0.01)], [B, SILVER, M4(0.3, 0.55, 0.39, 0.04, 0.4, 0.03)], [B, SILVER, M4(0.3, -0.2, 0.39, 0.04, 0.5, 0.03)]] },
  crate:   { name: 'صندوق كرتون', mass: 9, size: [0.6, 0.45, 0.45], value: 150, rarity: 'شائع',
    build: s => [[B, 0xc8a165, M4(0, 0, 0, ...s)], [B, 0xe6d3a3, M4(0, s[1] / 2, 0, 0.12, 0.005, s[2] + 0.005)]] },
  safe:    { name: 'خزنة أرضية', mass: 240, size: [0.75, 0.8, 0.7], value: 2000, rarity: 'نادر', heavy: true,
    build: s => [[B, 0x37474f, M4(0, 0, 0, ...s)], [B, 0x455a64, M4(0, 0, 0.351, 0.62, 0.66, 0.01)], [C, SILVER, M4(0.1, 0.05, 0.37, 0.09, 0.04, 0.09, Math.PI / 2)], [B, SILVER, M4(-0.18, 0.05, 0.37, 0.04, 0.2, 0.04)]] },
  trophy:  { name: 'تمثال ذهبي', mass: 6, size: [0.3, 0.6, 0.3], value: 7000, rarity: 'نادر جدًا',
    build: s => [[B, 0x3e2723, M4(0, -0.25, 0, 0.3, 0.1, 0.3)], [C, GOLD, M4(0, -0.05, 0, 0.06, 0.3, 0.06)], [S, GOLD, M4(0, 0.17, 0, 0.12, 0.12, 0.12)]] },
  sculpture:{ name: 'منحوتة رخامية', mass: 35, size: [0.5, 1.1, 0.5], value: 12000, rarity: 'أسطوري', heavy: true, breakable: true, breakSpeed: 5,
    build: s => [[B, 0xeceff1, M4(0, -0.45, 0, 0.5, 0.2, 0.5)], [S, 0xf5f5f5, M4(0, 0.05, 0, 0.18, 0.4, 0.15)], [S, 0xf5f5f5, M4(0, 0.4, 0, 0.12, 0.12, 0.12)]] },
};

CATALOG.pistol = { name: 'مسدس', mass: 1.2, size: [0.24, 0.17, 0.04], value: 1500, rarity: 'نادر',
  build: s => [[B, 0x3a3f4a, M4(0.02, 0.04, 0, 0.22, 0.06, 0.035)], [B, 0x2b2f38, M4(-0.06, -0.03, 0, 0.07, 0.12, 0.034, 0, 0, -0.25)], [C, 0x555b68, M4(0.14, 0.04, 0, 0.018, 0.04, 0.018, 0, 0, Math.PI / 2)]] };
CATALOG.rifle = { name: 'بندقية', mass: 4, size: [0.95, 0.16, 0.07], value: 3200, rarity: 'نادر جدًا',
  build: s => [[B, 0x5a3b22, M4(-0.28, 0.01, 0, 0.36, 0.1, 0.05)], [B, 0x30343c, M4(0.1, 0.03, 0, 0.4, 0.07, 0.05)], [C, 0x1e2026, M4(0.38, 0.03, 0, 0.018, 0.3, 0.018, 0, 0, Math.PI / 2)], [B, 0x2b2f38, M4(0.0, -0.06, 0, 0.06, 0.12, 0.04)], [B, 0x20232a, M4(0.12, 0.09, 0, 0.2, 0.04, 0.03)]] };
CATALOG.bat = { name: 'مضرب بيسبول', mass: 1, size: [0.85, 0.08, 0.08], value: 120, rarity: 'شائع',
  build: s => [[C, 0xc8a165, M4(0.1, 0, 0, 0.04, 0.55, 0.04, 0, 0, Math.PI / 2)], [C, 0xc8a165, M4(-0.3, 0, 0, 0.018, 0.25, 0.018, 0, 0, Math.PI / 2)], [S, 0xc8a165, M4(-0.42, 0, 0, 0.03, 0.03, 0.03)]] };
CATALOG.vest = { name: 'سترة واقية', mass: 3, size: [0.45, 0.55, 0.14], value: 900, rarity: 'غير شائع',
  build: s => [[B, 0x2f3b2f, M4(0, 0, 0, 0.45, 0.55, 0.12)], [B, 0x3d4d3d, M4(0, -0.05, 0.065, 0.32, 0.3, 0.02)], [B, 0x1f261f, M4(-0.17, 0.3, 0, 0.1, 0.1, 0.1)], [B, 0x1f261f, M4(0.17, 0.3, 0, 0.1, 0.1, 0.1)]] };
CATALOG.shield = { name: 'درع شرطة', mass: 4, size: [0.6, 0.85, 0.09], value: 700, rarity: 'غير شائع',
  build: s => [[B, 0x9fc9e8, M4(0, 0, 0, 0.6, 0.85, 0.03)], [B, 0x2b3a4a, M4(0, 0, 0, 0.64, 0.05, 0.06)], [B, 0x2b3a4a, M4(0, 0.4, 0, 0.64, 0.05, 0.06)], [B, 0x2b3a4a, M4(0, -0.4, 0, 0.64, 0.05, 0.06)], [B, 0x2b3a4a, M4(0, 0, 0.04, 0.3, 0.06, 0.05)]] };
CATALOG.moneybag = { name: 'كيس نقود', mass: 8, size: [0.38, 0.42, 0.32], value: 4000, rarity: 'نادر',
  build: s => [[S, 0xc9a66b, M4(0, -0.05, 0, 0.19, 0.17, 0.16)], [C, 0xc9a66b, M4(0, 0.13, 0, 0.07, 0.06, 0.07)], [B, 0x7a5a2a, M4(0, 0.18, 0, 0.16, 0.03, 0.04)], [B, 0x2e7d32, M4(0, -0.05, 0.155, 0.1, 0.12, 0.01)]] };
for (const d of Object.values(CATALOG)) {
  const v = d.size[0] * d.size[1] * d.size[2];
  d.sizeName = v < 0.003 ? 'صغير جدًا' : v < 0.03 ? 'صغير' : v < 0.2 ? 'متوسط' : v < 0.8 ? 'كبير' : 'ضخم';
}

// ---------- sparkle texture for rare items ----------
let sparkTex;
function sparkle() {
  if (!sparkTex) {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,240,180,.8)'); g.addColorStop(1, 'rgba(255,220,120,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    x.fillStyle = '#fff'; x.fillRect(30, 2, 4, 60); x.fillRect(2, 30, 60, 4);
    sparkTex = new THREE.CanvasTexture(c);
  }
  return new THREE.Sprite(new THREE.SpriteMaterial({ map: sparkTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
}

// ---------- spawning ----------
const pendingBreaks = new Set();
export function spawnItem(type, x, y, z, opts = {}) {
  if (G.replaying) return null;     // guests only create items the host announces
  const def = CATALOG[type];
  if (!def) throw new Error('unknown item ' + type);
  const s = def.size;
  const mesh = new THREE.Mesh(mergeParts(def.build(s)), MAT.itemSolid);
  mesh.castShadow = true; mesh.receiveShadow = true;
  if (Math.min(...s) > 0.06) addOutline(mesh, 1 + 0.035 / Math.max(0.1, Math.min(...s.filter(v => v > 0.06))));
  if (def.art) {
    const art = new THREE.Mesh(new THREE.PlaneGeometry(0.94, 0.69), new THREE.MeshBasicMaterial({ map: paintingTexture(opts.artSeed ?? Math.floor(rand(0, 6))) }));
    art.position.z = s[2] / 2 + 0.006; mesh.add(art);
  }
  let spark = null;
  if (['نادر', 'نادر جدًا', 'أسطوري'].includes(def.rarity) && Math.max(...s) < 0.7) { spark = sparkle(); spark.scale.setScalar(0.25); mesh.add(spark); }
  G.scene.add(mesh);

  const body = new CANNON.Body({
    mass: opts.hung ? 0 : def.mass, material: PM.item,
    collisionFilterGroup: GROUP.ITEM, collisionFilterMask: GROUP.STATIC | GROUP.ITEM | GROUP.PLAYER | GROUP.CAR | GROUP.NPC | GROUP.SHARD,
    linearDamping: 0.05, angularDamping: 0.15, allowSleep: true, sleepSpeedLimit: 0.15, sleepTimeLimit: 0.6,
  });
  body.addShape(new CANNON.Box(new CANNON.Vec3(s[0] / 2, s[1] / 2, s[2] / 2)));
  body.position.set(x, y, z);
  if (opts.ry) body.quaternion.setFromEuler(opts.rx || 0, opts.ry, 0);
  G.world.addBody(body);

  const id = opts.id != null ? opts.id : ++itemSeq;
  if (id > itemSeq) itemSeq = id;
  const item = {
    id, artSeed: opts.artSeed, rot: opts.ry || 0, type, def, body, mesh, spark, health: 100, broken: false, held: 0, hung: !!opts.hung, born: G.time,
    baseValue: Math.round(def.value * rand(0.85, 1.2)), home: opts.home || null, homePos: new THREE.Vector3(x, y, z),
    value() { return Math.round(this.baseValue * Math.max(0.05, this.health / 100)); },
  };
  body.userData = { item };
  body.addEventListener('collide', e => onCollide(item, e));
  G.items.push(item); G.itemById.set(id, item);
  if (G.net.role === 'guest') makeRemoteItem(item);
  if (!opts.fromNet) G.net.onSpawn(item);
  return item;
}

let itemSeq = 0;
// on a guest the host owns item physics: the body only follows host snapshots
export function makeRemoteItem(it) {
  const b = it.body;
  b.type = CANNON.Body.KINEMATIC; b.mass = 0; b.updateMassProperties(); b.velocity.setZero(); b.angularVelocity.setZero();
  b.collisionFilterMask = GROUP.PLAYER | GROUP.NPC;
  b.allowSleep = false; b.wakeUp();
  it.tp = new THREE.Vector3().copy(b.position); it.tq = new THREE.Quaternion(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
}
export function forceRelease(item) { if (item.holder) item.holder.release(true); else if (item.held && G.player && G.player.held === item) G.player.release(true); }
export function unhang(item) {
  if (!item.hung) return;
  item.hung = false;
  item.body.mass = item.def.mass;
  item.body.type = CANNON.Body.DYNAMIC;
  item.body.updateMassProperties();
  item.body.wakeUp();
}

function onCollide(item, e) {
  if (G.net.role === 'guest') return;
  if (item.broken || G.time - item.born < 1.5) return;
  const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
  if (v < 3.2) return;
  const fragility = item.def.breakable ? 9 : 3;
  item.health = Math.max(0, item.health - (v - 3.2) * fragility);
  sfx.thud(v);
  if (v > 5 && item.def.mass > 15) makeNoise(item.body.position.x, item.body.position.z, 6 + v);
  if (item.def.breakable && v > item.def.breakSpeed) pendingBreaks.add(item);
}

// ---------- breaking & shards ----------
const shards = [];
export function shatter(x, y, z, color = 0xbfe9ff, count = 10, size = 0.12) {
  for (let i = 0; i < count; i++) {
    const s = size * rand(0.4, 1);
    const m = new THREE.Mesh(GEO.box, new THREE.MeshToonMaterial({ color, transparent: true, opacity: 0.85 }));
    m.scale.set(s, s * 0.3, s * 0.8); G.scene.add(m);
    const b = new CANNON.Body({ mass: 0.05, collisionFilterGroup: GROUP.SHARD, collisionFilterMask: GROUP.STATIC | GROUP.ITEM | GROUP.CAR });
    b.addShape(new CANNON.Box(new CANNON.Vec3(s / 2, s * 0.15, s * 0.4)));
    b.position.set(x + rand(-0.2, 0.2), y + rand(0, 0.3), z + rand(-0.2, 0.2));
    b.velocity.set(rand(-3, 3), rand(1, 4), rand(-3, 3)); b.angularVelocity.set(rand(-9, 9), rand(-9, 9), rand(-9, 9));
    G.world.addBody(b);
    shards.push({ m, b, life: rand(4, 7) });
  }
}
export function breakItem(item) {
  if (item.broken) return;
  item.broken = true;
  const lost = item.value();
  G.lostValue += lost;
  forceRelease(item);
  const p = item.body.position;
  const col = item.type === 'vase' ? 0x2a6fdb : item.type === 'tv' ? 0x222233 : item.type === 'sculpture' ? 0xf5f5f5 : 0xbfe9ff;
  shatter(p.x, p.y, p.z, col, 12, Math.min(0.3, Math.max(...item.def.size) * 0.4));
  sfx.glass(); makeNoise(p.x, p.z, 24);
  const msg = `انكسرت ${item.def.name}! خسرت ${money(lost)}`;
  if (G.net.toastAll) G.net.toastAll(msg, '#ff8fa3'); else toast(msg, '#ff8fa3');
  G.suspicion = Math.min(100, G.suspicion + 4);
  G.net.onBreak(item);
  removeItem(item);
}
export function removeItem(item) {
  G.world.removeBody(item.body);
  G.scene.remove(item.mesh);
  const i = G.items.indexOf(item); if (i >= 0) G.items.splice(i, 1);
  G.itemById.delete(item.id);
}

const _q = new THREE.Quaternion();
// called once per frame after the physics step
export function updateItems(dt) {
  for (const it of pendingBreaks) breakItem(it);
  pendingBreaks.clear();
  const guest = G.net.role === 'guest';
  for (const it of G.items) {
    const b = it.body;
    if (guest && it.tp) {
      const k = Math.min(1, dt * 14);
      b.position.x += (it.tp.x - b.position.x) * k; b.position.y += (it.tp.y - b.position.y) * k; b.position.z += (it.tp.z - b.position.z) * k;
      const q = _q.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w).slerp(it.tq, k);
      b.quaternion.set(q.x, q.y, q.z, q.w);
    }
    if (!(!guest && it.synced && b.sleepState === CANNON.Body.SLEEPING && !it.held)) {   // resting items cost nothing
      it.mesh.position.copy(b.position);
      it.mesh.quaternion.copy(b.quaternion);
      it.synced = b.sleepState === CANNON.Body.SLEEPING;
    }
    if (it.spark) { const k = 0.5 + 0.5 * Math.sin(G.time * 4 + it.baseValue); it.spark.material.opacity = k; it.spark.scale.setScalar(0.12 + k * 0.22); }
    if (it.body.position.y < -5) { it.body.position.set(it.homePos.x, it.homePos.y + 0.5, it.homePos.z); it.body.velocity.setZero(); }
  }
  for (let i = shards.length - 1; i >= 0; i--) {
    const s = shards[i]; s.life -= dt;
    s.m.position.copy(s.b.position); s.m.quaternion.copy(s.b.quaternion);
    if (s.life < 1) s.m.material.opacity = s.life * 0.85;
    if (s.life <= 0) { G.world.removeBody(s.b); G.scene.remove(s.m); s.m.material.dispose(); shards.splice(i, 1); }
  }
}

// random loot for drawers / cabinets
export function rollLoot(table) {
  const r = Math.random(); let acc = 0;
  for (const [type, p] of table) { acc += p; if (r < acc) return type; }
  return null;
}
export { pick };
