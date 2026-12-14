// 사료 주문 화면 공용 함수
const API = window.SARYO_API;
async function api(a, params) {
  const q = new URLSearchParams(Object.assign({ a }, params || {}));
  const r = await fetch(API + '?' + q, { cache: 'no-store' });
  return r.json();
}
async function post(body) {
  // text/plain 으로 보내야 Apps Script가 사전요청(CORS) 없이 받음
  const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) });
  return r.json();
}
function el(tag, props, text) { const e = Object.assign(document.createElement(tag), props || {}); if (text != null) e.textContent = text; return e; }
function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function pad(n) { return String(n).padStart(2, '0'); }
function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
const WD = '일월화수목금토';
function fmtDay(d) { return (d.getMonth() + 1) + '/' + d.getDate() + '(' + WD[d.getDay()] + ')'; }
function fmtDue(d) { return fmtDay(d) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
// 서버와 같은 규칙: 평일 입고 전날 17:30, 일·월 입고 토요일 12:00 (공휴일 미반영)
function deadline(dateStr) {
  const [y, m, dd] = dateStr.split('-').map(Number);
  const d = new Date(y, m - 1, dd);
  const w = d.getDay();
  const t = addDays(d, w === 1 ? -2 : -1);
  if (w === 0 || w === 1) t.setHours(12, 0, 0, 0); else t.setHours(17, 30, 0, 0);
  return t;
}
let toastTimer;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.hidden = true, 3000);
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
