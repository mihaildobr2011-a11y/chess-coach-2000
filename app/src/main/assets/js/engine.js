// Обёртка над Stockfish (WebAssembly в отдельном потоке). Команды выполняются по очереди.
export class Engine {
  constructor(url = 'lib/stockfish-19-lite-single.js') {
    this.w = new Worker(url);
    this.listeners = [];
    this.q = Promise.resolve();
    this.w.onmessage = e => {
      const l = String(e.data);
      for (const f of this.listeners.slice()) f(l);
    };
    this.ready = this._wait('uci', 'uciok').then(() => this._wait('isready', 'readyok'));
  }

  send(c) { this.w.postMessage(c); }
  _off(f) { this.listeners = this.listeners.filter(x => x !== f); }
  _wait(cmd, token) {
    return new Promise(res => {
      const f = l => { if (l.startsWith(token)) { this._off(f); res(); } };
      this.listeners.push(f);
      this.send(cmd);
    });
  }

  // Анализ позиции. Оценка — с точки зрения того, чей ход: {cp, mate, pv[], best, lines[]}
  analyse(fen, { depth = 12, movetime = 0, multipv = 1, options = null } = {}) {
    const job = this.q.then(() => this.ready).then(() => new Promise(res => {
      const lines = {};
      const f = l => {
        if (l.startsWith('info') && l.includes(' pv ') && l.includes(' score ')) {
          const mk = l.match(/ multipv (\d+)/);
          const k = mk ? +mk[1] : 1;
          const sc = l.match(/ score (cp|mate) (-?\d+)/);
          if (!sc || / (lowerbound|upperbound)/.test(l)) return;
          lines[k] = {
            cp: sc[1] === 'cp' ? +sc[2] : null,
            mate: sc[1] === 'mate' ? +sc[2] : null,
            pv: l.split(' pv ')[1].trim().split(/\s+/),
            depth: +(l.match(/ depth (\d+)/) || [0, 0])[1],
          };
        } else if (l.startsWith('bestmove')) {
          this._off(f);
          const bm = l.split(/\s+/)[1];
          const arr = Object.keys(lines).sort((a, b) => a - b).map(k => lines[k]);
          const top = arr[0] || { cp: 0, mate: null, pv: [] };
          res({ ...top, best: bm && bm !== '(none)' ? bm : null, lines: arr });
        }
      };
      this.listeners.push(f);
      if (options) for (const [k, v] of Object.entries(options)) this.send(`setoption name ${k} value ${v}`);
      this.send('setoption name MultiPV value ' + multipv);
      this.send('position fen ' + fen);
      this.send(movetime ? 'go movetime ' + movetime : 'go depth ' + depth);
    }));
    this.q = job.catch(() => {});
    return job;
  }

  stop() { this.send('stop'); }
  terminate() { this.w.terminate(); }
}

// ---- оценки и «шанс на победу»
// ev — оценка с точки зрения белых: {cp} или {mate}. Мат +N — белые ставят мат.
export function toWhite(res, turn) {
  const s = turn === 'w' ? 1 : -1;
  if (res.mate !== null && res.mate !== undefined) return { mate: s * res.mate, cp: null };
  return { cp: s * (res.cp || 0), mate: null };
}

export function winPct(ev, color = 'w') {   // 0..100, шанс на победу для color
  let w;
  if (ev.mate !== null && ev.mate !== undefined) w = ev.mate > 0 ? 100 : ev.mate < 0 ? 0 : 50;
  else {
    const cp = Math.max(-1000, Math.min(1000, ev.cp));
    w = 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
  }
  return color === 'w' ? w : 100 - w;
}

export function evText(ev) {
  if (ev.mate !== null && ev.mate !== undefined) return (ev.mate > 0 ? '+' : '-') + 'M' + Math.abs(ev.mate);
  const v = ev.cp / 100;
  return (v > 0 ? '+' : '') + v.toFixed(1);
}
