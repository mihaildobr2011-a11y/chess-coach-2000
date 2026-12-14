// Путь до 2000: этапы, режим занятий, честный прогноз сроков, настройки.
import { Store } from './store.js';
import { register, go, $, $$, esc, toast, icon } from './ui.js';
import { look, setLook, THEMES, BOARDS, PIECES, pieceUrl } from './look.js';

const STAGES = [
  { to: 1000, name: 'Не зевать', rate: 100, focus: [
    'Перед КАЖДЫМ ходом: что атакует соперник? Что у меня без защиты?',
    'Простейшие удары: мат в 1–2 хода, вилка, незащищённые фигуры.',
    'Дебют по принципам: центр пешками, кони и слоны в игру, рокировка, ферзь не рано.',
    'Мат ферзём и ладьёй одинокому королю — уметь ставить без ошибок.',
  ] },
  { to: 1400, name: 'Тактика и счёт', rate: 70, focus: [
    'Каждый день 20–30 задач: связка, вилка, сквозной удар, вскрытое нападение.',
    'Задачи «Считай в уме» — привычка досчитывать вариант до конца, не трогая фигуры.',
    'Пешечные эндшпили: оппозиция, правило квадрата, проходная.',
    'Свой небольшой репертуар: за белых 1.e4 или 1.d4, за чёрных один ответ на каждый — по идеям, не наизусть.',
  ] },
  { to: 1700, name: 'План и эндшпиль', rate: 45, focus: [
    'Комбинации посложнее: отвлечение, завлечение, жертвы, промежуточный ход.',
    'Ладейные эндшпили: Лусена, Филидор, «ладья позади проходной».',
    'Позиционные идеи: слабые поля, открытые линии, худшая фигура, хороший/плохой слон.',
    'Разбор каждой проигранной партии: найти момент, где всё пошло не так, и почему.',
  ] },
  { to: 2000, name: 'Глубина и стабильность', rate: 30, focus: [
    'Длинные варианты (4–6 ходов) и «тихие» сильные ходы.',
    'Защита трудных позиций: не сдаваться, создавать угрозы, ставить ловушки.',
    'Реализация перевеса: размены, ограничение контригры, техника.',
    'Время: дебют быстро, критические моменты — думай 1–2 минуты, в конце не попадать в цейтнот.',
    'Турниры на chess.com и серьёзный разбор каждой партии.',
  ] },
];

function months(r) {
  let m = 0, cur = Math.max(400, r || 800);
  for (const s of STAGES) {
    if (cur >= s.to) continue;
    m += (s.to - cur) / s.rate;
    cur = s.to;
  }
  return m;
}

register('plan', root => {
  const u = Store.u;
  if (!u) { go('login', {}, { replace: true }); return; }
  const r = u.rapid || 800;
  const m = months(r);
  const cur = STAGES.findIndex(s => r < s.to);
  const mText = m < 1 ? 'меньше месяца' : m < 12 ? `около ${Math.round(m)} мес.` : `около ${(m / 12).toFixed(1).replace('.0', '')} г.`;
  root.innerHTML = `<h1>Путь до 2000</h1>
  <div class="card"><p>Сейчас: <b>${u.rapid ?? 'нет рейтинга'}</b> рапид. ${r >= 2000 ? 'Цель достигнута — следующая 2200.' : `При занятиях <b>1 час в день</b> обычно нужно <b>${mText}</b>.`}</p>
  <p class="mut">Средняя оценка. Реальный срок зависит от регулярности занятий, возраста и того, сколько играешь с разбором.</p></div>
  <h2>Каждый день (≈1 час)</h2>
  <div class="card"><ol>
    <li><b>10 мин</b> — задачи из своих ошибок (повтор).</li>
    <li><b>20 мин</b> — задачи на слабые темы (приложение подбирает само).</li>
    <li><b>5–10 мин</b> — «Считай в уме»: весь вариант без движения фигур.</li>
    <li><b>15–25 мин</b> — одна партия 10 минут и её разбор сразу после игры.</li>
  </ol><p class="mut">Лучше каждый день по часу, чем раз в неделю 7 часов. Главное — не количество партий, а разбор.</p></div>
  <h2>Этапы</h2>
  ${STAGES.map((s, i) => `<div class="card" style="${i === cur ? 'border:1px solid var(--acc)' : i < cur ? 'opacity:.6' : ''}">
    <div class="row sp"><b>${i + 1}. ${s.name}</b><span class="tag ${i === cur ? 'warn' : i < cur ? 'ok' : ''}">до ${s.to}${i === cur ? ' · ты здесь' : i < cur ? ' ✓' : ''}</span></div>
    <ul>${s.focus.map(f => `<li>${f}</li>`).join('')}</ul></div>`).join('')}
  <h2>10-минутная партия: время</h2>
  <div class="card"><ul>
    <li>Дебют (первые 10 ходов) — не больше 1,5–2 минут.</li>
    <li>Сложные моменты (взятия, жертвы, размен ферзей) — подумай 1–2 минуты, это окупается.</li>
    <li>Не делай ход сразу в острой позиции — даже 10 секунд проверки спасают от зевка.</li>
    <li>Если осталось меньше минуты — простые надёжные ходы.</li>
  </ul></div>
  <h2>Настройки</h2>
  <button class="full" id="lookbtn" style="margin-bottom:8px">${icon('gear')} Оформление: тема, доска, фигуры</button>
  <div class="card"><label>Глубина анализа партий</label>
  <select id="depth"><option value="10">Быстро (глубина 10)</option><option value="12">Обычно (12)</option><option value="15">Точно (15, медленнее)</option></select>
  <p class="mut">Аккаунт: ${esc(u.user)} · партий разобрано: ${Object.keys(u.analyses).length}</p>
  <button class="sm" id="clear">Удалить разборы и начать заново</button></div>
  <p class="mut" style="font-size:12px">Движок Stockfish (GPLv3), задачи — открытая база lichess.org (CC0), фигуры — cburnett, merida, chessnut, fantasy, spatial, celtic, mpchess. Партии — открытый API chess.com. Приложение не связано с chess.com.</p>`;
  $('#lookbtn').onclick = () => go('look');
  $('#depth').value = String(u.settings.depth || 12);
  $('#depth').onchange = e => { Store.update(x => { x.settings.depth = +e.target.value; }); toast('Сохранено'); };
  let sure = false;
  $('#clear').onclick = () => {
    if (!sure) { sure = true; $('#clear').textContent = 'Точно удалить? Нажми ещё раз'; return; }
    Store.update(x => { x.analyses = {}; x.cards = {}; });
    toast('Разборы удалены');
    go('plan', {}, { replace: true });
  };
});

register('look', root => {
  const mini = set => ['wK', 'wQ', 'bN', 'bP', 'wP', 'bB', 'wR', 'bK'].map((x, i) =>
    `<i style="background-color:${(Math.floor(i / 4) + i) % 2 ? 'var(--dark)' : 'var(--light)'};background-image:url(${pieceUrl(x[0], x[1], set)})"></i>`).join('');
  root.innerHTML = `<h1>Оформление</h1>
  <h2>Тема</h2><div class="opts">${Object.entries(THEMES).map(([k, t]) => `<div class="opt ${look.theme === k ? 'on' : ''}" data-k="theme" data-v="${k}">
    <div class="sw th-${k}"></div>${t}</div>`).join('')}</div>
  <h2>Доска</h2><div class="opts">${Object.entries(BOARDS).map(([k, [t, l, d]]) => `<div class="opt ${look.board === k ? 'on' : ''}" data-k="board" data-v="${k}">
    <div class="sw"><i style="background:${l}"></i><i style="background:${d}"></i><i style="background:${l}"></i><i style="background:${d}"></i></div>${t}</div>`).join('')}</div>
  <h2>Фигуры</h2><div class="opts">${Object.keys(PIECES).map(k => `<div class="opt ${look.pieces === k ? 'on' : ''}" data-k="pieces" data-v="${k}">
    <div class="mini">${mini(k)}</div>${PIECES[k]}</div>`).join('')}</div>`;
  const TH = { graphite: ['#17191D', '#212429', '#D8B15A'], light: ['#F2F0EB', '#FFFFFF', '#2F6B4F'], forest: ['#121B16', '#1A2720', '#D2AE5E'], ocean: ['#0F1724', '#172234', '#53B3C0'] };
  $$('.sw[class*=th-]').forEach(el => { const c = TH[el.className.match(/th-(\w+)/)[1]]; el.innerHTML = c.map(x => `<i style="background:${x}"></i>`).join(''); el.style.border = '1px solid var(--line)'; });
  $$('.opt').forEach(o => o.onclick = () => { setLook(o.dataset.k, o.dataset.v); go('look', {}, { replace: true }); });
});
