// Главный файл: вход по нику chess.com, главная, партии, разбор партии.
import { Chess } from '../lib/chess.js';
import { Board } from './board.js';
import { Store, today } from './store.js';
import { register, go, refresh, $, $$, esc, engine, modal, toast, getJSON } from './ui.js';
import { analyseGame, WEAK, evFromStored, THEME_RU } from './analysis.js';
import { winPct, evText } from './engine.js';
import { loadPuzzles, addCards, dueCards, puzzleRating, topWeakThemes } from './train.js';
import './puzzles.js';
import './play.js';
import './plan.js';

const API = 'https://api.chess.com/pub/player/';

// ---------------------------------------------------------------- загрузка партий с chess.com
function resultOf(r) {
  if (r === 'win') return 'win';
  if (['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'].includes(r)) return 'draw';
  return 'lose';
}

export async function fetchProfile(user) {
  const [st, arch] = await Promise.all([
    getJSON(API + user + '/stats').then(r => r.ok ? r.json() : {}),
    getJSON(API + user + '/games/archives').then(r => r.ok ? r.json() : { archives: [] }),
  ]);
  const games = [];
  const urls = (arch.archives || []).slice(-6).reverse();
  for (const url of urls) {
    const j = await getJSON(url).then(r => r.ok ? r.json() : { games: [] });
    for (const g of j.games || []) {
      if (g.rules !== 'chess' || !g.pgn) continue;
      const me = g.white.username.toLowerCase() === user ? 'w' : 'b';
      const my = me === 'w' ? g.white : g.black, op = me === 'w' ? g.black : g.white;
      const eco = (g.pgn.match(/\[ECOUrl "[^"]*\/openings\/([^"]+)"\]/) || [])[1] || '';
      games.push({
        id: g.uuid || g.url, url: g.url, pgn: g.pgn, end: g.end_time, tc: g.time_control, tclass: g.time_class, rated: g.rated,
        me, myRating: my.rating, opp: op.username, oppRating: op.rating, result: resultOf(my.result),
        opening: eco.replace(/-/g, ' ').replace(/\s\d.*$/, '').split(' ').slice(0, 5).join(' '),
      });
    }
    if (games.filter(g => g.tc === '600' || g.tc.startsWith('600+')).length >= 80) break;
  }
  games.sort((a, b) => b.end - a.end);
  return { rapid: st.chess_rapid?.last?.rating ?? null, best: st.chess_rapid?.best?.rating ?? null, games: games.slice(0, 300) };
}

export async function syncGames(force = false) {
  const u = Store.u;
  if (!u) return;
  if (!force && Date.now() - u.gamesAt < 20 * 60e3) return;
  const p = await fetchProfile(u.user);
  Store.update(x => {
    const bots = x.games.filter(g => g.bot);
    x.games = [...bots, ...p.games].sort((a, b) => b.end - a.end);
    x.rapid = p.rapid ?? x.rapid;
    x.best = p.best ?? x.best;
    x.gamesAt = Date.now();
  });
}

export const tenMin = g => g.tc === '600' || (g.tc || '').startsWith('600+');

// ---------------------------------------------------------------- очередь разборов (идёт в фоне)
export const Jobs = {
  queue: [], cur: null, pct: 0, listeners: new Set(),
  add(ids, front = false) {
    const u = Store.u;
    const fresh = ids.filter(id => !u.analyses[id] && id !== this.cur && !this.queue.includes(id));
    this.queue = front ? [...fresh, ...this.queue.filter(x => !fresh.includes(x))] : [...this.queue, ...fresh];
    this.run();
  },
  emit() { for (const f of this.listeners) f(); },
  async run() {
    if (this.cur) return;
    while (this.queue.length) {
      const id = this.queue.shift();
      const u = Store.u;
      const g = u.games.find(x => x.id === id);
      if (!g || u.analyses[id]) continue;
      this.cur = id; this.pct = 0; this.emit();
      try {
        const an = await analyseGame(engine(), g, g.me, {
          depth: u.settings.depth || 12,
          onProgress: p => { this.pct = p; this.emit(); },
        });
        Store.update(x => { x.analyses[id] = an; addCards(x, an); });
      } catch (e) { console.error(e); toast('Не получилось разобрать партию'); }
      this.cur = null; this.emit();
    }
  },
};

// ---------------------------------------------------------------- вход
register('login', root => {
  root.innerHTML = `
  <div style="text-align:center;padding-top:30px"><div style="font-size:64px">♛</div><h1>Шахматы 2000</h1>
  <p class="mut">Личный тренер: разбирает твои партии с chess.com, находит слабые места и даёт задачи именно на них.</p></div>
  <div class="card"><label>Твой ник на chess.com</label>
  <input id="nick" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="например, hikaru" style="margin:8px 0">
  <button class="pri full" id="enter">Войти</button>
  <p class="mut" style="font-size:13px">Пароль не нужен: партии на chess.com открыты всем. Приложение только читает их, ничего не меняет в аккаунте.</p>
  <p id="err" style="color:var(--bad)"></p></div>`;
  $('#enter').onclick = async () => {
    const nick = $('#nick').value.trim().toLowerCase();
    if (!/^[a-z0-9_-]{2,30}$/.test(nick)) { $('#err').textContent = 'Проверь ник: латинские буквы, цифры, _ и -'; return; }
    $('#enter').disabled = true; $('#enter').innerHTML = '<span class="spin"></span> Проверяю…';
    try {
      const r = await getJSON(API + nick);
      if (r.status === 404) throw new Error('Такого игрока нет на chess.com');
      if (!r.ok) throw new Error('chess.com не отвечает, попробуй позже');
      Store.setUser(nick);
      await syncGames(true);
      go('home', {}, { replace: true });
    } catch (e) {
      $('#err').textContent = e.message.includes('fetch') ? 'Нет интернета или chess.com недоступен' : e.message;
      $('#enter').disabled = false; $('#enter').textContent = 'Войти';
    }
  };
});

// ---------------------------------------------------------------- главная
export function weakProfile(u) {
  const an = Object.values(u.analyses).filter(a => a.mistakes);
  const score = {};
  const w = { blunder: 3, mistake: 2, inacc: 1 };
  for (const a of an) for (const m of a.mistakes) for (const k of m.weak || []) score[k] = (score[k] || 0) + w[m.sev];
  const n = Math.max(1, an.length);
  return { games: an.length, list: WEAK.map(c => ({ ...c, v: (score[c.k] || 0) / n })).sort((a, b) => b.v - a.v) };
}

function ratingChart(u) {
  const pts = u.games.filter(g => tenMin(g) && !g.bot && g.rated !== false).slice().reverse().map(g => ({ r: g.myRating, d: g.end }));
  if (pts.length < 2) return '';
  const W = 340, H = 150, P = 6;
  const lo = Math.min(...pts.map(p => p.r)) - 30, hi = Math.max(2000, ...pts.map(p => p.r)) + 20;
  const x = i => P + (W - 2 * P) * i / (pts.length - 1), y = r => H - 16 - (H - 26) * (r - lo) / (hi - lo);
  const path = pts.map((p, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(p.r).toFixed(1)).join('');
  return `<div style="position:relative" id="chartbox"><svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
    <line x1="0" x2="${W}" y1="${y(2000)}" y2="${y(2000)}" stroke="#E9C46A" stroke-dasharray="4 4" stroke-width="1"/>
    <text x="${W - 4}" y="${y(2000) - 4}" fill="#E9C46A" font-size="10" text-anchor="end">цель 2000</text>
    <path d="${path}" fill="none" stroke="#5B9BE0" stroke-width="2" vector-effect="non-scaling-stroke"/>
    <text x="2" y="${H - 3}" fill="#98A2B8" font-size="10">${pts.length} партий по 10 минут</text>
  </svg></div>`;
}

function bindChart(u) {
  const box = $('#chartbox');
  if (!box) return;
  const pts = u.games.filter(g => tenMin(g) && !g.bot && g.rated !== false).slice().reverse();
  box.onclick = e => {
    const r = box.getBoundingClientRect();
    const i = Math.round((e.clientX - r.left) / r.width * (pts.length - 1));
    const g = pts[Math.max(0, Math.min(pts.length - 1, i))];
    let t = $('.tip', box);
    if (!t) { t = document.createElement('div'); t.className = 'tip'; box.appendChild(t); }
    t.textContent = `${g.myRating} · ${new Date(g.end * 1000).toLocaleDateString('ru')} · ${g.result === 'win' ? 'победа' : g.result === 'draw' ? 'ничья' : 'поражение'}`;
    t.style.left = Math.min(r.width - 150, Math.max(0, e.clientX - r.left - 60)) + 'px';
    t.style.top = '0px';
  };
}

function streak(u) {
  let n = 0, d = new Date();
  for (;;) {
    const k = d.toISOString().slice(0, 10);
    const x = u.days[k];
    if (x && x.p + x.mine + x.calc >= 10) n++;
    else if (k !== today()) break;
    d.setDate(d.getDate() - 1);
    if (n > 3650) break;
  }
  return n;
}

register('home', root => {
  const u = Store.u;
  if (!u) { go('login', {}, { replace: true }); return; }
  const r = u.rapid;
  const prof = weakProfile(u);
  const due = dueCards(u).length;
  const day = u.days[today()] || { p: 0, ok: 0, mine: 0, calc: 0, games: 0 };
  const unanalysed = u.games.filter(g => tenMin(g) && !u.analyses[g.id]).slice(0, 10);
  const plan = [
    prof.games < 3
      ? { done: false, t: 'Разбери свои последние 10 партий — так я узнаю твои слабые места', act: 'batch' }
      : { done: due === 0 || day.mine >= 5, t: `Задачи из твоих ошибок: ${due ? due + ' ждут повторения' : 'на сегодня всё'}`, act: 'mine' },
    { done: day.p >= 15, t: `15 задач на слабые темы (${day.p}/15)`, act: 'weak' },
    { done: day.calc >= 3, t: `3 задачи «Считай в уме» (${day.calc}/3)`, act: 'calc' },
    { done: day.games >= 1, t: 'Сыграй партию 10 минут и сразу разбери её', act: 'play' },
  ];
  const left = r ? Math.max(0, 2000 - r) : null;
  root.innerHTML = `
  <div class="row sp"><h1>Привет, ${esc(u.user)}!</h1><button class="sm" id="out">Сменить ник</button></div>
  <div class="card">
    <div class="row sp"><div><small>Рейтинг рапид chess.com</small><div class="big">${r ?? '—'}</div></div>
    <div style="text-align:right"><small>Цель</small><div class="big" style="color:var(--acc)">2000</div></div></div>
    <div class="bar"><i style="width:${r ? Math.min(100, r / 20) : 0}%"></i></div>
    <p class="mut">${r ? (left ? `Осталось +${left}. ` : 'Цель достигнута! 🏆 ') : 'Сыграй рапид на chess.com, чтобы появился рейтинг. '}${u.best ? 'Лучший: ' + u.best : ''}</p>
    ${ratingChart(u)}
  </div>
  <div class="card"><div class="row sp"><h2 style="margin:0">План на сегодня</h2><small>🔥 серия: ${streak(u)} дн.</small></div>
    ${plan.map((p, i) => `<div class="check ${p.done ? 'done' : ''}" data-i="${i}"><div class="bx">${p.done ? '✓' : ''}</div><div class="grow">${p.t}</div></div>`).join('')}
  </div>
  <div class="card" id="jobs"></div>
  <div class="card"><h2 style="margin-top:0">Твои слабые места</h2>
    ${prof.games ? `<p class="mut">По ${prof.games} разобранным партиям. Чем длиннее полоса — тем больше очков теряешь здесь.</p>
      ${prof.list.slice(0, 6).map((c, i) => `<div class="weak ${i === 0 ? 'top' : ''}"><div class="row sp"><span>${c.ru}</span><small>${c.v.toFixed(1)}</small></div>
      <div class="bar"><i style="width:${Math.min(100, c.v / Math.max(0.01, prof.list[0].v) * 100)}%"></i></div></div>`).join('')}
      <p><b>Главное сейчас:</b> ${prof.list[0].tip}</p>
      <p class="mut">Темы задач для тебя: ${topWeakThemes(u, 5).map(t => `<span class="tag warn">${THEME_RU[t]}</span>`).join('')}</p>`
      : `<p class="mut">Пока не знаю. Разбери несколько партий — и здесь появится честный список, где ты теряешь очки.</p>`}
    ${unanalysed.length ? `<button class="pri full" id="batch">Разобрать последние ${unanalysed.length} партий по 10 минут</button>` : ''}
  </div>
  <div class="card"><div class="row sp"><span>Рейтинг в задачах</span><b>${puzzleRating(u)}</b></div>
  <div class="row sp"><span>Сегодня задач решено</span><b>${day.ok}/${day.p + day.mine + day.calc}</b></div></div>
  <button class="full" id="sync">Обновить партии с chess.com</button>`;
  $('#out').onclick = () => { Store.logout(); go('login', {}, { replace: true }); };
  const batch = () => {
    if (!unanalysed.length) { go('games'); return; }
    Jobs.add(unanalysed.map(g => g.id));
    toast('Разбор начат — можно решать задачи, он идёт в фоне');
  };
  if ($('#batch')) $('#batch').onclick = batch;
  $$('.check').forEach(el => el.onclick = () => {
    const a = plan[+el.dataset.i].act;
    if (a === 'batch') batch();
    else if (a === 'play') go('play');
    else go('solve', { mode: a });
  });
  $('#sync').onclick = async () => {
    $('#sync').innerHTML = '<span class="spin"></span> Обновляю…';
    try { await syncGames(true); refresh(); } catch { toast('Нет связи с chess.com'); $('#sync').textContent = 'Обновить партии с chess.com'; }
  };
  bindChart(u);
  const showJobs = () => {
    const el = $('#jobs');
    if (!el) return;
    if (!Jobs.cur && !Jobs.queue.length) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    el.innerHTML = `<div class="row sp"><span><span class="spin"></span> Разбираю партии: осталось ${Jobs.queue.length + (Jobs.cur ? 1 : 0)}</span><small>${Math.round(Jobs.pct * 100)}%</small></div><div class="bar" style="margin-top:8px"><i style="width:${Jobs.pct * 100}%"></i></div>`;
  };
  let wasBusy = !!Jobs.cur;
  const lis = () => { showJobs(); const busy = !!Jobs.cur || Jobs.queue.length > 0; if (wasBusy && !busy) refresh(); wasBusy = busy; };
  Jobs.listeners.add(lis);
  showJobs();
  syncGames().then(() => { if (Store.u && Store.u.gamesAt !== u.gamesAt) refresh(); }).catch(() => {});
  return () => Jobs.listeners.delete(lis);
});

// ---------------------------------------------------------------- список партий
register('games', (root, { f = 'ten' } = {}) => {
  const u = Store.u;
  if (!u) { go('login', {}, { replace: true }); return; }
  const list = u.games.filter(g => f === 'ten' ? tenMin(g) && !g.bot : f === 'bot' ? g.bot : g.tclass === 'rapid' || g.bot).slice(0, 100);
  const resRu = { win: 'Победа', lose: 'Поражение', draw: 'Ничья' };
  root.innerHTML = `<h1>Партии</h1>
  <div class="row wrapf">${[['ten', '10 минут'], ['all', 'Все рапид'], ['bot', 'С ботом']].map(([k, t]) => `<button class="sm ${k === f ? 'pri' : ''}" data-f="${k}">${t}</button>`).join('')}</div>
  <div class="card list">${list.length ? list.map(g => {
    const a = u.analyses[g.id];
    const n = a ? a.mistakes.filter(m => m.sev === 'blunder').length : 0;
    return `<div class="it" data-id="${esc(g.id)}"><span class="dot res-${g.result}"></span><div class="grow">
      <div><b>${esc(g.opp)}</b> <small>(${g.oppRating ?? '?'})</small></div>
      <small>${resRu[g.result]} · ${g.me === 'w' ? 'белыми' : 'чёрными'} · ${new Date(g.end * 1000).toLocaleDateString('ru')}${g.opening ? ' · ' + esc(g.opening) : ''}</small></div>
      ${a ? `<div style="text-align:right"><b>${a.acc[g.me]}%</b><br><small>${n ? n + ' зевк.' : 'точность'}</small></div>` : (Jobs.cur === g.id || Jobs.queue.includes(g.id)) ? '<span class="spin"></span>' : '<small>разобрать ›</small>'}</div>`;
  }).join('') : '<p class="mut">Партий нет. Сыграй на chess.com или с ботом во вкладке «Игра».</p>'}</div>`;
  $$('button[data-f]').forEach(b => b.onclick = () => go('games', { f: b.dataset.f }, { replace: true }));
  $$('.it').forEach(el => el.onclick = () => {
    const id = el.dataset.id;
    if (!Store.u.analyses[id]) Jobs.add([id], true);
    go('review', { id });
  });
});

// ---------------------------------------------------------------- разбор одной партии
register('review', (root, { id, ply = null }) => {
  const u = Store.u;
  const g = u.games.find(x => x.id === id);
  const a = u.analyses[id];
  if (!a || !a.sans) {
    if (!a && g) Jobs.add([id], true);
    root.innerHTML = `<h1>Разбор партии</h1><div class="card"><p><span class="spin"></span> Движок смотрит каждый ход…</p><div class="bar"><i id="pp" style="width:0%"></i></div>
      <p class="mut">Обычно это 20–60 секунд. Можно уйти на другой экран — разбор продолжится.</p></div>`;
    if (!g) root.innerHTML = '<p>Партия не найдена.</p>';
    const lis = () => {
      if (Store.u.analyses[id]) { refresh(); return; }
      if (Jobs.cur === id && $('#pp')) $('#pp').style.width = Jobs.pct * 100 + '%';
    };
    Jobs.listeners.add(lis);
    return () => Jobs.listeners.delete(lis);
  }
  const me = a.me;
  const ch = new Chess();
  const fens = [ch.fen()], lasts = [null];
  for (const s of a.sans) { const m = ch.move(s); fens.push(ch.fen()); lasts.push({ from: m.from, to: m.to }); }
  const mine = {};
  for (const m of a.mistakes) mine[m.ply] = m;
  let k = ply !== null ? ply : 0;
  let showBest = true;
  const sym = { blunder: '??', mistake: '?', inacc: '?!' };
  const cnt = s => a.mistakes.filter(m => m.sev === s).length;
  root.innerHTML = `
  <div class="row sp"><h1>Разбор</h1>${a.url ? `<a href="${esc(a.url)}">открыть на chess.com</a>` : ''}</div>
  <div class="card row sp"><div><small>Твоя точность</small><div class="big">${a.acc[me]}%</div></div>
    <div><small>Соперник</small><div class="big mut">${a.acc[me === 'w' ? 'b' : 'w']}%</div></div>
    <div style="text-align:right"><span class="m-blunder">${cnt('blunder')} ??</span><br><span class="m-mistake">${cnt('mistake')} ?</span><br><span class="m-inacc">${cnt('inacc')} ?!</span></div></div>
  <div class="bwrap"><div class="evbar ${me === 'b' ? 'flip' : ''}"><i id="evb"></i></div><div id="bd"></div></div>
  <div class="row" style="margin-top:8px"><button id="b0">⏮</button><button id="bp" class="grow">◀</button><button id="bn" class="grow">▶</button><button id="b9">⏭</button><button id="bb" class="sm">💡</button></div>
  <div id="info"></div>
  <div class="moves" id="mv"></div>
  <h2>Твои ошибки (${a.mistakes.length})</h2>
  <div class="card list">${a.mistakes.length ? a.mistakes.map(m => `<div class="it" data-ply="${m.ply}"><span class="m-${m.sev}" style="width:34px">${sym[m.sev]}</span>
    <div class="grow"><b>${Math.floor(m.ply / 2) + 1}${m.ply % 2 ? '...' : '.'} ${esc(m.san)}</b> → лучше <b>${esc(m.bestSan)}</b><br><small>${(m.weak || []).map(w => WEAK.find(x => x.k === w)?.ru).filter(Boolean).join(' · ')}</small></div></div>`).join('') : '<p>Ошибок не найдено — отличная партия! 👏</p>'}</div>
  <button class="pri full" id="train" ${a.mistakes.length ? '' : 'disabled'}>Решить свои ошибки как задачи</button>`;
  const board = new Board($('#bd'), { orientation: me, canMove: () => false });
  const draw = () => {
    board.setFen(fens[k], lasts[k]);
    const ev = evFromStored(a.ev[k]);
    $('#evb').style.height = winPct(ev, 'w') + '%';
    const arrows = [];
    const m = k > 0 ? mine[k - 1] : null;
    if (showBest && m && m.best) arrows.push({ from: m.best.slice(0, 2), to: m.best.slice(2, 4), color: 'g' });
    else if (showBest && k < a.best.length && a.best[k] && !m) arrows.push({ from: a.best[k].slice(0, 2), to: a.best[k].slice(2, 4), color: 'b' });
    board.setArrows(arrows);
    const mark = k > 0 ? a.marks[k - 1] : null;
    $('#info').innerHTML = m ? `<div class="status bad"><span class="m-${m.sev}">${esc(m.san)}${sym[m.sev]}</span> · оценка ${m.evB} → ${m.evA}<br><span style="font-weight:400">${esc(m.text)}</span>
        <div class="row" style="margin-top:8px"><button class="sm" id="solve1">Решить эту позицию</button></div></div>`
      : `<div class="status"><span class="mut">${k ? (Math.floor((k - 1) / 2) + 1) + ((k - 1) % 2 ? '...' : '.') + ' ' + esc(a.sans[k - 1]) : 'Начало'}${mark ? ' ' + sym[mark] + ' (ошибка соперника)' : ''}</span> · оценка ${evText(ev)}${showBest && a.best[k] ? ' · синяя стрелка — лучший ход' : ''}</div>`;
    if ($('#solve1')) $('#solve1').onclick = () => go('solve', { mode: 'one', gid: id, ply: m.ply });
    $('#mv').innerHTML = a.sans.map((s, i) => (i % 2 ? '' : `<span class="n">${i / 2 + 1}.</span>`) + `<span data-k="${i + 1}" class="${k === i + 1 ? 'cur' : ''} ${a.marks[i] ? 'm-' + a.marks[i] : ''}">${esc(s)}${a.marks[i] ? sym[a.marks[i]] : ''}</span>`).join('');
    const cur = $('#mv .cur');
    if (cur) cur.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };
  const set = x => { k = Math.max(0, Math.min(fens.length - 1, x)); draw(); };
  $('#b0').onclick = () => set(0);
  $('#bp').onclick = () => set(k - 1);
  $('#bn').onclick = () => set(k + 1);
  $('#b9').onclick = () => set(fens.length - 1);
  $('#bb').onclick = () => { showBest = !showBest; draw(); };
  $('#mv').onclick = e => { const s = e.target.closest('span[data-k]'); if (s) set(+s.dataset.k); };
  $$('.list .it').forEach(el => el.onclick = () => { set(+el.dataset.ply + 1); window.scrollTo({ top: 0, behavior: 'smooth' }); });
  $('#train').onclick = () => go('solve', { mode: 'game', gid: id });
  draw();
});

// ---------------------------------------------------------------- старт
async function start() {
  loadPuzzles().catch(e => console.error(e));
  if (Store.u) go('home'); else go('login');
}
start();

export { Board, today, refresh };
