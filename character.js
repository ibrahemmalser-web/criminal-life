// character.js — cartoon characters: big heads, proper faces, hair styles, clothes you can swap (disguises)
import { THREE, MAT, mergeParts, M4, GEO, addOutline, pick, rand } from 'app/core';

const capsule = new THREE.CapsuleGeometry(1, 1, 6, 14);   // total height 3 * scaleY, radius * scaleXZ
const SKIN = [0xffdcc0, 0xf5c9a0, 0xe5b183, 0xc98e5f, 0x9a6540, 0x6f4528];
const HAIR = [0x1d1410, 0x3b2314, 0x6b4423, 0xb8791f, 0xe0b25a, 0x8a8a8f, 0xa83232];
const BRIGHT = [0xe74c3c, 0x3498db, 0xf1c40f, 0x2ecc71, 0x9b59b6, 0xe67e22, 0x1abc9c, 0xff7eb6, 0xf5f5f5, 0x5dade2];
const DARK = [0x2c3e50, 0x34495e, 0x5d4037, 0x1a237e, 0x424242, 0x37474f, 0x1b5e20];

// ---------- outfits the player can wear (the first one is the thief gear) ----------
export const OUTFITS = [
  { id: 'thief',    name: 'زي اللص', spec: { top: 0x1c1b24, topStyle: 'stripes', bottom: 0x26262f, hat: 'mask', hair: 0x1d1410, hairStyle: 'short', shoes: 0x111111, acc: 'none' }, thief: true },
  { id: 'business', name: 'بدلة رجل أعمال', spec: { top: 0x1f2f4a, topStyle: 'suit', tie: 0xc0392b, bottom: 0x1f2f4a, hat: 'none', hairStyle: 'short', hair: 0x2a1c12, shoes: 0x1a1a1a, acc: 'glasses' } },
  { id: 'worker',   name: 'عامل بناء', spec: { top: 0x2e86c1, topStyle: 'vest', bottom: 0x3b4a6b, hat: 'hardhat', hairStyle: 'short', hair: 0x3b2314, shoes: 0x5d4037, acc: 'none' } },
  { id: 'casual',   name: 'شاب بملابس عادية', spec: { top: 0xe74c3c, topStyle: 'tee', bottom: 0x3b5b92, hat: 'cap', hairStyle: 'short', hair: 0x6b4423, shoes: 0xf5f5f5, acc: 'none' } },
  { id: 'hoodie',   name: 'هودي رمادي', spec: { top: 0x7f8c8d, topStyle: 'hoodie', bottom: 0x2c3e50, hat: 'none', hairStyle: 'curly', hair: 0x1d1410, shoes: 0x222222, acc: 'none' } },
  { id: 'dress',    name: 'فستان صيفي', spec: { top: 0xf39c12, topStyle: 'dress', bottom: 0xf39c12, hat: 'none', hairStyle: 'long', hair: 0x3b2314, shoes: 0xc0392b, acc: 'none', female: true } },
  { id: 'delivery', name: 'عامل توصيل', spec: { top: 0xe67e22, topStyle: 'tee', bottom: 0x2c3e50, hat: 'cap', hairStyle: 'short', hair: 0x1d1410, shoes: 0x222222, acc: 'backpack' } },
  { id: 'doctor',   name: 'طبيب', spec: { top: 0xf5f5f5, topStyle: 'coat', bottom: 0x3b8f9a, hat: 'none', hairStyle: 'short', hair: 0x6b4423, shoes: 0xf5f5f5, acc: 'glasses' } },
];

export function randomCitizen() {
  const skin = pick(SKIN), female = Math.random() < 0.45;
  const style = pick(['tee', 'tee', 'hoodie', 'suit', 'vest', 'coat', 'dress', 'stripes'].filter(s => female || s !== 'dress'));
  return {
    skin, female: female || style === 'dress',
    top: style === 'suit' ? pick(DARK) : pick(BRIGHT), topStyle: style === 'stripes' ? 'tee' : style, tie: pick(BRIGHT),
    bottom: pick(DARK), hair: pick(HAIR), hairStyle: pick(female ? ['long', 'long', 'bun', 'ponytail', 'curly'] : ['short', 'short', 'curly', 'bald', 'short']),
    hat: pick(['none', 'none', 'none', 'cap', 'beanie']), shoes: pick([0x222222, 0xf5f5f5, 0x5d4037, 0xc0392b]),
    acc: pick(['none', 'none', 'none', 'glasses', 'backpack', 'scarf']),
  };
}

const darker = (c, k = 0.82) => { const o = new THREE.Color(c); o.multiplyScalar(k); return o.getHex(); };

export function buildParts(spec) {
  const s = Object.assign({ skin: 0xffdcc0, top: 0xe74c3c, topStyle: 'tee', bottom: 0x3b5b92, hat: 'none', hair: 0x3b2314, hairStyle: 'short', shoes: 0x222222, acc: 'none', tie: 0xc0392b, female: false }, spec);
  const body = [], head = [];
  const B = GEO.box, S = GEO.sphere, C = GEO.cyl, K = GEO.cone;
  const skin = s.skin, skinD = darker(skin, 0.85);

  // ----- torso -----
  const tw = s.topStyle === 'hoodie' ? 0.44 : 0.4;
  body.push([capsule, s.top, M4(0, 0.97, 0, tw, 0.27, tw * 0.9)]);
  body.push([C, s.bottom, M4(0, 0.58, 0, 0.37, 0.1, 0.34)]);                  // hips / waistband
  if (s.topStyle === 'suit') {
    body.push([B, 0xffffff, M4(0, 1.05, 0.34, 0.2, 0.45, 0.04)]);
    body.push([B, s.tie, M4(0, 1.0, 0.37, 0.07, 0.36, 0.03)]);
    body.push([B, darker(s.top, 0.8), M4(-0.17, 1.08, 0.33, 0.12, 0.45, 0.05, 0, 0, 0.2)]);
    body.push([B, darker(s.top, 0.8), M4(0.17, 1.08, 0.33, 0.12, 0.45, 0.05, 0, 0, -0.2)]);
  } else if (s.topStyle === 'vest') {
    body.push([capsule, 0xf1c40f, M4(0, 0.99, 0.02, 0.43, 0.25, 0.4)]);
    body.push([B, 0xdddddd, M4(0, 0.9, 0.0, 0.9, 0.06, 0.8)]);
    body.push([B, 0xdddddd, M4(0, 1.12, 0.0, 0.9, 0.06, 0.8)]);
  } else if (s.topStyle === 'hoodie') {
    body.push([S, s.top, M4(0, 1.32, -0.2, 0.3, 0.2, 0.22)]);                  // hood
    body.push([B, darker(s.top, 0.85), M4(0, 0.78, 0.35, 0.4, 0.2, 0.06)]);       // pocket
  } else if (s.topStyle === 'coat') {
    body.push([capsule, 0xffffff, M4(0, 0.84, 0.0, 0.44, 0.34, 0.4)]);
    body.push([B, 0x3b8f9a, M4(0, 1.15, 0.33, 0.16, 0.2, 0.05)]);
    body.push([B, 0xdddddd, M4(0.18, 0.95, 0.38, 0.1, 0.1, 0.03)]);
  } else if (s.topStyle === 'stripes') {
    for (let i = 0; i < 4; i++) body.push([capsule, 0xf5f5f5, M4(0, 0.78 + i * 0.17, 0, tw + 0.012, 0.03, tw * 0.9 + 0.012)]);
  } else if (s.topStyle === 'dress') {
    body.push([K, s.top, M4(0, 0.5, 0, 0.62, 0.9, 0.58)]);
    body.push([B, 0xffffff, M4(0, 0.82, 0.0, 0.9, 0.04, 0.82)]);
    body.push([B, darker(s.top, 0.7), M4(0, 0.2, 0, 0.001, 0.001, 0.001)]);
  }
  // ----- head -----
  head.push([S, skin, M4(0, 1.63, 0.0, 0.43, 0.43, 0.41)]);
  head.push([S, skin, M4(-0.42, 1.6, 0, 0.07, 0.11, 0.06)]);                    // ears
  head.push([S, skin, M4(0.42, 1.6, 0, 0.07, 0.11, 0.06)]);
  head.push([S, skinD, M4(0, 1.56, 0.4, 0.06, 0.06, 0.06)]);                    // nose
  for (const x of [-1, 1]) {
    head.push([S, 0xffffff, M4(x * 0.16, 1.68, 0.34, 0.1, 0.12, 0.06)]);        // eye whites
    head.push([S, 0x1a1420, M4(x * 0.16, 1.67, 0.39, 0.055, 0.07, 0.03)]);      // pupils
    head.push([S, 0xffffff, M4(x * 0.145, 1.7, 0.42, 0.018, 0.018, 0.01)]);     // sparkle
    head.push([B, s.hair, M4(x * 0.16, 1.82, 0.36, 0.16, 0.035, 0.04, 0, 0, x * -0.12)]);   // eyebrows
    head.push([S, 0xff9a9a, M4(x * 0.27, 1.52, 0.3, 0.07, 0.04, 0.03)]);        // cheeks
  }
  head.push([B, 0x7a3a3a, M4(0, 1.46, 0.395, 0.12, 0.025, 0.02)]);              // mouth
  if (s.female) for (const x of [-1, 1]) head.push([B, 0x1a1420, M4(x * 0.21, 1.74, 0.36, 0.07, 0.015, 0.03, 0, 0, x * -0.5)]);
  // ----- hair -----
  const hc = s.hair, hs = s.hairStyle;
  if (hs !== 'bald') {
    head.push([S, hc, M4(0, 1.8, -0.04, 0.45, 0.26, 0.44)]);
    head.push([B, hc, M4(0, 1.9, 0.2, 0.46, 0.1, 0.18)]);
  }
  if (hs === 'long') { head.push([B, hc, M4(0, 1.45, -0.3, 0.8, 0.85, 0.16)]); for (const x of [-1, 1]) head.push([B, hc, M4(x * 0.4, 1.5, -0.08, 0.1, 0.7, 0.3)]); }
  if (hs === 'bun') head.push([S, hc, M4(0, 2.1, -0.12, 0.17, 0.17, 0.17)]);
  if (hs === 'ponytail') { head.push([S, hc, M4(0, 1.7, -0.45, 0.14, 0.14, 0.14)]); head.push([capsule, hc, M4(0, 1.45, -0.52, 0.1, 0.12, 0.1)]); }
  if (hs === 'curly') for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; head.push([S, hc, M4(Math.cos(a) * 0.38, 1.85, Math.sin(a) * 0.36 - 0.04, 0.16, 0.16, 0.16)]); }
  // ----- hats / mask -----
  if (s.hat === 'cap') { const cc = s.top === 0xf5f5f5 ? 0xe74c3c : 0xf5f5f5; head.push([S, cc, M4(0, 1.88, 0.0, 0.46, 0.27, 0.45)]); head.push([B, darker(cc), M4(0, 1.82, 0.42, 0.4, 0.04, 0.32)]); }
  if (s.hat === 'beanie') { head.push([S, 0x5dade2, M4(0, 1.9, 0, 0.46, 0.3, 0.45)]); head.push([S, 0xffffff, M4(0, 2.18, 0, 0.09, 0.09, 0.09)]); head.push([C, 0x3498db, M4(0, 1.78, 0, 0.47, 0.06, 0.46)]); }
  if (s.hat === 'hardhat') { head.push([S, 0xf1c40f, M4(0, 1.9, 0, 0.47, 0.3, 0.46)]); head.push([C, 0xf1c40f, M4(0, 1.8, 0.03, 0.52, 0.04, 0.5)]); head.push([B, 0xf1c40f, M4(0, 2.12, 0, 0.1, 0.08, 0.5)]); }
  if (s.hat === 'mask') {
    head.push([S, 0x22222c, M4(0, 1.9, 0, 0.47, 0.3, 0.46)]); head.push([C, 0x2f2f3a, M4(0, 1.8, 0, 0.47, 0.06, 0.46)]);
    head.push([B, 0x15151c, M4(0, 1.68, 0.36, 0.5, 0.16, 0.1)]);
    for (const x of [-1, 1]) head.push([S, 0xffffff, M4(x * 0.16, 1.68, 0.41, 0.07, 0.07, 0.03)]);
  }
  // ----- accessories -----
  if (s.acc === 'glasses') for (const x of [-1, 1]) { head.push([GEO.torus, 0x222222, M4(x * 0.16, 1.68, 0.42, 0.11, 0.11, 0.2)]); }
  if (s.acc === 'glasses') head.push([B, 0x222222, M4(0, 1.69, 0.43, 0.08, 0.02, 0.02)]);
  if (s.acc === 'scarf') { body.push([C, 0xc0392b, M4(0, 1.33, 0, 0.34, 0.09, 0.32)]); body.push([B, 0xc0392b, M4(0.12, 1.1, 0.33, 0.12, 0.35, 0.05)]); }
  if (s.acc === 'backpack') body.push([B, 0x3d4a5c, M4(0, 1.0, -0.42, 0.5, 0.65, 0.28)]);
  return { body, head, s };
}

const limbGeo = (parts) => mergeParts(parts);

export function makeCharacter(spec = randomCitizen(), { outline = true } = {}) {
  const { body: bp, head: hp, s } = buildParts(spec);
  const root = new THREE.Group();
  const bodyG = new THREE.Group(); root.add(bodyG);
  const torso = new THREE.Mesh(mergeParts([...bp, ...hp]), MAT.itemSolid);
  torso.castShadow = true; bodyG.add(torso);
  if (outline) {
    const ol = new THREE.Mesh(mergeParts([[capsule, 0, M4(0, 0.97, 0, 0.44, 0.3, 0.4)], [GEO.sphere, 0, M4(0, 1.63, 0, 0.47, 0.47, 0.45)]]), MAT.outline);
    bodyG.add(ol);
  }
  const sleeve = s.topStyle === 'dress' || s.topStyle === 'tee' || s.topStyle === 'vest' ? 'short' : 'long';
  const arm = () => {
    const p = new THREE.Group();
    const parts = [[capsule, s.top, M4(0, -0.16, 0, 0.12, 0.1, 0.12)]];
    parts.push(sleeve === 'short' ? [capsule, s.skin, M4(0, -0.4, 0, 0.1, 0.09, 0.1)] : [capsule, s.top, M4(0, -0.4, 0, 0.115, 0.09, 0.115)]);
    parts.push([GEO.sphere, s.topStyle === 'stripes' ? 0x1a1a1a : s.skin, M4(0, -0.58, 0, 0.12, 0.12, 0.12)]);
    const m = new THREE.Mesh(limbGeo(parts), MAT.itemSolid); m.castShadow = true; if (outline) addOutline(m, 1.1); p.add(m); return p;
  };
  const shorts = s.topStyle === 'dress';
  const leg = () => {
    const p = new THREE.Group();
    const parts = [[capsule, shorts ? s.skin : s.bottom, M4(0, -0.19, 0, 0.14, 0.1, 0.14)], [capsule, shorts ? s.skin : s.bottom, M4(0, -0.38, 0, 0.13, 0.08, 0.13)],
      [B2(), s.shoes, M4(0, -0.5, 0.07, 0.15, 0.07, 0.24)]];
    const m = new THREE.Mesh(limbGeo(parts), MAT.itemSolid); m.castShadow = true; if (outline) addOutline(m, 1.1); p.add(m); return p;
  };
  const armL = arm(), armR = arm(), legL = leg(), legR = leg();
  armL.position.set(-0.52, 1.3, 0); armR.position.set(0.52, 1.3, 0);
  legL.position.set(-0.2, 0.52, 0); legR.position.set(0.2, 0.52, 0);
  bodyG.add(armL, armR, legL, legR);
  root.scale.setScalar(0.86);
  return { root, body: bodyG, armL, armR, legL, legR, phase: Math.random() * 6, spec: s };
}
function B2() { return GEO.box; }

// procedural animation: speed (m/s), grab (0..1 arms forward), wobble (0..1)
export function animateCharacter(c, dt, { speed = 0, grab = 0, armsUp = 0, wobble = 0, carry = 0, down = false } = {}) {
  c.phase += dt * (4 + speed * 2.2);
  const sw = Math.min(1, speed / 4) * 0.9;
  const s = Math.sin(c.phase);
  c.legL.rotation.x = down ? 0.4 : s * sw;
  c.legR.rotation.x = down ? -0.3 : -s * sw;
  const armSwing = -s * sw * 0.8;
  const reach = -1.45 * Math.max(grab, carry);
  const k = Math.min(1, dt * 12);
  c.armL.rotation.x += ((grab || carry ? reach : (armsUp ? -2.8 : armSwing)) - c.armL.rotation.x) * k;
  c.armR.rotation.x += ((grab || carry ? reach : (armsUp ? -2.8 : -armSwing)) - c.armR.rotation.x) * k;
  const zl = carry ? 0.25 : (down ? -1.2 : -0.12 - wobble * 0.8 * Math.sin(c.phase * 1.7));
  const zr = carry ? -0.25 : (down ? 1.2 : 0.12 + wobble * 0.8 * Math.sin(c.phase * 1.7 + 1));
  c.armL.rotation.z += (zl - c.armL.rotation.z) * Math.min(1, dt * 10);
  c.armR.rotation.z += (zr - c.armR.rotation.z) * Math.min(1, dt * 10);
  c.body.position.y = down ? 0 : Math.abs(Math.sin(c.phase)) * 0.05 * sw;
  c.body.rotation.z = wobble * 0.22 * Math.sin(c.phase * 1.3);
  c.body.rotation.x = wobble * 0.12 * Math.sin(c.phase * 0.9) + Math.min(0.15, speed * 0.02);
}

export function disposeCharacter(c) {
  c.root.traverse(o => { if (o.geometry && o.geometry !== MAT.outline.geometry) o.geometry.dispose(); });
}
