// Партия 10 минут против движка нужной силы, потом — сразу разбор.
import { Chess } from '../lib/chess.js';
import { Board, uciToMove } from './board.js';
import { Store } from './store.js';
import { register, go, refresh, $, $$, botEngine, modal, closeModal, buzz, sleep, icon } from './ui.js';
import { THINK } from './puzzles.js';
import { Jobs } from './app.js';

const LEVELS = [800, 1000, 1200, 1400, 1600, 1800, 2000, 2200];
let G = null;   // текущая партия (живёт, даже если уйти на другой экран)

function botOptions(elo) {
  if (elo >= 1320) return { 'Skill Level': 20, UCI_LimitStrength: 'true', UCI_Elo: elo };
  return { UCI_LimitStrength: 'false', 'Skill Level': elo <= 800 ? 0 : elo <= 1000 ? 2 : 5 };
}

const fmt = s => {
  s = Math.max(0, s);
  const m = Math.floor(s / 60), sec = s - m * 60;
  return s < 20 ? `${m}:${sec.toFixed(1).padStart(4, '0')}` : `${m}:${String(Math.floor(sec)).padStart(2, '0')}`;
};
const clk = s => { const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = (s % 60).toFixed(1); return `[%clk ${h}:${String(m).padStart(2, '0')}:${x.padStart(4, '0')}]`; };

function newGame(elo, color) {
  G = {
    elo, me: color, ch: new Chess(), clock: { w: 600, b: 600 }, turnStart: performance.now(), over: null, last: null,
    clocks: [], timer: null, thinking: false, id: 'bot_' + Date.now(),
  };
  G.timer = setInterval(tick, 100);
  if (G.ch.turn() !== G.me) botMove();
}

function left(c) {
  if (!G) return 0;
  return G.ch.turn() === c && !G.over ? G.clock[c] - (performance.now() - G.turnStart) / 1000 : G.clock[c];
}

function tick() {
  if (!G || G.over) return;
  const c = G.ch.turn();
  if (left(c) <= 0) { G.clock[c] = 0; end(c === G.me ? 'lose' : 'win', 'время вышло'); return; }
  drawClocks();
}

function drawClocks() {
  const top = $('#ctop'), bot = $('#cbot');
  if (!top || !G) return;
  const opp = G.me === 'w' ? 'b' : 'w';
  for (const [el, c] of [[top, opp], [bot, G.me]]) {
    const s = left(c);
    el.textContent = fmt(s);
    el.className = 'clock' + (G.ch.turn() === c && !G.over ? ' on' : '') + (s < 30 ? ' low' : '');
  }
}

function applyMove(mv) {
  const c = G.ch.turn();
  const m = G.ch.move(mv);
  G.clock[c] = Math.max(0, G.clock[c] - (performance.now() - G.turnStart) / 1000);
  G.ch.setComment(clk(G.clock[c]));
  G.turnStart = performance.now();
  G.last = { from: m.from, to: m.to };
  if (G.ch.isCheckmate()) end(c === G.me ? 'win' : 'lose', 'мат');
  else if (G.ch.isDraw() || G.ch.isStalemate()) end('draw', G.ch.isStalemate() ? 'пат' : 'ничья');
  render();
  return m;
}

async function botMove() {
  if (!G || G.over || G.thinking) return;
  G.thinking = true;
  const g = G;
  const t = Math.min(3000, Math.max(300, left(g.ch.turn()) / 35 * 1000));
  const r = await botEngine().analyse(g.ch.fen(), { movetime: Math.round(t), options: botOptions(g.elo) });
  await sleep(200 + Math.random() * 600);   // как человек: не мгновенно
  g.thinking = false;
  if (G !== g || g.over || !r.best) return;
  applyMove(uciToMove(r.best));
  buzz(20);
}

function end(result, why) {
  if (!G || G.over) return;
  G.over = { result, why };
  clearInterval(G.timer);
  const res = result === 'win' ? (G.me === 'w' ? '1-0' : '0-1') : result === 'lose' ? (G.me === 'w' ? '0-1' : '1-0') : '1/2-1/2';
  const u = Store.u;
  const name = u.user, bot = 'Бот ' + G.elo;
  G.ch.setHeader('White', G.me === 'w' ? name : bot);
  G.ch.setHeader('Black', G.me === 'b' ? name : bot);
  G.ch.setHeader('Result', res);
  G.ch.setHeader('TimeControl', '600');
  G.ch.setHeader('Date', new Date().toISOString().slice(0, 10).replace(/-/g, '.'));
  const pgn = G.ch.pgn();
  if (G.ch.history().length >= 6) {
    Store.update(x => {
      x.games.unshift({ id: G.id, bot: true, pgn, end: Math.floor(Date.now() / 1000), tc: '600', tclass: 'rapid', me: G.me, myRating: null,
        opp: bot, oppRating: G.elo, result, opening: '' });
      Store.day(x).games++;
    });
  }
  render();
}

register('play', root => {
  const u = Store.u;
  if (!u) { go('login', {}, { replace: true }); return; }
  if (!G) {
    const rec = LEVELS.reduce((a, b) => Math.abs(b - ((u.rapid || 800) + 100)) < Math.abs(a - ((u.rapid || 800) + 100)) ? b : a);
    root.innerHTML = `<h1 id="playscr">Партия 10 минут</h1>
    <div class="card"><p>Играй с движком чуть сильнее себя. Это тренировка мышления: <b>перед каждым ходом</b> — угрозы соперника, свои шахи и взятия, проверка на зевок.</p>
    <h3>Сила бота (примерно)</h3><div class="row wrapf" id="lv">${LEVELS.map(l => `<button class="sm ${l === rec ? 'pri' : ''}" data-l="${l}">${l}</button>`).join('')}</div>
    <h3>Цвет</h3><div class="row" id="cl"><button class="sm pri" data-c="w">Белые</button><button class="sm" data-c="b">Чёрные</button><button class="sm" data-c="r">Случайно</button></div>
    <button class="pri full" id="go" style="margin-top:14px">Начать партию</button></div>
    <p class="mut">После партии — сразу разбор: где ошибся и задачи на эти позиции. Лучше всего играть такую партию каждый день, а на chess.com — турниры по 10 минут.</p>`;
    let lv = rec, cl = 'w';
    $$('#lv button').forEach(b => b.onclick = () => { lv = +b.dataset.l; $$('#lv button').forEach(x => x.classList.toggle('pri', x === b)); });
    $$('#cl button').forEach(b => b.onclick = () => { cl = b.dataset.c; $$('#cl button').forEach(x => x.classList.toggle('pri', x === b)); });
    $('#go').onclick = () => { newGame(lv, cl === 'r' ? (Math.random() < .5 ? 'w' : 'b') : cl); render(); };
    return;
  }
  root.innerHTML = `<div class="row sp" id="playscr"><b>Бот ${G.elo}</b><span class="clock" id="ctop"></span></div>
  <div id="bd" style="margin:8px 0"></div>
  <div class="row sp"><b>Ты</b><span class="clock" id="cbot"></span></div>
  <div class="status" id="st"></div>
  <div class="row" id="pb"></div>`;
  const board = new Board($('#bd'), {
    orientation: G.me,
    canMove: c => !G.over && c === G.me && G.ch.turn() === G.me,
    onMove: mv => {
      if (!G || G.over || G.ch.turn() !== G.me) return;
      applyMove(mv);
      if (!G.over) botMove();
    },
  });
  board.setFen(G.ch.fen(), G.last);
  drawClocks();
  if (G.over) {
    const t = { win: 'Победа', lose: 'Поражение', draw: 'Ничья' }[G.over.result];
    $('#st').innerHTML = `${t} (${G.over.why}). Самое ценное сейчас — разбор.`;
    $('#pb').innerHTML = `<button class="pri grow" id="an">Разобрать партию</button><button id="again">Ещё</button>`;
    $('#an').onclick = () => { const id = G.id; G = null; Jobs.add([id], true); go('review', { id }); };
    $('#again').onclick = () => { G = null; render(); };
  } else {
    $('#st').textContent = G.ch.turn() === G.me ? 'Твой ход. Сначала: что хочет соперник?' : 'Бот думает…';
    $('#pb').innerHTML = `<button id="think">${icon('mind')} Как думать</button><button id="resign" class="grow">Сдаться</button>`;
    $('#think').onclick = () => modal(THINK);
    $('#resign').onclick = () => modal('<h2 style="margin-top:0">Сдаться?</h2><button class="full" id="yes">Да, сдаюсь</button>', m => { $('#yes', m).onclick = () => { closeModal(); end('lose', 'сдался'); }; });
  }
});

function render() { if ($('#playscr')) refresh(); }
