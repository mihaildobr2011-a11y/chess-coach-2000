// Разбор партии движком: оценки, точность, ошибки, их причины и понятные объяснения.
import { Chess } from '../lib/chess.js';
import { toWhite, winPct, evText } from './engine.js';

export const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export const NAME = { p: 'пешку', n: 'коня', b: 'слона', r: 'ладью', q: 'ферзя', k: 'короля' };
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const THEME_RU = {
  fork: 'Вилка', pin: 'Связка', skewer: 'Сквозной удар', discoveredAttack: 'Вскрытое нападение',
  doubleCheck: 'Двойной шах', hangingPiece: 'Незащищённые фигуры', trappedPiece: 'Ловля фигуры',
  sacrifice: 'Жертва', deflection: 'Отвлечение', attraction: 'Завлечение', clearance: 'Освобождение линии',
  interference: 'Перекрытие', intermezzo: 'Промежуточный ход', xRayAttack: 'Рентген', zugzwang: 'Цугцванг',
  quietMove: 'Тихий сильный ход', defensiveMove: 'Защита от угрозы', mateIn1: 'Мат в 1 ход', mateIn2: 'Мат в 2 хода',
  mateIn3: 'Мат в 3 хода', backRankMate: 'Мат по последней горизонтали', smotheredMate: 'Спёртый мат',
  exposedKing: 'Открытый король', kingsideAttack: 'Атака на короля', promotion: 'Превращение пешки',
  advancedPawn: 'Проходная пешка', capturingDefender: 'Уничтожение защитника', endgame: 'Эндшпиль',
  rookEndgame: 'Ладейный эндшпиль', pawnEndgame: 'Пешечный эндшпиль', queenEndgame: 'Ферзевый эндшпиль',
  bishopEndgame: 'Слоновый эндшпиль', knightEndgame: 'Коневой эндшпиль', opening: 'Дебютные удары',
  middlegame: 'Миттельшпиль', equality: 'Спасение трудных позиций', long: 'Длинный расчёт', veryLong: 'Очень длинный расчёт',
};

// Категории слабостей, которые показываем игроку
export const WEAK = [
  { k: 'tactics', ru: 'Свои удары (тактика)', tip: 'Не видишь выигрыш материала или мат. Перед ходом ищи шахи, взятия, нападения — у себя.' },
  { k: 'blunders', ru: 'Зевки', tip: 'Не замечаешь угрозы соперника. Перед ходом спроси: «Что он хочет? Что станет без защиты после моего хода?»' },
  { k: 'opening', ru: 'Дебют', tip: 'Ошибки в первых 12 ходах. Учи идеи: центр, развитие, рокировка — а не ходы наизусть.' },
  { k: 'endgame', ru: 'Эндшпиль', tip: 'Ошибки в концовке. Активный король, проходные пешки, ладья позади пешки.' },
  { k: 'convert', ru: 'Дожать выигрыш', tip: 'Портишь лучшие позиции. Когда ведёшь — меняй фигуры, убирай контригру, не спеши.' },
  { k: 'defense', ru: 'Защита', tip: 'В худших позициях быстро сдаёшься/рушишься. Ищи самое упорное, создавай угрозы.' },
  { k: 'time', ru: 'Время', tip: 'Цейтнот или слишком быстрые ходы в острых местах. Простые ходы — быстро, сложные — думай.' },
  { k: 'positional', ru: 'План и позиция', tip: 'Ход «никакой» без тактики. Найди худшую фигуру и улучши её, думай о пешечной структуре.' },
];

export function weakOf(m) {
  const t = m.tags, out = [];
  if (t.includes('missedTactic') || t.includes('mateMissed')) out.push('tactics');
  if (t.includes('hung') || t.includes('mateAllowed')) out.push('blunders');
  if (m.phase === 'opening') out.push('opening');
  if (m.phase === 'endgame') out.push('endgame');
  if (t.includes('convert')) out.push('convert');
  if (t.includes('defense')) out.push('defense');
  if (t.includes('time') || t.includes('rushed')) out.push('time');
  if (t.includes('positional')) out.push('positional');
  return out;
}

// какие темы задач помогут исправить эту ошибку
export function themesFor(m) {
  const t = m.tags, th = [];
  if (t.includes('mateMissed')) th.push(m.mateIn <= 1 ? 'mateIn1' : m.mateIn === 2 ? 'mateIn2' : 'mateIn3', 'backRankMate', 'kingsideAttack');
  if (t.includes('mateAllowed')) th.push('defensiveMove', 'backRankMate', 'exposedKing');
  if (t.includes('hung')) th.push('hangingPiece', 'defensiveMove', 'pin', 'discoveredAttack');
  if (t.includes('missedTactic')) {
    if (m.motif === 'fork') th.push('fork', 'doubleCheck');
    else if (m.motif === 'hanging') th.push('hangingPiece', 'capturingDefender');
    else if (m.motif === 'check') th.push('exposedKing', 'kingsideAttack', 'discoveredAttack');
    else th.push('pin', 'skewer', 'discoveredAttack', 'deflection', 'attraction', 'sacrifice', 'intermezzo');
  }
  if (m.phase === 'opening') th.push('opening');
  if (m.phase === 'endgame') th.push(m.endType || 'endgame');
  if (t.includes('defense')) th.push('equality', 'defensiveMove');
  if (t.includes('convert')) th.push('promotion', 'advancedPawn');
  if (t.includes('positional')) th.push('quietMove', 'zugzwang', 'long');
  return th;
}

export function material(ch, color) {
  let s = 0;
  for (const row of ch.board()) for (const p of row) if (p) s += (p.color === color ? 1 : -1) * VAL[p.type];
  return s;
}

function nonPawn(ch) {
  let s = 0;
  for (const row of ch.board()) for (const p of row) if (p && p.type !== 'p') s += VAL[p.type];
  return s;
}

function endType(ch) {
  const kinds = new Set();
  for (const row of ch.board()) for (const p of row) if (p && p.type !== 'k' && p.type !== 'p') kinds.add(p.type);
  if (!kinds.size) return 'pawnEndgame';
  if (kinds.size === 1) return { r: 'rookEndgame', q: 'queenEndgame', b: 'bishopEndgame', n: 'knightEndgame' }[[...kinds][0]];
  return 'endgame';
}

export function phaseOf(ch, ply) {
  const np = nonPawn(ch);
  if (np <= 26) return 'endgame';
  if (ply < 24 && np >= 50) return 'opening';
  return 'middlegame';
}

export function sanLine(fen, pv, n = 8) {
  const ch = new Chess(fen), out = [];
  for (const u of (pv || []).slice(0, n)) {
    try {
      const m = ch.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
      out.push(m.san);
    } catch { break; }
  }
  return out;
}

export function lineText(fen, pv, n = 6) {
  const ch = new Chess(fen);
  let num = +fen.split(' ')[5], white = ch.turn() === 'w';
  const parts = [];
  sanLine(fen, pv, n).forEach((s, i) => {
    if (white) parts.push(num + '.' + s);
    else parts.push(i === 0 ? num + '...' + s : s);
    if (!white) num++;
    white = !white;
  });
  return parts.join(' ');
}

// Сыграть вариант и посмотреть, сколько материала выиграет/потеряет color
function lineGain(fen, pv, color, maxPlies) {
  const ch = new Chess(fen), m0 = material(ch, color);
  let won = null, lost = null, lastCap = false, mate = false;
  for (let i = 0; i < (pv || []).length && i < maxPlies + 2; i++) {
    if (i >= maxPlies && !lastCap) break;
    let m;
    try { m = ch.move({ from: pv[i].slice(0, 2), to: pv[i].slice(2, 4), promotion: pv[i][4] }); } catch { break; }
    lastCap = !!m.captured;
    if (m.captured) {
      if (m.color === color) { if (!won || VAL[m.captured] > VAL[won]) won = m.captured; }
      else if (!lost || VAL[m.captured] > VAL[lost]) lost = m.captured;
    }
    if (ch.isCheckmate()) { mate = true; break; }
  }
  return { gain: material(ch, color) - m0, won, lost, mate };
}

function detectMotif(fen, uci, color) {
  const ch = new Chess(fen);
  const opp = color === 'w' ? 'b' : 'w';
  let mv;
  try { mv = ch.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); } catch { return 'combo'; }
  if (ch.isCheckmate()) return 'mate';
  const dest = mv.to, mover = mv.promotion || mv.piece;
  if (mv.captured && (VAL[mv.captured] > VAL[mover] || ch.attackers(dest, opp).length === 0)) return 'hanging';
  let hit = 0;
  for (const row of ch.board()) for (const p of row) {
    if (!p || p.color !== opp || p.type === 'p') continue;
    if (!ch.attackers(p.square, color).includes(dest)) continue;
    if (p.type === 'k' || VAL[p.type] > VAL[mover] || ch.attackers(p.square, opp).length === 0) hit++;
  }
  if (hit >= 2) return 'fork';
  if (ch.inCheck()) return 'check';
  return 'combo';
}

function mateFor(ev, color) {          // через сколько ходов color ставит мат (0 — нет)
  if (ev.mate === null || ev.mate === undefined) return 0;
  const m = color === 'w' ? ev.mate : -ev.mate;
  return m > 0 ? m : 0;
}

export function moveAccuracy(loss) {
  return Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));
}

export function parsePgn(pgn) {
  const ch = new Chess();
  ch.loadPgn(pgn);
  const headers = ch.getHeaders();
  const moves = ch.history({ verbose: true });
  const clk = {};
  for (const c of ch.getComments()) {
    const m = c.comment.match(/%clk (\d+):(\d+):(\d+(?:\.\d+)?)/);
    if (m) clk[c.fen] = +m[1] * 3600 + +m[2] * 60 + +m[3];
  }
  const inc = +(String(headers.TimeControl || '').split('+')[1] || 0);
  const lastClock = { w: +(String(headers.TimeControl || '600').split('+')[0]) || 600, b: 0 };
  lastClock.b = lastClock.w;
  moves.forEach(m => {
    m.clock = clk[m.after];
    if (m.clock !== undefined) { m.spent = Math.max(0, lastClock[m.color] - m.clock + inc); lastClock[m.color] = m.clock; }
  });
  return { headers, moves, start: headers.FEN || (moves[0] ? moves[0].before : START) };
}

// ---------------------------------------------------------------- главный разбор
export async function analyseGame(engine, game, me, { depth = 12, onProgress = () => {} } = {}) {
  const { headers, moves, start } = parsePgn(game.pgn);
  const fens = [start, ...moves.map(m => m.after)];
  const evals = [];
  for (let i = 0; i < fens.length; i++) {
    const ch = new Chess(fens[i]);
    let ev;
    if (ch.isCheckmate()) ev = { mate: ch.turn() === 'w' ? -1 : 1, cp: null, best: null, pv: [], over: true };
    else if (ch.isDraw() || ch.isStalemate()) ev = { cp: 0, mate: null, best: null, pv: [], over: true };
    else {
      const r = await engine.analyse(fens[i], { depth });
      ev = toWhite(r, ch.turn());
      ev.best = r.best;
      ev.pv = (r.pv || []).slice(0, 10);
    }
    evals.push(ev);
    onProgress((i + 1) / fens.length);
  }
  const acc = { w: [], b: [] };
  const mistakes = [];
  const marks = [];
  moves.forEach((mv, i) => {
    const evB = evals[i], evA = evals[i + 1];
    const color = mv.color;
    const uci = mv.from + mv.to + (mv.promotion || '');
    const wB = winPct(evB, color), wA = winPct(evA, color);
    let loss = uci === evB.best ? 0 : Math.max(0, wB - wA);
    acc[color].push(moveAccuracy(loss));
    const sev = loss >= 15 ? 'blunder' : loss >= 10 ? 'mistake' : loss >= 5 ? 'inacc' : null;
    marks.push(sev);
    if (!sev || color !== me) return;
    const before = new Chess(fens[i]);
    const tags = [];
    const myMate = mateFor(evB, color), opp = color === 'w' ? 'b' : 'w';
    if (myMate && !mateFor(evA, color)) tags.push('mateMissed');
    if (mateFor(evA, opp)) tags.push('mateAllowed');
    const reply = lineGain(fens[i + 1], evA.pv, color, 3);
    const after = new Chess(fens[i + 1]);
    const playedTotal = material(after, color) - material(before, color) + reply.gain;
    if (reply.gain <= -2 && !tags.includes('mateAllowed')) tags.push('hung');
    const bestL = lineGain(fens[i], evB.pv, color, 5);
    let motif = null;
    if (!tags.includes('mateMissed') && evB.best && bestL.gain - playedTotal >= 2) {
      tags.push('missedTactic');
      motif = detectMotif(fens[i], evB.best, color);
    }
    if (mv.clock !== undefined && mv.clock < 60) tags.push('time');
    if (mv.spent !== undefined && mv.spent < 3 && mv.clock > 90 && sev !== 'inacc') tags.push('rushed');
    if (wB >= 70) tags.push('convert');
    if (wB <= 35) tags.push('defense');
    if (!tags.some(t => ['mateMissed', 'mateAllowed', 'hung', 'missedTactic'].includes(t))) tags.push('positional');
    const phase = phaseOf(before, i);
    const m = {
      ply: i, fen: fens[i], san: mv.san, uci, piece: mv.piece, color,
      best: evB.best, bestSan: sanLine(fens[i], [evB.best], 1)[0] || '', pv: evB.pv.slice(0, 8), replyPv: evA.pv.slice(0, 6),
      loss: Math.round(loss), sev, wB: Math.round(wB), wA: Math.round(wA), evB: evText(evB), evA: evText(evA),
      tags, motif, phase, endType: phase === 'endgame' ? endType(before) : null,
      mateIn: myMate, won: bestL.won, lost: reply.lost, clock: mv.clock, spent: mv.spent,
    };
    m.text = explain(m, moves, i);
    m.weak = weakOf(m);
    m.themes = themesFor(m);
    mistakes.push(m);
  });
  const avg = a => a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : 0;
  return {
    id: game.id, me, end: game.end, url: game.url, opp: game.opp, oppRating: game.oppRating, myRating: game.myRating,
    result: game.result, opening: game.opening, depth,
    acc: { w: avg(acc.w), b: avg(acc.b) },
    ev: evals.map(e => e.mate !== null && e.mate !== undefined ? 'M' + e.mate : e.cp),
    best: evals.map(e => e.best || ''),
    marks, mistakes, sans: moves.map(m => m.san), nMoves: moves.length, headers: { White: headers.White, Black: headers.Black },
  };
}

export function evFromStored(x) {
  if (typeof x === 'string' && x[0] === 'M') return { mate: +x.slice(1), cp: null };
  return { cp: +x || 0, mate: null };
}

// ---------------------------------------------------------------- объяснения простыми словами
function explain(m, moves, i) {
  const parts = [];
  const bestLine = lineText(m.fen, m.pv, 5);
  const after = moves[i].after;
  const replyLine = lineText(after, m.replyPv, 4);
  const t = m.tags;
  if (t.includes('mateMissed')) parts.push(`Здесь был мат в ${m.mateIn} ${m.mateIn === 1 ? 'ход' : m.mateIn < 5 ? 'хода' : 'ходов'}: ${bestLine}. Всегда сначала проверяй все шахи!`);
  if (t.includes('mateAllowed')) parts.push(`После ${m.san} соперник ставит мат: ${replyLine}. Перед ходом спроси: какие шахи есть у соперника?`);
  if (t.includes('hung')) parts.push(`После ${m.san} соперник выигрывает ${NAME[m.lost] || 'материал'}: ${replyLine}. Перед каждым ходом проверь: что атакует соперник и что останется без защиты?`);
  if (t.includes('missedTactic')) {
    const what = NAME[m.won] || 'материал';
    if (m.motif === 'fork') parts.push(`Ход ${m.bestSan} — вилка: нападение сразу на две цели. Выигрывал ${what}: ${bestLine}.`);
    else if (m.motif === 'hanging') parts.push(`Можно было выиграть ${what}: ${m.bestSan}. Смотри, что у соперника не защищено!`);
    else if (m.motif === 'check') parts.push(`Шах ${m.bestSan} выигрывал ${what}: ${bestLine}. Шахи — первое, что надо проверить.`);
    else parts.push(`Был удар с выигрышем (${what}): ${bestLine}.`);
  }
  if (t.includes('positional')) parts.push(`Лучше было ${m.bestSan} (${m.evB}). После ${m.san} шансы упали с ${m.wB}% до ${m.wA}%.`);
  if (m.phase === 'opening') {
    const mv = moves[i];
    const prevSame = moves.slice(0, i).some(p => p.color === mv.color && p.to === mv.from && p.piece === mv.piece && p.piece !== 'p');
    if (mv.piece === 'q' && i < 16) parts.push('Совет: не выводи ферзя рано — его гоняют с темпом.');
    else if (prevSame) parts.push('Совет: в дебюте не ходи одной фигурой дважды, сначала разверни остальные.');
    else if (mv.piece === 'k' && !mv.san.startsWith('O-O')) parts.push('Совет: король без рокировки в центре — опасно.');
    else if (mv.piece === 'p' && 'abgh'.includes(mv.from[0]) && i < 16) parts.push('Совет: ранние ходы крайними пешками теряют время — развивай фигуры к центру.');
  }
  if (t.includes('convert') && !t.includes('mateMissed')) parts.push('Ты стоял лучше — в такие моменты сначала убери угрозы соперника, потом атакуй.');
  if (t.includes('time')) parts.push(`На часах оставалось ${Math.round(m.clock)} сек — распределяй время ровнее.`);
  if (t.includes('rushed')) parts.push(`Ход сделан за ${Math.round(m.spent)} сек. В острой позиции остановись и посчитай.`);
  return parts.join(' ');
}
