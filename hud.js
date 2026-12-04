// hud.js — on-screen information
import { G } from 'app/core';
const $ = id => document.getElementById(id);
export const RARITY = {
  'شائع': '#cfd8dc', 'غير شائع': '#5ee08a', 'نادر': '#58b6ff', 'نادر جدًا': '#c77dff', 'أسطوري': '#ffc94a',
};
export function toast(msg, color = '#fff8ec', ms = 2600) {
  const el = document.createElement('div');
  el.className = 'toast panel'; el.textContent = msg; el.style.color = color;
  $('toasts').appendChild(el);
  setTimeout(() => el.remove(), ms);
  while ($('toasts').children.length > 4) $('toasts').firstChild.remove();
}
export const money = v => '$' + Math.round(v).toLocaleString('en-US');

let lastTip = '', lastKind = '';
export function showTip(item, hint) {
  const el = $('tip');
  if (!item) { if (lastTip) { el.style.display = 'none'; lastTip = ''; } return; }
  const d = item.def;
  const html = `<div class="nm" style="color:${RARITY[d.rarity]}">${d.name}</div>
    <div class="meta"><span>القيمة <b>${money(item.value())}</b></span><span>الوزن <b>${d.mass} كغ</b></span>
    <span>الحجم <b>${d.sizeName}</b></span><span>الندرة <b style="color:${RARITY[d.rarity]}">${d.rarity}</b></span>
    <span>الحالة <b>${Math.round(item.health)}%</b></span>${d.breakable ? '<span style="color:#ff8fa3">قابل للكسر</span>' : ''}</div>
    <div class="hint">${hint}</div>`;
  if (html !== lastTip) { el.innerHTML = html; lastTip = html; }
  el.style.display = 'block';
}
export function showPrompt(text, progress = -1) {
  const el = $('prompt');
  if (!text) { el.style.display = 'none'; return; }
  el.style.display = 'block';
  $('promptTxt').textContent = text;
  const bar = el.querySelector('.bar');
  bar.style.display = progress >= 0 ? 'block' : 'none';
  if (progress >= 0) $('promptBar').style.width = (progress * 100).toFixed(0) + '%';
}
export function updateHud({ truck, hand, clock, clockKind, balance }) {
  $('sTruck').textContent = truck;
  $('sHand').textContent = hand;
  $('sLost').textContent = money(G.lostValue);
  const sus = G.net.role === 'guest' ? G.suspicion : (G.player ? (G.player.heat || 0) : G.suspicion);   // your own suspicion, not the room's
  $('sSus').textContent = Math.round(sus) + '%';
  $('susBar').style.width = Math.min(100, sus) + '%';
  $('clkTxt').textContent = clock;
  if (clockKind !== lastKind) { lastKind = clockKind; $('clkIcon').setAttribute('href', '#i-' + clockKind); }
  $('alarm').style.display = G.alarm ? 'block' : 'none';
  const b = $('bal');
  if (balance < 99) { b.style.display = 'block'; $('balBar').style.width = Math.max(0, balance) + '%'; b.firstChild.textContent = balance <= 0 ? 'سقطت! (اضغط قفز للنهوض)' : 'التوازن'; }
  else b.style.display = 'none';
}
