// Разбор партии: сводка (точность, рейтинг игры, оценки ходов, этапы, график) и просмотр по ходам.
import { Chess } from '../lib/chess.js';
import { Board } from './board.js';
import { Store } from './store.js';
import { register, go, refresh, $, $$, esc, icon } from './ui.js';
import { WEAK, evFromStored, CLASSES, CLASS_ORDER, accToRating } from './analysis.js';
import { winPct, evText } from './engine.js';
import { Jobs } from './app.js';

export const badge = (k, cls = '') => k && CLASSES[k] ? `<i class="cb cb-${k} ${cls}">${CLASSES[k].g}</i>` : '';
const num = i => `${Math.floor(i / 2) + 1}${i % 2 ? '...' : '.'}`;
const PH = [['opening', 'Дебют'], ['middlegame', 'Миттельшпиль'], ['endgame', 'Эндшпиль']];
const phaseCls = a => a === undefined ? null : a >= 90 ? 'best' : a >= 80 ? 'excellent' : a >= 70 ? 'good' : a >= 55 ? 'inacc' : a >= 40 ? 'mistake' : 'blunder';

function graph(a, cur = null) {
  const W = 340, H = 96, n = a.ev.length;
  if (n < 2) return '';
  const x = i => (W * i / (n - 1)).toFixed(1);
  const y = ev => (H - winPct(evFromStored(ev), 'w') / 100 * H).toFixed(1);
  let d = `M0,${H}`;
  a.ev.forEach((e, i) => { d += ` L${x(i)},${y(e)}`; });
  d += ` L${W},${H} Z`;
  const dots = (a.cls || []).map((k, i) => ['brilliant', 'great', 'miss', 'mistake', 'blunder'].includes(k)
    ? `<circle cx="${x(i + 1)}" cy="${y(a.ev[i + 1])}" r="3.2" class="gd gd-${k}"/>` : '').join('');
  const c = cur !== null ? `<line x1="${x(cur)}" x2="${x(cur)}" y1="0" y2="${H}" stroke="var(--acc)" stroke-width="1.5"/>` : '';
  return `<svg class="evgraph" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><rect width="${W}" height="${H}" fill="#3b3a38"/>
    <path d="${d}" fill="#f1f1ef"/><line x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}" stroke="#888" stroke-width=".6" stroke-dasharray="3 3"/>${dots}${c}</svg>`;
}

register('review', (root, { id, ply = null, tab = 'sum' }) => {
  const u = Store.u;
  const g = u.games.find(x => x.id === id);
  let a = u.analyses[id];
  if (a && a.v !== 2) {          // разбор старого формата — пересчитываем
    Store.update(x => { delete x.analyses[id]; });
    a = null;
  }
  if (!a || !a.sans) {
    if (g) Jobs.add([id], true);
    root.innerHTML = g ? `<h1>Разбор партии</h1><div class="card"><p class="row"><span class="spin"></span> Движок проверяет каждый ход</p><div class="bar"><i id="pp" style="width:0%"></i></div>
      <p class="mut">Обычно 30–90 секунд. Можно перейти на другой экран — разбор продолжится.</p></div>` : '<p>Партия не найдена.</p>';
    const lis = () => {
      const x = Store.u.analyses[id];
      if (x && x.v === 2) { refresh(); return; }
      if (Jobs.cur === id && $('#pp')) $('#pp').style.width = Jobs.pct * 100 + '%';
    };
    Jobs.listeners.add(lis);
    return () => Jobs.listeners.delete(lis);
  }
  const me = a.me, opp = me === 'w' ? 'b' : 'w';
  const names = { w: a.headers.White || 'Белые', b: a.headers.Black || 'Чёрные' };
  const elos = { w: a.headers.WhiteElo, b: a.headers.BlackElo };
  const tabs = `<div class="seg"><button data-t="sum" class="${tab === 'sum' ? 'on' : ''}">Сводка</button><button data-t="moves" class="${tab === 'moves' ? 'on' : ''}">Ходы</button></div>`;
  const head = `<div class="row sp"><h1>Разбор партии</h1>${a.url ? `<a href="${esc(a.url)}">chess.com</a>` : ''}</div>${tabs}`;

  if (tab === 'sum') {
    const col = c => `<div class="pl ${c === me ? 'me' : ''}"><div class="pn">${esc(names[c])}${elos[c] ? ` <small>${elos[c]}</small>` : ''}</div>
      <div class="pacc">${a.acc[c] != null ? a.acc[c].toFixed(1) : "—"}</div><small>точность</small>
      <div class="prt">${a.rating[c] ?? '—'}</div><small>игра на уровне</small></div>`;
    root.innerHTML = head + `
    <div class="card players">${col('w')}<div class="vs">${a.result === 'win' ? (me === 'w' ? '1–0' : '0–1') : a.result === 'lose' ? (me === 'w' ? '0–1' : '1–0') : '½–½'}</div>${col('b')}</div>
    <div class="card"><p style="margin:0">${esc(a.summary || '')}</p></div>
    <div class="card" id="gr" style="padding:8px">${graph(a)}</div>
    <div class="card"><table class="ctab">
      <tr><th></th><th>${esc(names.w)}</th><th>${esc(names.b)}</th></tr>
      ${CLASS_ORDER.map(k => `<tr><td><span class="ctl">${badge(k)} ${CLASSES[k].ru}</span></td><td class="n-${k}">${a.counts.w[k] || 0}</td><td class="n-${k}">${a.counts.b[k] || 0}</td></tr>`).join('')}
    </table></div>
    <div class="card"><table class="ctab ph">
      ${PH.map(([k, t]) => `<tr><td>${t}</td><td>${a.phases.w[k] !== undefined ? badge(phaseCls(a.phases.w[k])) + ' ' + a.phases.w[k] + '%' : '—'}</td><td>${a.phases.b[k] !== undefined ? badge(phaseCls(a.phases.b[k])) + ' ' + a.phases.b[k] + '%' : '—'}</td></tr>`).join('')}
    </table></div>
    <h2>Ключевые моменты</h2>
    <div class="card list">${a.mistakes.length ? a.mistakes.filter(m => m.sev !== 'inacc').concat(a.mistakes.filter(m => m.sev === 'inacc')).slice(0, 8).map(m => `<div class="it" data-ply="${m.ply}">${badge(m.cls || m.sev)}
      <div class="grow"><b>${num(m.ply)} ${esc(m.san)}</b> <span class="mut">лучше</span> <b>${esc(m.bestSan)}</b><br><small>${(m.weak || []).map(w => WEAK.find(x => x.k === w)?.ru).filter(Boolean).join(' · ')}</small></div></div>`).join('')
      : '<p class="mut">Серьёзных ошибок нет.</p>'}</div>
    <div class="row"><button class="grow" id="tomoves">${icon('eye')} Смотреть по ходам</button><button class="pri grow" id="train" ${a.mistakes.length ? '' : 'disabled'}>Решить свои ошибки</button></div>`;
    $$('.seg button').forEach(b => b.onclick = () => go('review', { id, tab: b.dataset.t }, { replace: true }));
    $('#tomoves').onclick = () => go('review', { id, tab: 'moves' }, { replace: true });
    $('#train').onclick = () => go('solve', { mode: 'game', gid: id });
    $$('.list .it').forEach(el => el.onclick = () => go('review', { id, tab: 'moves', ply: +el.dataset.ply + 1 }, { replace: true }));
    $('#gr').onclick = e => {
      const r = e.currentTarget.getBoundingClientRect();
      const k = Math.round((e.clientX - r.left - 8) / (r.width - 16) * (a.ev.length - 1));
      go('review', { id, tab: 'moves', ply: Math.max(0, Math.min(a.ev.length - 1, k)) }, { replace: true });
    };
    return;
  }

  // ---- по ходам
  const ch = new Chess();
  const fens = [ch.fen()], lasts = [null];
  for (const s of a.sans) { const m = ch.move(s); fens.push(ch.fen()); lasts.push({ from: m.from, to: m.to }); }
  const mine = {};
  for (const m of a.mistakes) mine[m.ply] = m;
  let k = ply !== null ? ply : 0;
  let showBest = true;
  root.innerHTML = head + `
  <div class="bwrap"><div class="evbar ${me === 'b' ? 'flip' : ''}"><i id="evb"></i></div><div id="bd"></div></div>
  <div class="row" style="margin-top:8px"><button id="b0">${icon('first')}</button><button id="bp" class="grow">${icon('prev')}</button><button id="bn" class="grow">${icon('next')}</button><button id="b9">${icon('last')}</button><button id="bb" title="Лучший ход">${icon('bulb')}</button></div>
  <div id="info"></div>
  <div id="gr2" style="margin-top:8px"></div>
  <div class="moves" id="mv"></div>`;
  $$('.seg button').forEach(b => b.onclick = () => go('review', { id, tab: b.dataset.t }, { replace: true }));
  const board = new Board($('#bd'), { orientation: me, canMove: () => false });
  const draw = () => {
    const c = k > 0 ? a.cls[k - 1] : null;
    board.badge = c && lasts[k] ? { sq: lasts[k].to, cls: c, glyph: CLASSES[c].g } : null;
    board.setFen(fens[k], lasts[k]);
    const ev = evFromStored(a.ev[k]);
    $('#evb').style.height = winPct(ev, 'w') + '%';
    const arrows = [];
    const prevBest = k > 0 ? a.best[k - 1] : '';
    const notBest = c && !['best', 'book', 'brilliant', 'great', 'forced'].includes(c);
    if (showBest && notBest && prevBest) arrows.push({ from: prevBest.slice(0, 2), to: prevBest.slice(2, 4), color: 'g' });
    board.setArrows(arrows);
    const m = k > 0 ? mine[k - 1] : null;
    let bestSan = '';
    if (notBest && prevBest) {
      try { bestSan = new Chess(fens[k - 1]).move({ from: prevBest.slice(0, 2), to: prevBest.slice(2, 4), promotion: prevBest[4] }).san; } catch { /* */ }
    }
    const who = k > 0 ? ((k - 1) % 2 === 0 ? 'w' : 'b') : null;
    $('#info').innerHTML = k === 0 ? `<div class="mline"><span class="mut">Начальная позиция</span><span class="ev">${evText(ev)}</span></div>`
      : `<div class="mline mline-${c}">${badge(c)}<div class="grow"><b>${num(k - 1)} ${esc(a.sans[k - 1])}</b> — ${CLASSES[c].ru.toLowerCase()}${who !== me ? ' <span class="mut">(соперник)</span>' : ''}
          ${bestSan ? `<br><span class="mut">Лучше:</span> <b>${esc(bestSan)}</b>` : ''}</div><span class="ev">${evText(ev)}</span></div>
        ${m ? `<div class="card" style="margin-top:6px"><p style="margin:0">${esc(m.text)}</p><button class="sm" id="solve1" style="margin-top:8px">Решить эту позицию</button></div>` : ''}`;
    if ($('#solve1')) $('#solve1').onclick = () => go('solve', { mode: 'one', gid: id, ply: m.ply });
    $('#gr2').innerHTML = graph(a, k);
    $('#mv').innerHTML = a.sans.map((s, i) => (i % 2 ? '' : `<span class="n">${i / 2 + 1}.</span>`)
      + `<span data-k="${i + 1}" class="${k === i + 1 ? 'cur' : ''} mc-${a.cls[i]}">${esc(s)}${['brilliant', 'great', 'inacc', 'mistake', 'miss', 'blunder'].includes(a.cls[i]) ? badge(a.cls[i], 'sm') : ''}</span>`).join('');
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
  $('#gr2').onclick = e => {
    const r = e.currentTarget.getBoundingClientRect();
    set(Math.round((e.clientX - r.left) / r.width * (a.ev.length - 1)));
  };
  draw();
});

export { accToRating };
