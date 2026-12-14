// Экран задач: подбор под слабые места, свои ошибки, «считай в уме», задачи по темам.
import { Chess } from '../lib/chess.js';
import { Board, uciToMove } from './board.js';
import { Store } from './store.js';
import { register, go, $, $$, esc, engine, modal, sleep, buzz } from './ui.js';
import { THEME_RU, WEAK, lineText, sanLine } from './analysis.js';
import { toWhite, winPct, evText } from './engine.js';
import {
  loadPuzzles, pickPuzzle, ratePuzzle, puzzleRating, dueCards, cardResult, cardMistake, themeList, themeCount,
  topWeakThemes, hintTheme,
} from './train.js';

export const THINK = `<h2 style="margin-top:0">🧠 Как думать над ходом</h2>
<ol>
<li><b>Что хочет соперник?</b> Посмотри на его последний ход: что он атакует, какие шахи и взятия у него появились.</li>
<li><b>Мои шахи, взятия, нападения.</b> Перебери их ВСЕ — даже «глупые». Сильнейший ход часто среди них.</li>
<li><b>Посчитай ответ.</b> Для каждого кандидата спроси: «А что он ответит самым сильным ходом?» Считай до спокойной позиции.</li>
<li><b>Проверка на зевок.</b> Перед тем как сходить: не остаётся ли что-то без защиты? Нет ли у него шаха или вилки?</li>
<li>Если удара нет — <b>улучши худшую фигуру</b> или усиль слабое место соперника.</li>
</ol>
<p class="mut">Это не правила для заучивания: смысл в том, чтобы каждый раз задавать себе эти вопросы, пока это не станет привычкой.</p>`;

const MODE_TITLE = {
  weak: 'Слабые места', theme: 'Тема', calc: 'Считай в уме', mine: 'Мои ошибки', game: 'Ошибки партии', one: 'Позиция из партии',
};

// ---------------------------------------------------------------- хаб
register('puzzles', root => {
  const u = Store.u;
  if (!u) { go('login', {}, { replace: true }); return; }
  const due = dueCards(u).length;
  const total = Object.keys(u.cards).length;
  root.innerHTML = `<div class="row sp"><h1>Задачи</h1><span class="tag ok">рейтинг ${puzzleRating(u)}</span></div>
  <div class="grid2">
    <div class="tile" data-m="mine"><b>🔁 Мои ошибки</b><small>${total ? `${due} на сегодня из ${total}` : 'разбери партии, и тут появятся твои позиции'}</small></div>
    <div class="tile" data-m="weak"><b>🎯 Слабые места</b><small>${topWeakThemes(u, 3).map(t => THEME_RU[t]).join(', ')}</small></div>
    <div class="tile" data-m="calc"><b>🧮 Считай в уме</b><small>введи весь вариант, не двигая фигур. Решено ${u.calc.ok}</small></div>
    <div class="tile" id="think"><b>🧠 Как думать</b><small>порядок мыслей перед каждым ходом</small></div>
  </div>
  <h2>Все темы</h2>
  <div class="card list" id="tl"><p class="mut"><span class="spin"></span></p></div>`;
  $$('.tile[data-m]').forEach(t => t.onclick = () => go('solve', { mode: t.dataset.m }));
  $('#think').onclick = () => modal(THINK);
  loadPuzzles().then(() => {
    const el = $('#tl');
    if (!el) return;
    const weak = new Set(topWeakThemes(u, 6));
    el.innerHTML = themeList().map(t => {
      const s = u.theme[t] || { ok: 0, fail: 0 }, n = s.ok + s.fail;
      return `<div class="it" data-t="${t}"><div class="grow"><b>${THEME_RU[t]}</b> ${weak.has(t) ? '<span class="tag warn">тебе нужно</span>' : ''}<br>
        <small>${themeCount(t)} задач${n ? ` · решено ${s.ok} из ${n} (${Math.round(s.ok / n * 100)}%)` : ''}</small></div><small>›</small></div>`;
    }).join('');
    $$('#tl .it').forEach(i => i.onclick = () => go('solve', { mode: 'theme', theme: i.dataset.t }));
  });
});

// ---------------------------------------------------------------- решение
register('solve', (root, params) => {
  const mode = params.mode;
  let alive = true;
  let u0 = Store.u;
  if (!u0) { go('login', {}, { replace: true }); return; }
  root.innerHTML = `<div class="row sp"><h1 id="ttl">${MODE_TITLE[mode]}${mode === 'theme' ? ': ' + THEME_RU[params.theme] : ''}</h1><span class="tag ok" id="rt"></span></div>
  <div id="bd"></div>
  <div class="calcline hidden" id="calc"></div>
  <div class="status" id="st">Загрузка…</div>
  <div class="row wrapf" id="btns">
    <button id="hint">💡 Подсказка</button><button id="think">🧠</button>
    <button id="undo" class="hidden">⌫ Стереть</button><button id="check" class="hidden pri">Проверить</button>
    <button id="sol">Решение</button><button id="next" class="pri grow hidden">Дальше ›</button>
  </div>
  <div id="extra"></div>`;
  const board = new Board($('#bd'), { onMove: mv => onMove && onMove(mv) });
  const st = (t, cls = '') => { const e = $('#st'); if (e) { e.className = 'status ' + cls; e.innerHTML = t; } };
  const show = (id, on) => { const e = $('#' + id); if (e) e.classList.toggle('hidden', !on); };
  $('#think').onclick = () => modal(THINK);
  let onMove = null, onHint = null, onSol = null, onNext = null;
  $('#hint').onclick = () => onHint && onHint();
  $('#sol').onclick = () => onSol && onSol();
  $('#next').onclick = () => onNext && onNext();
  const rt = () => { const u = Store.u; $('#rt').textContent = mode === 'mine' || mode === 'game' || mode === 'one' ? `осталось ${queue.length + 1}` : 'рейтинг ' + puzzleRating(u); };

  const finish = () => { onMove = null; board.canMove = () => false; show('next', true); show('sol', true); show('hint', false); show('check', false); show('undo', false); };
  const reset = () => { board.canMove = () => true; board.frozenFen = null; board.setArrows([]); board.setMarks({}); show('next', false); show('sol', true); show('hint', true); $('#extra').innerHTML = ''; };

  // ---- задача из базы (Lichess, CC0)
  async function lichess(p, calc) {
    reset();
    window.__puz = p;   // для автотестов
    const ch = new Chess(p.fen);
    const userColor = ch.turn() === 'w' ? 'b' : 'w';
    board.setOrientation(userColor);
    board.canMove = c => calc || c === userColor;
    board.setFen(p.fen);
    let idx = 0, failed = false, hints = 0, done = false;
    const record = score => {
      if (done) return;
      done = true;
      Store.update(u => {
        ratePuzzle(u, p, score);
        const d = Store.day(u);
        if (calc) { d.calc++; if (score === 1) u.calc.ok++; else u.calc.fail++; } else d.p++;
        if (score === 1) d.ok++;
      });
      rt();
    };
    const themeTags = () => p.themes.filter(t => THEME_RU[t]).map(t => `<span class="tag">${THEME_RU[t]}</span>`).join('') + ` <span class="tag">задача ${p.r}</span>`;
    const opp = async () => {
      await sleep(450);
      if (!alive) return;
      const m = ch.move(uciToMove(p.moves[idx]));
      idx++;
      board.setFen(ch.fen(), { from: m.from, to: m.to });
    };
    st('…');
    await opp();
    const who = userColor === 'w' ? 'белых' : 'чёрных';
    if (!calc) {
      st(`Ход ${who}. Найди лучшее продолжение.`);
      onMove = async mv => {
        const t = new Chess(ch.fen());
        let m;
        try { m = t.move(mv); } catch { return; }
        const uci = m.from + m.to + (m.promotion || '');
        if (uci === p.moves[idx] || t.isCheckmate()) {
          ch.move(mv); idx++;
          board.setFen(ch.fen(), { from: m.from, to: m.to });
          board.setMarks({ [m.to]: 'good' });
          if (idx >= p.moves.length || t.isCheckmate()) {
            record(failed ? 0 : hints ? 0.5 : 1);
            st(failed ? 'Решено, но с ошибкой. Посмотри, где был промах 👆' : '✅ Верно! ' + themeTags(), failed ? '' : 'ok');
            buzz(40);
            finish();
            return;
          }
          st('Правильно! Продолжай…', 'ok');
          await opp();
          board.setMarks({});
          st(`Правильно! Теперь следующий ход ${who}.`, 'ok');
        } else {
          failed = true;
          buzz([60, 60, 60]);
          board.setFen(t.fen(), { from: m.from, to: m.to });
          board.setMarks({ [m.to]: 'bad' });
          st(`❌ ${m.san} — не то. Подумай ещё: что сильнее всего?`, 'bad');
          await sleep(900);
          if (!alive || done) return;
          board.setFen(ch.fen());
          board.setMarks({});
        }
      };
      onHint = () => {
        hints++;
        if (hints === 1) st(`Подсказка: ${hintTheme(p)}`);
        else board.setMarks({ [p.moves[idx].slice(0, 2)]: 'hint' });
      };
    } else {
      // «Считай в уме»: позиция замирает, весь вариант вводится по памяти
      const startFen = ch.fen();
      const need = p.moves.length - 1;
      const entered = [];
      board.frozenFen = startFen;
      board.setFen(startFen, board.last);
      show('calc', true); show('undo', true); show('check', true);
      const draw = () => {
        const sans = [];
        const t = new Chess(startFen);
        for (const e of entered) sans.push(t.move(e).san);
        $('#calc').innerHTML = sans.length ? lineText(startFen, entered.map(e => e.from + e.to + (e.promotion || '')), 20) : '<span class="mut">Тут появится твой вариант</span>';
        st(`Ход ${who}. Не двигая фигур, введи весь вариант: свой ход, ответ соперника, свой ход… (${need} полуходов)`);
      };
      draw();
      onMove = mv => {
        try { board.chess.move(mv); } catch { return; }
        entered.push(mv);
        board.setFen(board.chess.fen(), { from: mv.from, to: mv.to });
        draw();
        if (entered.length >= need) check();
      };
      $('#undo').onclick = () => {
        if (!entered.length) return;
        entered.pop();
        board.chess.undo();
        board.setFen(board.chess.fen());
        draw();
      };
      const check = async () => {
        const t = new Chess(startFen);
        let ok = entered.length > 0, at = -1;
        for (let i = 0; i < need; i++) {
          const e = entered[i];
          if (!e) { ok = false; at = i; break; }
          const m = t.move(e);
          const uci = m.from + m.to + (m.promotion || '');
          if (uci !== p.moves[i + 1] && !(t.isCheckmate() && i % 2 === 0)) { ok = false; at = i; break; }
          if (t.isCheckmate()) break;
        }
        record(ok ? (hints ? 0.5 : 1) : 0);
        board.frozenFen = null;
        finish();
        const sol = lineText(startFen, p.moves.slice(1), 20);
        if (ok) st('✅ Весь вариант посчитан верно! ' + themeTags(), 'ok');
        else st(`❌ Расхождение на ${at + 1}-м полуходе. Верно: ${sol}`, 'bad');
        await playLine(startFen, p.moves.slice(1));
      };
      $('#check').onclick = check;
      onHint = () => { hints++; if (hints === 1) st(`Подсказка: ${hintTheme(p)}`); else st(`Первый ход: ${sanLine(startFen, [p.moves[1]], 1)[0]}`); };
    }
    onSol = async () => {
      if (!done) record(0);
      finish();
      board.frozenFen = null;
      const from = new Chess(p.fen);
      from.move(uciToMove(p.moves[0]));
      st('Решение: ' + lineText(from.fen(), p.moves.slice(1), 20) + '<br>' + themeTags());
      await playLine(from.fen(), p.moves.slice(1));
    };
  }

  async function playLine(fen, ucis) {
    const t = new Chess(fen);
    board.setFen(fen);
    for (const x of ucis) {
      await sleep(700);
      if (!alive) return;
      let m;
      try { m = t.move(uciToMove(x)); } catch { return; }
      board.setFen(t.fen(), { from: m.from, to: m.to });
    }
  }

  // ---- позиция из моей партии: правильный любой ход, который движок считает почти таким же сильным
  async function mine(cardId, m) {
    reset();
    const color = m.color;
    let ch = new Chess(m.fen);
    board.setOrientation(color);
    board.setFen(m.fen);
    const tactical = m.tags.includes('missedTactic') || m.tags.includes('mateMissed');
    const steps = m.tags.includes('mateMissed') ? Math.min(3, m.mateIn || 1) : tactical ? 2 : 1;
    let step = 0, failed = false, hints = 0, done = false;
    const sevRu = { blunder: 'грубая ошибка', mistake: 'ошибка', inacc: 'неточность' };
    st(`Позиция из твоей партии (ход ${Math.floor(m.ply / 2) + 1}). Ты сыграл <b>${esc(m.san)}</b> — ${sevRu[m.sev]}. Найди ход лучше.`);
    let base = engine().analyse(m.fen, { depth: 12 });
    const record = ok => {
      if (done) return;
      done = true;
      Store.update(u => { if (cardId) cardResult(u, cardId, ok); const d = Store.day(u); d.mine++; if (ok) d.ok++; });
    };
    const explainBox = () => {
      $('#extra').innerHTML = `<div class="card"><b>Почему это важно:</b> ${esc(m.text)}
        <p class="mut">${(m.weak || []).map(w => WEAK.find(x => x.k === w)).filter(Boolean).map(c => '• ' + c.tip).join('<br>')}</p></div>`;
    };
    onMove = async mv => {
      const t = new Chess(ch.fen());
      let mm;
      try { mm = t.move(mv); } catch { return; }
      const uci = mm.from + mm.to + (mm.promotion || '');
      board.canMove = () => false;
      board.setFen(t.fen(), { from: mm.from, to: mm.to });
      st('<span class="spin"></span> Проверяю ход…');
      const b = await base;
      const wBest = winPct(toWhite(b, ch.turn()), 'w');
      let good = uci === b.best, evU = null, after = null;
      if (!good && !(step === 0 && uci === m.uci)) {
        if (t.isCheckmate()) good = true;
        else {
          after = await engine().analyse(t.fen(), { depth: 12 });
          evU = toWhite(after, t.turn());
          const wU = winPct(evU, 'w');
          const loss = color === 'w' ? wBest - wU : wU - wBest;
          good = loss <= 4;
        }
      }
      if (!alive) return;
      if (!good) {
        failed = true;
        buzz([60, 60, 60]);
        board.setMarks({ [mm.to]: 'bad' });
        st(step === 0 && uci === m.uci ? `❌ Это тот же ход, что в партии. Подумай: что тут не так?` : `❌ ${mm.san} — слабее (${evU ? evText(evU) : ''}). Попробуй ещё.`, 'bad');
        await sleep(1000);
        if (!alive || done) return;
        board.setFen(ch.fen());
        board.setMarks({});
        board.canMove = c => c === color;
        return;
      }
      ch = t;
      step++;
      board.setMarks({ [mm.to]: 'good' });
      buzz(40);
      if (step >= steps || t.isGameOver()) {
        record(!failed && hints < 2);
        st(failed ? 'Нашёл, но не с первого раза. Повторим это позже.' : uci === b.best ? '✅ Отлично, это лучший ход!' : '✅ Тоже сильный ход — движок согласен!', failed ? '' : 'ok');
        explainBox();
        finish();
        return;
      }
      st('Верно! Соперник отвечает…', 'ok');
      const resp = after || await engine().analyse(t.fen(), { depth: 12 });
      await sleep(400);
      if (!alive) return;
      if (!resp.best) { record(!failed); finish(); return; }
      const om = ch.move(uciToMove(resp.best));
      board.setFen(ch.fen(), { from: om.from, to: om.to });
      board.setMarks({});
      st(`Соперник сыграл ${om.san}. Твой ход — доведи дело до конца.`);
      base = engine().analyse(ch.fen(), { depth: 12 });
      board.canMove = c => c === color;
    };
    board.canMove = c => c === color;
    onHint = async () => {
      hints++;
      if (hints === 1) {
        const motif = { fork: 'Ищи вилку — нападение на две цели сразу', hanging: 'Что-то у соперника не защищено', check: 'Начни с шаха', mate: 'Здесь есть мат' }[m.motif];
        st('Подсказка: ' + (step === 0 ? (m.tags.includes('mateMissed') ? `есть мат в ${m.mateIn}` : m.tags.includes('hung') ? 'после твоего хода в партии соперник выигрывал материал. Что он угрожает?' : motif || 'посмотри на все шахи, взятия и угрозы') : 'продолжай атаку, не давай сопернику передышки'));
      } else {
        const b = await base;
        if (b.best) board.setMarks({ [b.best.slice(0, 2)]: 'hint' });
      }
    };
    onSol = async () => {
      record(false);
      finish();
      st(`Лучше было: ${esc(lineText(m.fen, m.pv, 8))}`);
      explainBox();
      await playLine(m.fen, m.pv.slice(0, 6));
    };
  }

  // ---- очередь задач для режима
  let queue = [];
  const u = Store.u;
  if (mode === 'mine') queue = dueCards(u);
  if (mode === 'game') queue = Object.keys(u.cards).filter(id => u.cards[id].gid === params.gid);
  if (mode === 'game' && !queue.length) {
    const a = u.analyses[params.gid];
    if (a) queue = a.mistakes.map(m => 'x_' + m.ply);
  }
  const nextMine = () => {
    if (!queue.length) {
      board.setFen(new Chess().fen());
      board.canMove = () => false;
      st(mode === 'mine' ? '🎉 Все твои ошибки на сегодня повторены! Позиции вернутся через несколько дней — так они запоминаются надолго.' : 'Готово!', 'ok');
      show('hint', false); show('sol', false); show('next', true);
      $('#next').textContent = 'К задачам';
      onNext = () => go('puzzles', {}, { replace: true });
      return;
    }
    const id = queue.shift();
    rt();
    let m;
    if (id.startsWith('x_')) m = Store.u.analyses[params.gid].mistakes.find(x => x.ply === +id.slice(2));
    else m = cardMistake(Store.u, id);
    if (!m) return nextMine();
    mine(id.startsWith('x_') ? null : id, m);
  };

  const nextPuzzle = async () => {
    await loadPuzzles();
    if (!alive) return;
    const { p } = pickPuzzle(Store.u, { theme: mode === 'theme' ? params.theme : null, calc: mode === 'calc' });
    show('calc', false); show('undo', false); show('check', false);
    rt();
    lichess(p, mode === 'calc');
  };

  if (mode === 'one') {
    const a = u.analyses[params.gid];
    const m = a && a.mistakes.find(x => x.ply === +params.ply);
    rt();
    if (m) mine(Object.keys(u.cards).find(id => u.cards[id].gid === params.gid && u.cards[id].ply === m.ply) || null, m);
    onNext = () => history.length && window.goBack();
    $('#next').textContent = 'Назад к партии';
  } else if (mode === 'mine' || mode === 'game') {
    onNext = nextMine;
    nextMine();
  } else {
    onNext = nextPuzzle;
    nextPuzzle();
  }
  return () => { alive = false; };
});
