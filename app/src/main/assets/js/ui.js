// Общие мелочи интерфейса: переходы между экранами, кнопка «назад», окна, движки.
import { Engine } from './engine.js';

export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const screens = {};
const stack = [];
let cleanup = null;

export function register(name, fn) { screens[name] = fn; }

const TABS = [['home', '🏠', 'Главная'], ['games', '📋', 'Партии'], ['puzzles', '🧩', 'Задачи'], ['play', '♟️', 'Игра'], ['plan', '🎯', 'План']];

export function renderNav(active) {
  const nav = $('#nav');
  nav.innerHTML = TABS.map(([k, i, t]) => `<div data-k="${k}" class="${k === active ? 'on' : ''}"><b>${i}</b>${t}</div>`).join('');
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
