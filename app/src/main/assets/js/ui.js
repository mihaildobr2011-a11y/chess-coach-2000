// Общие мелочи интерфейса: переходы между экранами, кнопка «назад», окна, движки.
import { Engine } from './engine.js';

export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const screens = {};
const stack = [];
let cleanup = null;

export function register(name, fn) { screens[name] = fn; }

const TABS = [['home', 'home', 'Главная'], ['games', 'games', 'Партии'], ['puzzles', 'puzzles', 'Задачи'], ['play', 'play', 'Игра'], ['plan', 'plan', 'План']];

export function renderNav(active) {
  const nav = $('#nav');
  nav.innerHTML = TABS.map(([k, i, t]) => `<div data-k="${k}" class="${k === active ? 'on' : ''}">${icon(i)}${t}</div>`).join('');
  nav.onclick = e => {
    const d = e.target.closest('div[data-k]');
    if (d) { stack.length = 0; go(d.dataset.k); }
  };
}

export function go(name, params = {}, { replace = false } = {}) {
  if (replace && stack.length) stack.pop();
  stack.push({ name, params });
  show();
}

function show() {
  if (cleanup) { try { cleanup(); } catch { /* */ } cleanup = null; }
  const { name, params } = stack[stack.length - 1];
  const root = $('#app');
  root.innerHTML = '';
  window.scrollTo(0, 0);
  const tab = TABS.find(t => t[0] === name) ? name : (stack.slice().reverse().find(s => TABS.find(t => t[0] === s.name)) || {}).name;
  if (name !== 'login') renderNav(tab); else $('#nav').innerHTML = '';
  const r = screens[name](root, params);
  if (typeof r === 'function') cleanup = r;
}

export function refresh() { if (stack.length) show(); }

window.goBack = () => {
  if ($('.modal')) { closeModal(); return true; }
  if (stack.length > 1) { stack.pop(); show(); return true; }
  return false;
};

export function modal(html, onReady) {
  closeModal();
  const m = document.createElement('div');
  m.className = 'modal';
  m.innerHTML = `<div class="sheet">${html}<button class="full" style="margin-top:12px" data-close>Закрыть</button></div>`;
  m.onclick = e => { if (e.target === m || e.target.hasAttribute('data-close')) closeModal(); };
  document.body.appendChild(m);
  if (onReady) onReady(m);
  return m;
}
export function closeModal() { const m = $('.modal'); if (m) m.remove(); }

export function toast(t) {
  const d = document.createElement('div');
  d.textContent = t;
  d.style.cssText = 'position:fixed;left:50%;bottom:76px;transform:translateX(-50%);background:#0b0e14;border:1px solid #323B4F;padding:10px 14px;border-radius:10px;z-index:60;max-width:90%';
  document.body.appendChild(d);
  setTimeout(() => d.remove(), 2500);
}

let eng = null, bot = null;
export function engine() { return eng || (eng = new Engine()); }
export function botEngine() { return bot || (bot = new Engine()); }

export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const buzz = ms => { try { navigator.vibrate && navigator.vibrate(ms); } catch { /* */ } };

// Запрос к chess.com: в приложении — через Android (без ограничений CORS), в браузере — обычный fetch.
const pending = {};
let seq = 0;
window.__netDone = (id, code, body) => { const f = pending[id]; delete pending[id]; if (f) f({ code, body }); };
export function getJSON(url) {
  if (window.AndroidNet) {
    return new Promise((res, rej) => {
      const id = 'r' + (++seq);
      pending[id] = ({ code, body }) => {
        if (!code) return rej(new Error('fetch failed'));
        let j = null;
        try { j = JSON.parse(body); } catch { /* */ }
        res({ ok: code >= 200 && code < 300, status: code, json: async () => j });
      };
      window.AndroidNet.get(id, url);
    });
  }
  return fetch(url);
}

// Значки интерфейса (свои, линейные)
const P = {
  home: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 9.5V20h13V9.5"/><path d="M10 20v-5.5h4V20"/>',
  games: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6h1M4 12h1M4 18h1"/>',
  puzzles: '<path d="M4 4h6.5v2.2a1.8 1.8 0 1 0 3.6 0V4H20v6.2h-2.2a1.8 1.8 0 1 0 0 3.6H20V20H4z"/>',
  play: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.8 1.8M9.5 3h5M12 3v3"/>',
  plan: '<path d="M5 21V4"/><path d="M5 4.5h12l-2.5 4 2.5 4H5"/>',
  bulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V16h5v-.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z"/>',
  mind: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.3a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1.1.9-1.1 1.6v.6M12 16.8v.2"/>',
  first: '<path d="M6 5v14M18 6l-7 6 7 6"/>', prev: '<path d="M15 5l-7 7 7 7"/>',
  next: '<path d="M9 5l7 7-7 7"/>', last: '<path d="M18 5v14M6 6l7 6-7 6"/>',
  undo: '<path d="M9 7 4 12l5 5"/><path d="M4 12h10a4.5 4.5 0 0 1 0 9h-3"/>', gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
};
export const icon = (k, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${P[k] || ''}</svg>`;
