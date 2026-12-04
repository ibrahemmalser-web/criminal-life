// sky.js — lighting, gradient sky, cartoon clouds, day/night cycle, rain
import { THREE, G, MAT, mergeParts, M4, GEO, rand, clamp, lerp } from 'app/core';

const DAY_SECONDS = 480;          // one full in-game day = 8 real minutes
let t = 0.30;                      // 0..1 (0.25 = sunrise 06:00, 0.5 = noon)
let sun, hemi, moon, skyMat, clouds, rain, rainOn = false, nextWeather = 120, groundMat;

const C = (h) => new THREE.Color(h);
const DAY_TOP = C(0x3d8bff), DAY_BOT = C(0xbfe6ff), DUSK_TOP = C(0x3b2a7a), DUSK_BOT = C(0xff9d6c), NIGHT_TOP = C(0x060a1f), NIGHT_BOT = C(0x1b2350);
const RAIN_TOP = C(0x56647a), RAIN_BOT = C(0x9aa5b4);

export function initSky(ground) {
  groundMat = ground;
  const s = G.scene;
  hemi = new THREE.HemisphereLight(0xcfe8ff, 0x6b5a3a, 0.9);
  s.add(hemi);
  sun = new THREE.DirectionalLight(0xfff0d6, 2.2);
  sun.castShadow = true;
  const sz = G.isMobile ? 1024 : 1536;
  sun.shadow.mapSize.set(sz, sz);
  const cam = sun.shadow.camera; cam.left = -42; cam.right = 42; cam.top = 42; cam.bottom = -42; cam.near = 1; cam.far = 220;
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.04;
  s.add(sun); s.add(sun.target);
  moon = new THREE.DirectionalLight(0x8fa8ff, 0.0);
  s.add(moon); s.add(moon.target);

  skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: DAY_TOP.clone() }, bot: { value: DAY_BOT.clone() }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, night: { value: 0 } },
    vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform vec3 top; uniform vec3 bot; uniform vec3 sunDir; uniform float night; varying vec3 vP;
      float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,45.164)))*43758.5453); }
      void main(){ float y = clamp(vP.y*1.4+0.15,0.,1.); vec3 c = mix(bot, top, pow(y,0.8));
        float sd = max(dot(vP, normalize(sunDir)),0.); c += vec3(1.,.85,.6)*pow(sd,350.)*2.0 + vec3(1.,.7,.4)*pow(sd,12.)*0.25*(1.-night);
        vec3 q = floor(vP*220.); float st = step(0.997, h(q)) * night * step(0.05, vP.y); c += vec3(st);
        float md = max(dot(vP, normalize(-sunDir)),0.); c += vec3(.85,.9,1.)*smoothstep(0.9993,0.9996,md)*night;
        gl_FragColor = vec4(c,1.); }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(450, 32, 16), skyMat);
  dome.renderOrder = -1; dome.frustumCulled = false;
  s.add(dome);
  G.skyDome = dome;
  s.fog = new THREE.Fog(0xbfe6ff, 90, 380);

  // cartoon clouds: puffy blobs merged in one mesh
  const parts = [];
  for (let i = 0; i < 26; i++) {
    const cx = rand(-260, 260), cz = rand(-260, 260), cy = rand(70, 110), sc = rand(5, 10);
    for (let j = 0; j < 5; j++) parts.push([GEO.blob, 0xffffff, M4(cx + (j - 2) * sc * 0.9, cy + rand(-1, 2), cz + rand(-sc, sc) * 0.5, sc * rand(.8, 1.3), sc * rand(.6, .9), sc * rand(.8, 1.2))]);
  }
  clouds = new THREE.Mesh(mergeParts(parts), new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: MAT.solid.gradientMap, emissive: 0xffffff, emissiveIntensity: 0.35, transparent: true, opacity: 0.95 }));
  s.add(clouds);

  // rain: line segments that follow the camera
  const N = G.isMobile ? 900 : 1800, pos = new Float32Array(N * 6);
  for (let i = 0; i < N; i++) { const x = rand(-30, 30), y = rand(0, 30), z = rand(-30, 30); pos.set([x, y, z, x + 0.05, y - 0.6, z], i * 6); }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xaecbff, transparent: true, opacity: 0.55 }));
  rain.visible = false; rain.frustumCulled = false;
  s.add(rain);
}

export function clockString() {
  const h = Math.floor(t * 24), m = Math.floor((t * 24 - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
export function clockKind() { return rainOn ? 'rain' : (G.nightFactor > 0.5 ? 'moon' : 'sun'); }
export function isRaining() { return rainOn; }
export function getSky() { return { t, rain: rainOn }; }
export function setSky(s) { t = s.t; if (rain && s.rain !== rainOn) setRain(s.rain); }
export function setRain(v) { rainOn = v; rain.visible = v; G.wetOutdoor = v; }

const tmpTop = new THREE.Color(), tmpBot = new THREE.Color();
export function updateSky(dt, focus) {
  t = (t + dt / DAY_SECONDS) % 1;
  // weather changes now and then
  nextWeather -= dt;
  if (nextWeather <= 0 && G.net.role !== 'guest') { setRain(!rainOn && Math.random() < 0.55); nextWeather = rainOn ? rand(60, 110) : rand(120, 240); }

  const ang = (t - 0.25) * Math.PI * 2;           // 0 at sunrise
  const elev = Math.sin(ang);                       // -1..1
  const dir = new THREE.Vector3(Math.cos(ang) * 0.8, elev, 0.45).normalize();
  const day = clamp(elev * 3 + 0.2, 0, 1);          // 0 night .. 1 day
  const dusk = clamp(1 - Math.abs(elev) * 4, 0, 1) * (elev > -0.25 ? 1 : 0);
  G.nightFactor = 1 - day;

  tmpTop.copy(NIGHT_TOP).lerp(DAY_TOP, day).lerp(DUSK_TOP, dusk * 0.6);
  tmpBot.copy(NIGHT_BOT).lerp(DAY_BOT, day).lerp(DUSK_BOT, dusk * 0.8);
  if (rainOn) { tmpTop.lerp(RAIN_TOP, 0.6 * day + 0.2); tmpBot.lerp(RAIN_BOT, 0.6 * day + 0.2); }
  skyMat.uniforms.top.value.copy(tmpTop); skyMat.uniforms.bot.value.copy(tmpBot);
  skyMat.uniforms.sunDir.value.copy(dir); skyMat.uniforms.night.value = G.nightFactor;
  G.scene.fog.color.copy(tmpBot);
  G.scene.fog.far = rainOn ? 220 : 380;

  const f = focus || new THREE.Vector3();
  sun.position.copy(f).addScaledVector(dir, 120); sun.target.position.copy(f);
  sun.intensity = 2.4 * day * (rainOn ? 0.45 : 1);
  sun.color.setHSL(0.09, 0.8, lerp(0.75, 0.92, day - dusk * 0.5));
  moon.position.copy(f).addScaledVector(dir, -120); moon.target.position.copy(f);
  moon.intensity = 0.45 * G.nightFactor;
  sun.castShadow = day > 0.05 && !G.noShadow;
  hemi.intensity = lerp(0.5, rainOn ? 0.8 : 1.0, day);
  hemi.color.setHex(day > 0.3 ? 0xcfe8ff : 0x6f7fc4);

  MAT.winLit.emissiveIntensity = clamp((G.nightFactor - 0.25) * 2, 0, 1) * 1.4;
  MAT.glow.emissiveIntensity = clamp((G.nightFactor - 0.2) * 2, 0, 1) * 2.0;
  if (groundMat) groundMat.color.setHex(G.wetOutdoor ? 0x4f8a3f : 0x6fbf4f);

  clouds.position.x = (clouds.position.x + dt * 1.5 + 300) % 600 - 300;
  clouds.material.color.setScalar(lerp(0.25, 1, day));
  clouds.material.emissiveIntensity = 0.35 * day;
  clouds.material.opacity = rainOn ? 1 : 0.95;
  if (G.skyDome) G.skyDome.position.copy(G.camera.position);

  if (rainOn) {
    rain.position.set(G.camera.position.x, G.camera.position.y - 12, G.camera.position.z);
    const p = rain.geometry.attributes.position.array;
    for (let i = 0; i < p.length; i += 6) {
      p[i + 1] -= dt * 28; p[i + 4] -= dt * 28;
      if (p[i + 1] < 0) { p[i + 1] += 30; p[i + 4] += 30; }
    }
    rain.geometry.attributes.position.needsUpdate = true;
  }
}
