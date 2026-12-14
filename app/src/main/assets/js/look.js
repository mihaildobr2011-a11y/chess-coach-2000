// Оформление: тема приложения, цвет доски, набор фигур. Общее для всех игроков на телефоне.
const KEY = 'c2k_look';

export const THEMES = {
  graphite: 'Графит', light: 'Светлая', forest: 'Лесная', ocean: 'Океан',
};
export const BOARDS = {
  green: ['Турнирная', '#EEEED2', '#769656'], wood: ['Дерево', '#F0D9B5', '#B58863'], blue: ['Голубая', '#DEE3E6', '#8CA2AD'],
  slate: ['Сланец', '#D7DCE0', '#6F8190'], marble: ['Мрамор', '#E9E5DB', '#A49D8E'], violet: ['Сирень', '#ECE6F2', '#9583B3'],
};
export const PIECES = {
  cburnett: 'Классика', merida: 'Мерида', chessnut: 'Каштан', fantasy: 'Фэнтези', spatial: 'Объём', celtic: 'Кельтские', mpchess: 'Строгие',
};

export const look = Object.assign({ theme: 'graphite', board: 'green', pieces: 'cburnett' }, (() => {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
})());

export function applyLook() {
  document.body.dataset.theme = look.theme;
  const b = BOARDS[look.board] || BOARDS.green;
  document.body.style.setProperty('--light', b[1]);
  document.body.style.setProperty('--dark', b[2]);
}

export function setLook(k, v) {
  look[k] = v;
  localStorage.setItem(KEY, JSON.stringify(look));
  applyLook();
}

export const pieceUrl = (c, p, set = look.pieces) => `pieces/${set}/${c}${p.toUpperCase()}.svg`;
