// Задачи: база по темам, мой рейтинг в задачах, подбор под слабые места, повторение своих ошибок.
import { today, addDays } from './store.js';
import { THEME_RU } from './analysis.js';

let PUZ = null, BY = null;

export async function loadPuzzles() {
  if (PUZ) return PUZ;
  const raw = await (await fetch('data/puzzles.json')).json();
  PUZ = [];
  BY = {};
  for (const [id, [fen, moves, r, th]] of Object.entries(raw)) {
    const p = { id, fen, moves: moves.split(' '), r, themes: th ? th.split(' ') : [] };
    PUZ.push(p);
    for (const t of p.themes) (BY[t] = BY[t] || []).push(p);
  }
  return PUZ;
}
export const themeList = () => Object.keys(THEME_RU).filter(t => BY && BY[t] && BY[t].length);
export const themeCount = t => (BY && BY[t] ? BY[t].length : 0);

// Темы, на которых стоит делать упор на каждом уровне (если своих партий ещё не разбирали)
const STAGE = [
  [1000, ['hangingPiece', 'mateIn1', 'fork', 'defensiveMove', 'mateIn2', 'pin', 'backRankMate']],
  [1400, ['fork', 'pin', 'skewer', 'discoveredAttack', 'mateIn2', 'backRankMate', 'hangingPiece', 'trappedPiece', 'pawnEndgame']],
  [1700, ['deflection', 'attraction', 'sacrifice', 'mateIn3', 'intermezzo', 'capturingDefender', 'rookEndgame', 'pawnEndgame', 'quietMove', 'long']],
  [9999, ['veryLong', 'quietMove', 'zugzwang', 'clearance', 'interference', 'xRayAttack', 'rookEndgame', 'defensiveMove', 'equality', 'intermezzo']],
];

export function stageThemes(rating) {
  for (const [lim, th] of STAGE) if ((rating || 800) < lim) return th;
  return STAGE[STAGE.length - 1][1];
}

// Вес каждой темы: ошибки в моих партиях + промахи в задачах + темы моего уровня
export function themeWeights(u) {
  const w = {};
  const add = (t, x) => { if (THEME_RU[t]) w[t] = (w[t] || 0) + x; };
  const sevW = { blunder: 3, mistake: 2, inacc: 1 };
  for (const a of Object.values(u.analyses)) for (const m of a.mistakes || []) {
    (m.themes || []).forEach((t, i) => add(t, (sevW[m.sev] || 1) / (1 + i * 0.3)));
  }
  for (const t of stageThemes(u.rapid)) add(t, 2);
  for (const [t, s] of Object.entries(u.theme || {})) {
    const n = s.ok + s.fail;
    if (n >= 3) add(t, 4 * (s.fail / n));      // где чаще ошибаешься — там больше задач
  }
  return w;
}

export function topWeakThemes(u, n = 5) {
  return Object.entries(themeWeights(u)).sort((a, b) => b[1] - a[1]).slice(0, n).map(x => x[0]);
}

function pickWeighted(w) {
  const ent = Object.entries(w).filter(([t]) => BY[t] && BY[t].length);
  const sum = ent.reduce((s, x) => s + x[1], 0);
  let r = Math.random() * sum;
  for (const [t, x] of ent) { if ((r -= x) <= 0) return t; }
  return ent.length ? ent[0][0] : 'fork';
}

export function puzzleRating(u) {
  if (u.pr) return u.pr;
  return Math.max(600, Math.min(2300, (u.rapid || 800) + 250));
}

export function pickPuzzle(u, { theme = null, calc = false } = {}) {
  const pr = puzzleRating(u);
  const t = theme || (calc ? null : pickWeighted(themeWeights(u)));
  let pool = t ? BY[t] : PUZ;
  if (calc) pool = PUZ.filter(p => p.moves.length >= 5);
  const fresh = p => !u.solved[p.id];
  const target = calc ? pr - 250 : pr;   // счёт в уме — задачи чуть легче
  for (const win of [120, 250, 450, 9999]) {
    const c = pool.filter(p => Math.abs(p.r - target) <= win && fresh(p));
    if (c.length) return { p: c[Math.floor(Math.random() * c.length)], theme: t };
  }
  return { p: pool[Math.floor(Math.random() * pool.length)], theme: t };
}

export function ratePuzzle(u, p, score) {   // score: 1 — решил, 0.5 — с подсказкой, 0 — нет
  const pr = puzzleRating(u);
  const n = Object.keys(u.solved).length;
  const K = n < 30 ? 40 : 20;
  const exp = 1 / (1 + Math.pow(10, (p.r - pr) / 400));
  u.pr = Math.round(Math.max(400, Math.min(3000, pr + K * (score - exp))));
  u.solved[p.id] = today();
  for (const t of p.themes) {
    const s = u.theme[t] = u.theme[t] || { ok: 0, fail: 0 };
    if (score >= 1) s.ok++; else s.fail++;
  }
}

// ---------------------------------------------------------------- мои ошибки как карточки с повторением
const GAPS = [0, 1, 3, 7, 14, 30];

export function addCards(u, an) {
  for (const m of an.mistakes) {
    if (m.sev === 'inacc' && !m.tags.includes('missedTactic')) continue;
    const id = an.id + '_' + m.ply;
    if (!u.cards[id]) u.cards[id] = { gid: an.id, ply: m.ply, box: 0, due: today(), ok: 0, fail: 0 };
  }
}

export function dueCards(u) {
  const d = today();
  return Object.entries(u.cards).filter(([id, c]) => c.due <= d && u.analyses[c.gid]).map(([id]) => id);
}

export function cardResult(u, id, ok) {
  const c = u.cards[id];
  if (!c) return;
  if (ok) { c.ok++; c.box = Math.min(GAPS.length - 1, c.box + 1); } else { c.fail++; c.box = 0; }
  c.due = addDays(today(), ok ? GAPS[c.box] : 1);
}

export function cardMistake(u, id) {
  const c = u.cards[id];
  const a = c && u.analyses[c.gid];
  return a ? a.mistakes.find(m => m.ply === c.ply) : null;
}

const GENERIC = new Set(['middlegame', 'endgame', 'opening', 'long', 'veryLong', 'short', 'crushing', 'advantage', 'mate', 'oneMove']);
export function hintTheme(p) {
  const t = p.themes.find(x => !GENERIC.has(x)) || p.themes[0];
  return THEME_RU[t] || 'Ищи сильнейший ход';
}
