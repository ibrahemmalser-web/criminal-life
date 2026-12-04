// controls.js — keyboard + mouse (PC) and virtual joystick + buttons + touch-look (phone), plus the follow camera
import { THREE, G, clamp } from 'app/core';

export const input = {
  move: { x: 0, y: 0 }, sprint: false, push: false, pull: false, rotL: false, rotR: false, jump: false,
  jumpPressed: false, outfitPressed: false, grabPressed: false, dropPressed: false, throwPressed: false, interactPressed: false, interactHeld: false, hornPressed: false,
};
export const cam = { yaw: Math.PI, pitch: 0.35, dist: 5.2 };
const keys = new Set();
const edge = { outfit: false, jump: false, grab: false, drop: false, throw: false, interact: false, horn: false };

export const HELP = [
  ['W A S D', 'الحركة'], ['الماوس', 'تحريك الكاميرا (انقر على الشاشة أولًا)'], ['Shift', 'ركض'], ['مسافة', 'قفز / نهوض بعد السقوط / فرامل'],
  ['F  أو  زر الماوس الأيسر', 'إمساك الغرض / إفلاته'], ['E', 'تفاعل: أبواب، أدراج، خزائن (اضغط مطولًا لفك الأقفال)'],
  ['R / T', 'دفع الغرض بعيدًا / سحبه نحوك'], ['Q / Z', 'تدوير الغرض أثناء حمله'], ['G', 'رمي الغرض'], ['H', 'بوق السيارة'], ['C', 'تغيير الملابس (للتنكر)'], ['عجلة الماوس', 'تقريب الكاميرا'],
];

function setupKeyboard() {
  window.addEventListener('keydown', e => {
    if (e.repeat) { keys.add(e.code); return; }
    keys.add(e.code);
    if (e.code === 'Space') { edge.jump = true; e.preventDefault(); }
    if (e.code === 'KeyF') edge.grab = true;
    if (e.code === 'KeyX') edge.drop = true;
    if (e.code === 'KeyG') edge.throw = true;
    if (e.code === 'KeyE') edge.interact = true;
    if (e.code === 'KeyH') edge.horn = true;
    if (e.code === 'KeyC') edge.outfit = true;
  });
  window.addEventListener('keyup', e => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());
  const canvas = G.renderer.domElement;
  canvas.addEventListener('click', () => { if (!G.isMobile && document.pointerLockElement !== canvas) canvas.requestPointerLock?.(); });
  window.addEventListener('mousemove', e => {
    if (document.pointerLockElement !== canvas) return;
    cam.yaw -= e.movementX * 0.0028; cam.pitch = clamp(cam.pitch + e.movementY * 0.0024, -0.35, 1.25);
  });
  window.addEventListener('mousedown', e => { if (document.pointerLockElement === canvas && e.button === 0) edge.grab = true; });
  window.addEventListener('wheel', e => { cam.dist = clamp(cam.dist + Math.sign(e.deltaY) * 0.5, 2.8, 9); }, { passive: true });
}

function setupTouch() {
  const joy = document.getElementById('joy'), knob = document.getElementById('knob');
  let joyId = null, cx = 0, cy = 0;
  const upd = (t) => {
    let dx = t.clientX - cx, dy = t.clientY - cy; const l = Math.hypot(dx, dy), R = 55;
    if (l > R) { dx = dx / l * R; dy = dy / l * R; }
    knob.style.transform = `translate(${dx}px,${dy}px)`;
    input.move.x = dx / R; input.move.y = -dy / R;
    input.sprint = l > R * 0.95 ? true : sprintToggle;
  };
  let sprintToggle = false;
  joy.addEventListener('touchstart', e => { e.preventDefault(); const t = e.changedTouches[0]; joyId = t.identifier; const r = joy.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; upd(t); }, { passive: false });
  joy.addEventListener('touchmove', e => { e.preventDefault(); for (const t of e.changedTouches) if (t.identifier === joyId) upd(t); }, { passive: false });
  const end = e => { for (const t of e.changedTouches) if (t.identifier === joyId) { joyId = null; knob.style.transform = ''; input.move.x = input.move.y = 0; input.sprint = sprintToggle; } };
  joy.addEventListener('touchend', end); joy.addEventListener('touchcancel', end);

  // action buttons
  const hold = { push: 'push', pull: 'pull', rotL: 'rotL', rotR: 'rotR' };
  document.querySelectorAll('.mb').forEach(btn => {
    const k = btn.dataset.k;
    const down = e => {
      e.preventDefault();
      if (hold[k]) input[hold[k]] = true;
      else if (k === 'grab') edge.grab = true;
      else if (k === 'jump') { edge.jump = true; input.jump = true; }
      else if (k === 'throw') edge.throw = true;
      else if (k === 'interact') { edge.interact = true; input.interactHeld = true; }
      else if (k === 'sprint') { sprintToggle = !sprintToggle; btn.classList.toggle('on', sprintToggle); input.sprint = sprintToggle; }
    };
    const up = e => { e.preventDefault(); if (hold[k]) input[hold[k]] = false; if (k === 'interact') input.interactHeld = false; if (k === 'jump') input.jump = false; };
    btn.addEventListener('touchstart', down, { passive: false }); btn.addEventListener('touchend', up, { passive: false }); btn.addEventListener('touchcancel', up, { passive: false });
  });

  // touch look: any touch that is not on joystick/buttons
  const lookTouches = new Map();
  const canvas = G.renderer.domElement;
  canvas.addEventListener('touchstart', e => { for (const t of e.changedTouches) lookTouches.set(t.identifier, { x: t.clientX, y: t.clientY }); }, { passive: true });
  canvas.addEventListener('touchmove', e => {
    for (const t of e.changedTouches) { const p = lookTouches.get(t.identifier); if (!p) continue; cam.yaw -= (t.clientX - p.x) * 0.006; cam.pitch = clamp(cam.pitch + (t.clientY - p.y) * 0.005, -0.35, 1.25); p.x = t.clientX; p.y = t.clientY; }
  }, { passive: true });
  const e2 = e => { for (const t of e.changedTouches) lookTouches.delete(t.identifier); };
  canvas.addEventListener('touchend', e2); canvas.addEventListener('touchcancel', e2);
  document.getElementById('mobile').style.display = 'block';
}

export function initControls() {
  setupKeyboard();
  if (G.isMobile) setupTouch();
}

// call once per frame
export function pollInput() {
  if (!G.isMobile) {
    const k = c => keys.has(c);
    input.move.x = (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0);
    input.move.y = (k('KeyW') || k('ArrowUp') ? 1 : 0) - (k('KeyS') || k('ArrowDown') ? 1 : 0);
    const l = Math.hypot(input.move.x, input.move.y); if (l > 1) { input.move.x /= l; input.move.y /= l; }
    input.sprint = k('ShiftLeft') || k('ShiftRight');
    input.push = k('KeyR'); input.pull = k('KeyT'); input.rotL = k('KeyQ'); input.rotR = k('KeyZ');
    input.jump = k('Space'); input.interactHeld = k('KeyE');
  }
  input.jumpPressed = edge.jump; input.grabPressed = edge.grab; input.dropPressed = edge.drop;
  input.throwPressed = edge.throw; input.interactPressed = edge.interact; input.hornPressed = edge.horn; input.outfitPressed = edge.outfit; edge.outfit = false;
  edge.jump = edge.grab = edge.drop = edge.throw = edge.interact = edge.horn = false;
}

// follow camera with simple wall avoidance
const _t = new THREE.Vector3(), _d = new THREE.Vector3();
export function updateCamera(dt, focus, raycastBlock) {
  const dist = cam.dist * (G.player && G.player.vehicle ? 1.6 : 1);
  _t.set(focus.x, focus.y + 1.5, focus.z);
  const cp = Math.cos(cam.pitch);
  _d.set(Math.sin(cam.yaw) * cp, Math.sin(cam.pitch), Math.cos(cam.yaw) * cp);
  let d = dist;
  if (raycastBlock) d = Math.min(d, raycastBlock(_t, _d, dist));
  G.camera.position.copy(_t).addScaledVector(_d, d);
  G.camera.lookAt(_t);
}
