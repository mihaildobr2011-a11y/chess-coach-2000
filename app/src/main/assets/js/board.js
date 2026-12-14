// Шахматная доска: показ позиции, ход нажатием или перетаскиванием, стрелки и подсветка.
// Сама доска ходы не применяет — она сообщает о попытке хода через onMove(), а решает экран.
import { Chess } from '../lib/chess.js';
import { pieceUrl } from './look.js';

const FILES = 'abcdefgh';
const PIECE_IMG = (c, p) => pieceUrl(c, p);

export class Board {
  constructor(el, opts = {}) {
    this.el = el;
    this.orientation = opts.orientation || 'w';
    this.onMove = opts.onMove || (() => {});
    this.canMove = opts.canMove || (() => true);   // можно ли сейчас ходить (и какой стороной)
    this.chess = new Chess();
    this.sel = null;
    this.last = null;
    this.marks = {};       // квадрат -> класс подсветки
    this.arrows = [];
    this.badge = null;     // значок оценки хода: {sq, cls, glyph}
    this.frozenFen = null; // режим «счёт в уме»: показываем одну позицию, а ходы проверяем по другой
    el.classList.add('board');
    el.innerHTML = '';
    this.sqEls = {};
    for (let i = 0; i < 64; i++) {
      const d = document.createElement('div');
      d.className = 'sq';
      el.appendChild(d);
    }
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.svg.setAttribute('viewBox', '0 0 8 8');
    this.svg.classList.add('arrows');
    el.appendChild(this.svg);
    this.promo = document.createElement('div');
    this.promo.className = 'promo hidden';
    el.appendChild(this.promo);
    this._bindPointer();
    this.setFen(new Chess().fen());
  }

  setFen(fen, last = null) {
    this.chess.load(fen);
    this.last = last;
    this.sel = null;
    this.render();
  }

  setOrientation(c) { this.orientation = c; this.render(); }
  setArrows(a) { this.arrows = a || []; this.renderArrows(); }
  setMarks(m) { this.marks = m || {}; this.render(); }
  setBadge(b) { this.badge = b; this.render(); }

  sqAt(i) {   // индекс клетки на экране -> имя клетки
    const r = Math.floor(i / 8), f = i % 8;
    return this.orientation === 'w' ? FILES[f] + (8 - r) : FILES[7 - f] + (r + 1);
  }
  xy(sq) {
    const f = FILES.indexOf(sq[0]), r = +sq[1];
    return this.orientation === 'w' ? [f, 8 - r] : [7 - f, r - 1];
  }

  render() {
    const view = this.frozenFen ? new Chess(this.frozenFen) : this.chess;
    const kids = this.el.children;
    const targets = new Set();
    if (this.sel && !this.frozenFen) for (const m of this.chess.moves({ square: this.sel, verbose: true })) targets.add(m.to);
    const checkSq = view.inCheck() ? this._kingSq(view, view.turn()) : null;
    for (let i = 0; i < 64; i++) {
      const sq = this.sqAt(i), d = kids[i];
      const f = FILES.indexOf(sq[0]), r = +sq[1];
      const p = view.get(sq);
      let cls = 'sq ' + ((f + r) % 2 ? 'light' : 'dark');
      if (this.last && (this.last.from === sq || this.last.to === sq)) cls += ' last';
      if (this.sel === sq) cls += ' sel';
      if (this.marks[sq]) cls += ' ' + this.marks[sq];
      if (checkSq === sq) cls += ' check';
      if (targets.has(sq)) cls += this.chess.get(sq) ? ' cap' : ' mv';
      d.className = cls;
      d.dataset.sq = sq;
      let lab = '';
      const col = i % 8, row = Math.floor(i / 8);
      if (col === 0) lab += `<span class="rk">${sq[1]}</span>`;
      if (row === 7) lab += `<span class="fl">${sq[0]}</span>`;
      if (p) lab += `<i class="pc" style="background-image:url(${PIECE_IMG(p.color, p.type)})"></i>`;
      if (this.badge && this.badge.sq === sq) lab += `<b class="badge cb-${this.badge.cls}">${this.badge.glyph}</b>`;
      d.innerHTML = lab;
    }
    this.renderArrows();
  }

  _kingSq(ch, color) {
    for (const row of ch.board()) for (const p of row) if (p && p.type === 'k' && p.color === color) return p.square;
    return null;
  }

  renderArrows() {
    let h = '<defs>';
    const cols = { g: '#3fae5a', r: '#e05252', b: '#4a90d9', y: '#e9b949' };
    for (const k in cols) h += `<marker id="ah${k}" markerWidth="4" markerHeight="4" refX="2.2" refY="2" orient="auto"><path d="M0,0 L4,2 L0,4 z" fill="${cols[k]}"/></marker>`;
    h += '</defs>';
    for (const a of this.arrows) {
      const [x1, y1] = this.xy(a.from), [x2, y2] = this.xy(a.to);
      const cx1 = x1 + .5, cy1 = y1 + .5, cx2 = x2 + .5, cy2 = y2 + .5;
      const len = Math.hypot(cx2 - cx1, cy2 - cy1), sh = .35;
      const ex = cx2 - (cx2 - cx1) / len * sh, ey = cy2 - (cy2 - cy1) / len * sh;
      const c = a.color || 'g';
      h += `<line x1="${cx1}" y1="${cy1}" x2="${ex}" y2="${ey}" stroke="${cols[c]}" stroke-width=".16" stroke-linecap="round" opacity=".85" marker-end="url(#ah${c})"/>`;
    }
    this.svg.innerHTML = h;
  }

  _tryMove(from, to) {
    const ms = this.chess.moves({ square: from, verbose: true }).filter(m => m.to === to);
    if (!ms.length) return false;
    if (ms.some(m => m.promotion)) {
      this._askPromo(this.chess.turn(), p => this.onMove({ from, to, promotion: p }));
    } else {
      this.onMove({ from, to });
    }
    return true;
  }

  _askPromo(color, cb) {
    this.promo.innerHTML = '';
    for (const p of ['q', 'r', 'b', 'n']) {
      const b = document.createElement('div');
      b.style.backgroundImage = `url(${PIECE_IMG(color, p)})`;
      b.onclick = e => { e.stopPropagation(); this.promo.classList.add('hidden'); cb(p); };
      this.promo.appendChild(b);
    }
    this.promo.classList.remove('hidden');
  }

  _bindPointer() {
    let drag = null;
    const sqFromEvent = e => {
      const r = this.el.getBoundingClientRect();
      const x = Math.floor((e.clientX - r.left) / r.width * 8), y = Math.floor((e.clientY - r.top) / r.height * 8);
      if (x < 0 || x > 7 || y < 0 || y > 7) return null;
      return this.sqAt(y * 8 + x);
    };
    const mine = sq => {
      const p = this.chess.get(sq);
      return p && p.color === this.chess.turn() && this.canMove(p.color);
    };
    this.el.addEventListener('pointerdown', e => {
      if (!this.promo.classList.contains('hidden')) return;
      const sq = sqFromEvent(e);
      if (!sq) return;
      if (this.sel && this.sel !== sq && !mine(sq)) {
        const from = this.sel;
        this.sel = null;
        if (!this._tryMove(from, sq)) this.render();
        return;
      }
      if (mine(sq)) {
        this.sel = sq;
        this.render();
        const r = this.el.getBoundingClientRect();
        const ghost = document.createElement('div');
        ghost.className = 'ghost';
        ghost.style.width = ghost.style.height = r.width / 8 + 'px';
        const p = this.chess.get(sq);
        ghost.style.backgroundImage = `url(${PIECE_IMG(p.color, p.type)})`;
        drag = { from: sq, ghost, moved: false, x0: e.clientX, y0: e.clientY, size: r.width / 8 };
        this.el.setPointerCapture(e.pointerId);
      } else if (this.sel) {
        this.sel = null;
        this.render();
      }
    });
    this.el.addEventListener('pointermove', e => {
      if (!drag) return;
      if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 6) return;
      if (!drag.moved) {
        drag.moved = true;
        document.body.appendChild(drag.ghost);
        const pc = this.el.querySelector(`.sq[data-sq="${drag.from}"] .pc`);
        if (pc) pc.style.visibility = 'hidden';
      }
      drag.ghost.style.left = e.clientX - drag.size / 2 + 'px';
      drag.ghost.style.top = e.clientY - drag.size / 2 + 'px';
    });
    const end = e => {
      if (!drag) return;
      const d = drag;
      drag = null;
      if (d.ghost.parentNode) d.ghost.remove();
      if (!d.moved) return;          // это был просто тап — фигура осталась выбранной
      const sq = sqFromEvent(e);
      this.sel = null;
      if (!sq || sq === d.from || !this._tryMove(d.from, sq)) this.render();
    };
    this.el.addEventListener('pointerup', end);
    this.el.addEventListener('pointercancel', end);
  }
}

export function uciToMove(uci) {
  return { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined };
}
