// main.js — boot, game loop. Phase 1: single-player sandbox (multiplayer/police/economy come in later phases)
import { THREE, CANNON, G, GROUP, initCore, initMaterials, flushBatches, useStockBroadphase } from 'app/core';
import { buildCity, reserved, houseLots, storeLots } from 'app/city';
import { buildHouse } from 'app/house';
import { buildProcHouse } from 'app/proc_house';
import { buildStore } from 'app/stores';
import { buildJewelry, updateJewelry } from 'app/jewelry';
import { initSky, updateSky, clockString, clockKind } from 'app/sky';
import { Player, CARRY_MAX } from 'app/player';
import { Truck } from 'app/vehicle';
import { Pedestrian, TrafficCar } from 'app/npc';
import { Resident, updateResidents } from 'app/residents';
import { OUTFITS } from 'app/character';
import { updateItems } from 'app/items';
import { updateDoors, updateInteract } from 'app/interact';
import { input, pollInput, initControls, updateCamera, cam, HELP } from 'app/controls';
import { updateHud, showTip, toast, money } from 'app/hud';
import { initSound } from 'app/sound';
import { updatePolice, animateCops } from 'app/police';
import { initMinimap, drawMinimap, toggleBigMap } from 'app/minimap';
import { initNet, updateNet, createRoom, joinRoom, startRoomGame, leaveRoom } from 'app/net';

const $ = id => document.getElementById(id);
G.isMobile = window.matchMedia('(pointer: coarse)').matches || (('ontouchstart' in window) && Math.min(screen.width, screen.height) < 900);

const MOBILE_HELP = [['العصا اليسرى', 'الحركة'], ['اسحب على الشاشة', 'تحريك الكاميرا'], ['زر الإمساك', 'تمسك الغرض الذي أمامك / تفلته'], ['زر التفاعل', 'أبواب وأدراج (اضغط مطولًا لفك الأقفال)'], ['زرا الدفع والسحب', 'دفع الغرض بعيدًا / سحبه'], ['زرا التدوير', 'تدوير الغرض'], ['زر الرمي', 'رمي الغرض'], ['زر القفز', 'قفز / نهوض بعد السقوط'], ['زر القميص', 'تغيير الملابس (للتنكر)']];
function fillHelp() {
  const list = G.isMobile ? MOBILE_HELP : HELP;
  const html = list.map(([k, v]) => `<div><b>${k}</b>${v}</div>`).join('');
  $('startKeys').innerHTML = html; $('helpKeys').innerHTML = html;
}

let player, truck, peds = [], cars = [], last = 0, started = false, cullT = 0;
const _from = new CANNON.Vec3(), _to = new CANNON.Vec3(), rr = new CANNON.RaycastResult();

function camBlock(target, dir, dist) {
  _from.set(target.x, target.y, target.z); _to.set(target.x + dir.x * dist, target.y + dir.y * dist, target.z + dir.z * dist);
  rr.reset();
  G.world.raycastClosest(_from, _to, { collisionFilterMask: GROUP.STATIC, skipBackfaces: true }, rr);
  return rr.hasHit ? Math.max(0.9, rr.distance - 0.35) : dist;
}

// ---------- UI: outfits + fullscreen ----------
function setupOutfitUI() {
  const list = $('outfitList');
  OUTFITS.forEach(o => {
    const btn = document.createElement('button'); btn.className = 'ob'; btn.dataset.id = o.id; btn.textContent = o.name;
    btn.addEventListener('click', () => { if (player.startChange(o.id)) { toast('جارٍ تغيير الملابس…', '#ffe9b8', 1600); closeOutfits(); } else closeOutfits(); });
    list.appendChild(btn);
  });
  $('outfitBtn').addEventListener('click', () => toggleOutfits());
  $('outfitClose').addEventListener('click', closeOutfits);
}
function refreshOutfitMarks() { document.querySelectorAll('.ob').forEach(b => b.classList.toggle('on', b.dataset.id === player.outfitId)); }
function toggleOutfits() { const p = $('outfits'); if (p.style.display === 'block') closeOutfits(); else { refreshOutfitMarks(); p.style.display = 'block'; if (document.pointerLockElement) document.exitPointerLock(); } }
function closeOutfits() { $('outfits').style.display = 'none'; }
function setupFullscreen() {
  const el = document.documentElement, btn = $('fsBtn');
  const req = el.requestFullscreen || el.webkitRequestFullscreen, exit = document.exitFullscreen || document.webkitExitFullscreen;
  if (!req) { btn.style.display = 'none'; return; }
  btn.addEventListener('click', () => {
    const on = document.fullscreenElement || document.webkitFullscreenElement;
    try { const r = on ? exit.call(document) : req.call(el); if (r && r.catch) r.catch(() => toast('المتصفح لم يسمح بالشاشة الكاملة هنا', '#ffb3c1')); } catch (e) { toast('المتصفح لم يسمح بالشاشة الكاملة هنا', '#ffb3c1'); }
  });
  window.addEventListener('keydown', e => { if (e.code === 'KeyP') btn.click(); });
}

function setupCoopMenu(startGame) {
  const show = id => { for (const x of ['menuMain', 'coop', 'lobby']) $(x).style.display = x === id ? 'block' : 'none'; };
  const cb = $('coopBtn'); cb.disabled = false;
  let name = ''; try { name = localStorage.getItem('cl_name') || ''; } catch (e) {}
  $('pName').value = name;
  const getName = () => { const n = $('pName').value.trim().slice(0, 12) || 'لاعب'; try { localStorage.setItem('cl_name', n); } catch (e) {} return n; };
  const msg = t => { $('coopMsg').textContent = t; $('lobbyMsg').textContent = t; };
  const ui = {
    error: t => { msg(t); if ($('lobby').style.display === 'block' && !$('roomCode').dataset.ok) show('coop'); $('coopMsg').textContent = t; busy(false); },
    players: l => { $('plist').innerHTML = l.map((p, i) => `<div><b>${i === 0 ? 'المضيف' : 'لاعب'}</b> ${p.name.replace(/[<>&]/g, '')}</div>`).join(''); },
    code: c => { $('roomCode').textContent = c; $('roomCode').dataset.ok = 1; },
    started: () => startGame(),
    lost: () => {},
  };
  const busy = b => { $('mkRoom').disabled = b; $('joinRoom').disabled = b; };
  cb.addEventListener('click', () => { show('coop'); msg(''); });
  $('coopBack').addEventListener('click', () => show('menuMain'));
  $('mkRoom').addEventListener('click', async () => {
    busy(true); msg('جارٍ إنشاء الغرفة…');
    const ok = await createRoom(getName(), ui); busy(false);
    if (ok) { show('lobby'); $('lobbyStart').style.display = 'inline-block'; msg('بانتظار الأصدقاء… اضغط ابدأ حين يكتمل الجميع (بعد البدء لا ينضم أحد)'); }
  });
  $('joinRoom').addEventListener('click', async () => {
    const code = $('roomIn').value.trim().toUpperCase(); if (code.length < 4) { msg('اكتب رمز الغرفة'); return; }
    busy(true); msg('جارٍ الاتصال…');
    const ok = await joinRoom(code, getName(), ui); busy(false);
    if (ok) { show('lobby'); $('roomCode').textContent = code; $('lobbyStart').style.display = 'none'; msg('تم الانضمام. بانتظار المضيف ليبدأ اللعبة…'); }
  });
  $('lobbyStart').addEventListener('click', () => { if (startRoomGame()) startGame(); });
  $('lobbyLeave').addEventListener('click', leaveRoom);
  const share = `انضم إلى لعبتي CRIMINAL LIFE. رمز الغرفة: `;
  $('copyCode').addEventListener('click', () => { const c = $('roomCode').textContent; const done = () => msg('تم نسخ الرمز: ' + c); try { navigator.clipboard.writeText(c).then(done, () => msg('الرمز: ' + c)); } catch (e) { msg('الرمز: ' + c); } });
  $('shareCode').addEventListener('click', () => { const c = $('roomCode').textContent; if (navigator.share) navigator.share({ text: share + c }).catch(() => {}); else navigator.clipboard && navigator.clipboard.writeText(share + c).then(() => msg('تم نسخ الدعوة مع الرمز'), () => msg('الرمز: ' + c)); });
}

// the city is big: build it in stages and let the browser repaint in between so the page never looks frozen
const tick = text => { const m = $('loadmsg'); if (m && text) m.textContent = text; return new Promise(r => setTimeout(r, 0)); };
async function boot() {
  await tick('جارٍ تجهيز المدينة… 5%');
  fillHelp();
  initCore($('game'));
  initMaterials();
  reserved.push({ x: 12.5, z: 24, r: 9 }, { x: 0, z: 24, r: 6 }, { x: 60, z: 24, r: 9 });
  await tick('جارٍ بناء الشوارع والمباني… 12%');
  const groundMat = buildCity();
  await tick('جارٍ بناء البيت الأول… 30%');
  buildHouse(0, 8);
  buildJewelry(60, 12);
  for (let i = 0; i < houseLots.length; i++) {
    buildProcHouse(houseLots[i]);
    if (i % 3 === 2) await tick(`جارٍ بناء البيوت… ${30 + Math.round(i / houseLots.length * 30)}%`);
  }
  for (let i = 0; i < storeLots.length; i++) {
    buildStore(storeLots[i]);
    if (i % 3 === 2) await tick(`جارٍ بناء المتاجر… ${60 + Math.round(i / storeLots.length * 10)}%`);
  }
  await tick('جارٍ تجميع الشكل النهائي… 72%');
  flushBatches();
  await tick('جارٍ تجهيز السماء والأشخاص… 78%');
  initSky(groundMat);
  initControls();

  truck = new Truck(12.5, 24, 0, 0xd9382c);
  player = new Player(-3, 19);
  player.yaw = 0; cam.yaw = Math.PI;
  G.player = player; G.disguised = false; G.truck = truck;
  // the owner of the hand-made house sleeps in the bedroom
  new Resident({ x: -6.0, z: 4.5, floorY: 0.15, bedY: 0.15 + 0.745, yaw: Math.PI / 2, pose: 'lie' });
  for (let i = 0; i < (G.isMobile ? 10 : 18); i++) peds.push(new Pedestrian());
  for (let i = 0; i < (G.isMobile ? 5 : 8); i++) cars.push(new TrafficCar());
  G.traffic = cars; G.npcs = peds;
  initNet({ truck, player });
  setupOutfitUI(); setupFullscreen(); initMinimap(truck);

  // let furniture and loot settle before the player arrives (in small slices so the page stays alive)
  for (let i = 0; i < 48; i += 4) {
    for (let k = 0; k < 4; k++) G.world.step(1 / 60);
    await tick(`جارٍ تجهيز الفيزياء… ${80 + Math.round(i / 48 * 19)}%`);
  }
  G.noises.length = 0;

  window.__ready = true;
  const btn = $('startBtn'); btn.disabled = false; btn.textContent = 'ابدأ اللعب';
  $('loadmsg').textContent = G.isMobile ? 'لمس: العصا للحركة + الأزرار على اليمين' : 'انقر على الشاشة بعد البدء لتفعيل الماوس';
  const startGame = () => {
    initSound();
    $('start').style.display = 'none'; $('hud').style.display = 'block';
    started = true; last = performance.now();
    toast('ادخل أي بيت أو متجر. الأبواب المقفلة تُفتح بالضغط المطوّل على زر التفاعل', '#ffe9b8', 7000);
    toast('الضجيج العالي يوقظ أصحاب البيوت النائمين. تحرّك بهدوء', '#ffe9b8', 7000);
    toast('الشاحنة الحمراء على الممر. حمّل الغنائم في صندوقها', '#ffe9b8', 7000);
  };
  btn.textContent = 'لعب فردي';
  btn.addEventListener('click', startGame); window.__startGame = startGame;
  setupCoopMenu(startGame);
  $('helpBtn').addEventListener('click', () => { const h = $('help'); h.style.display = h.style.display === 'block' ? 'none' : 'block'; });
  window.__game = { G, player, truck };
  requestAnimationFrame(loop);
}

// show only what is near the player (houses' doors/drawers, loose items) so the frame rate stays high
function cullNearby() {
  const p = player.vehicle ? truck.body.position : player.pos();
  for (const c of G.cull) c.group.visible = Math.hypot(c.x - p.x, c.z - p.z) < c.r;
  for (const it of G.items) { const bp = it.body.position; it.mesh.visible = it.held || Math.abs(bp.x - p.x) < 55 && Math.abs(bp.z - p.z) < 55; }
}

function nearest(x, z) {
  let best = player, bd = 1e9;
  for (const q of G.players()) { const p = q.pos(); const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = q; } }
  return best;
}
// adaptive quality: if frames stay slow, step down resolution, then shadows
let slowT = 0, goodT = 0, frameN = 0;
function setQuality(q) {
  G.quality = q;
  const base = Math.min(window.devicePixelRatio, G.isMobile ? 1 : 1.25);
  G.renderer.setPixelRatio(q === 0 ? base : q === 1 ? Math.min(base, 1) : 0.75);
  G.renderer.setSize(window.innerWidth, window.innerHeight);
  G.noShadow = q >= 2;
}
function adaptQuality(dt) {
  frameN++;
  if (dt > 0.03) { slowT += dt; goodT = 0; } else { goodT += dt; slowT = Math.max(0, slowT - dt); }
  if (slowT > 2.5 && G.quality < 2) { setQuality(G.quality + 1); slowT = 0; }
  else if (goodT > 25 && G.quality > 0 && dt < 0.02) { setQuality(G.quality - 1); goodT = 0; slowT = 0; }
  G.renderer.shadowMap.autoUpdate = G.quality === 0 || (frameN & 1) === 0;
}

function loop(now) {
  requestAnimationFrame(loop);
  if (!started) { G.camera.position.set(-3, 6, 30); G.camera.lookAt(0, 3, 0); G.renderer.render(G.scene, G.camera); return; }
  const dt = Math.max(0.001, Math.min(0.05, (now - last) / 1000)); last = now;
  G.dt = dt; G.time += dt;
  pollInput();
  if (input.outfitPressed) toggleOutfits();

  // ----- gameplay before physics -----
  const guest = G.net.role === 'guest';
  player.preStep(dt, input, cam.yaw);
  if (guest) truck.updateTail(dt); else truck.update(dt, input);
  if (!guest) {
    for (const p of peds) { const q = nearest(p.x, p.z); G.actor = q === player ? null : q; p.update(dt, q); }
    G.actor = null;
    for (const c of cars) c.update(dt, nearest(c.x, c.z), cars);
    updateResidents(dt, player);
    updatePolice(dt);
  }
  updateNet(dt);
  animateCops(dt, player);
  updateDoors(dt);
  for (const a of G.animators || []) a(dt);

  try { G.world.step(1 / 60, dt, 2); }
  catch (e) { console.warn('physics', e); if (!G.stockBroadphase) { useStockBroadphase(); toast('تم تحويل الفيزياء للوضع الآمن', '#ffe9b8'); } else throw e; }

  // ----- after physics -----
  player.postStep(dt);
  truck.sync();
  updateItems(dt);
  updateInteract(dt, input, player);
  updateJewelry(dt);
  G.noises.length = 0;
  cullT -= dt; if (cullT <= 0) { cullT = 0.4; cullNearby(); }

  // suspicion cools down (faster when dressed like a citizen and not carrying loot)
  if (!G.alarm && !guest && !G.police.active) G.suspicion = Math.max(0, G.suspicion - dt * (G.disguised && !player.held ? 3.5 : 1.2));

  const focus = player.vehicle ? truck.body.position : player.pos();
  updateCamera(dt, focus, camBlock);
  updateSky(dt, new THREE.Vector3(focus.x, 0, focus.z));
  G.renderer.render(G.scene, G.camera);
  adaptQuality(dt);
  drawMinimap(player, truck, dt);

  // HUD
  const t = player.target;
  if (t && !player.held) showTip(t.it, t.it.def.mass > CARRY_MAX ? `${G.isMobile ? 'زر الإمساك:' : '[F]'} امسك واسحب (ثقيل — ${t.it.def.mass} كغ)` : `${G.isMobile ? 'زر الإمساك:' : '[F]'} احمل`);
  else if (player.held) showTip(player.held, (G.isMobile ? 'أفلت بزر الإمساك · ارمِ بزر الرمي · قرّب وأبعد بالسهمين · دوّر بزري التدوير' : '[F] أفلت · [G] ارمِ · [R/T] أبعد/قرّب · [Q/Z] دوّر'));
  else showTip(null);
  const bed = truck.bedValue();
  const o = OUTFITS.find(x => x.id === player.outfitId);
  $('sOutfit').textContent = (player.changeT > 0 ? 'يتغيّر…' : o.name) + (G.disguised ? ' (متنكر)' : '');
  { const pl = G.police, w = $('wanted'); const mine = (G.player.heat || 0) >= 20 || G.suspicion >= 20 && G.net.role === 'guest';
    const txt = pl.active ? (mine ? (pl.seen ? 'الشرطة تطاردك!' : 'الشرطة تبحث عنك…') : 'الشرطة تطارد مشتبهًا آخر') : (pl.eta > 0 ? 'الشرطة في الطريق' : '');
    if (w.textContent !== txt) { w.textContent = txt; w.style.display = txt ? 'block' : 'none'; } }
  updateHud({
    truck: `${money(bed.v)} (${bed.n})`,
    hand: player.held ? `${player.held.def.name} · ${money(player.held.value())}` : '—',
    clock: clockString(), clockKind: clockKind(),
    balance: player.down ? 0 : player.balance,
  });
}

boot().catch(e => { const el = $('err'); el.style.display = 'block'; el.textContent = 'Boot error: ' + (e.stack || e); const m = $('loadmsg'); if (m) m.textContent = 'تعذّر بناء المدينة: ' + (e.message || e); console.error(e); });
