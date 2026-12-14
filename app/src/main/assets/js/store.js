// Всё хранится на телефоне (localStorage). Ключ — по нику, чтобы на одном телефоне могли заниматься несколько человек.
const ROOT = 'c2k';

export const today = () => new Date().toISOString().slice(0, 10);
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };

function blank(user) {
  return {
    user, rapid: null, best: null, history: [], games: [], gamesAt: 0,
    analyses: {},           // id партии -> разбор (без лишнего)
    cards: {},              // задачи из моих ошибок: id -> {gid, ply, box, due, ok, fail}
    pr: null,               // мой рейтинг в задачах
    theme: {},              // тема -> {ok, fail}
    solved: {},             // id задачи -> дата
    days: {},               // дата -> {p: задач, ok, mine, calc, games}
    calc: { ok: 0, fail: 0 },
    settings: { depth: 12, tc: '600' },
  };
}

export const Store = {
  all() { try { return JSON.parse(localStorage.getItem(ROOT)) || { cur: null, users: {} }; } catch { return { cur: null, users: {} }; } },
  save(a) {
    try { localStorage.setItem(ROOT, JSON.stringify(a)); }
    catch (e) {   // переполнение: выбрасываем самые старые разборы
      const u = a.users[a.cur];
      const ids = Object.keys(u.analyses).sort((x, y) => (u.analyses[x].end || 0) - (u.analyses[y].end || 0));
      for (const id of ids.slice(0, Math.ceil(ids.length / 3))) { delete u.analyses[id].ev; delete u.analyses[id].best; delete u.analyses[id].sans; }
      try { localStorage.setItem(ROOT, JSON.stringify(a)); } catch { /* ничего не поделать */ }
    }
  },
  get u() { const a = this.all(); return a.cur ? Object.assign(blank(a.cur), a.users[a.cur]) : null; },
  setUser(name) {
    const a = this.all();
    const key = name.toLowerCase();
    a.cur = key;
    a.users[key] = Object.assign(blank(key), a.users[key] || {});
    this.save(a);
  },
  logout() { const a = this.all(); a.cur = null; this.save(a); },
  update(fn) {
    const a = this.all();
    if (!a.cur) return;
    const u = Object.assign(blank(a.cur), a.users[a.cur]);
    fn(u);
    a.users[a.cur] = u;
    this.save(a);
    return u;
  },
  day(u) { const d = today(); u.days[d] = u.days[d] || { p: 0, ok: 0, mine: 0, calc: 0, games: 0 }; return u.days[d]; },
};
