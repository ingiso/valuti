import { CURRENCIES } from './data.js';
import { OPERATORS, press, evaluate, plain, formatExpression, formatAmount, formatRate } from './calc.js';
import { convert, stored, download } from './rates.js';

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode: works until closed */ } },
};
const ICONS = {
  back: 'M20,11H7.83l5.59,-5.59L12,4l-8,8 8,8 1.41,-1.41L7.83,13H20v-2z',
  add: 'M19,13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z',
  backspace: 'M22,3H7c-0.69,0 -1.23,0.35 -1.59,0.88L0,12l5.41,8.11c0.36,0.53 0.9,0.89 1.59,0.89h15c1.1,0 2,-0.9 2,-2V5c0,-1.1 -0.9,-2 -2,-2zM19,15.59L17.59,17 14,13.41 10.41,17 9,15.59 12.59,12 9,8.41 10.41,7 14,10.59 17.59,7 19,8.41 15.41,12 19,15.59z',
  check: 'M9,16.17L4.83,12l-1.42,1.41L9,19 21,7l-1.41,-1.41z',
  close: 'M19,6.41L17.59,5 12,10.59 6.41,5 5,6.41 10.59,12 5,17.59 6.41,19 12,13.41 17.59,19 19,17.59 13.41,12z',
  drag: 'M20,9H4v2h16V9zM4,15h16v-2H4v2z',
  drop: 'M7,10l5,5 5,-5z',
  edit: 'M3,17.25V21h3.75L17.81,9.94l-3.75,-3.75L3,17.25zM20.71,7.04c0.39,-0.39 0.39,-1.02 0,-1.41l-2.34,-2.34c-0.39,-0.39 -1.02,-0.39 -1.41,0l-1.83,1.83 3.75,3.75 1.83,-1.83z',
  refresh: 'M17.65,6.35C16.2,4.9 14.21,4 12,4c-4.42,0 -7.99,3.58 -7.99,8s3.57,8 7.99,8c3.73,0 6.84,-2.55 7.73,-6h-2.08c-0.82,2.33 -3.04,4 -5.65,4 -3.31,0 -6,-2.69 -6,-6s2.69,-6 6,-6c1.66,0 3.14,0.69 4.22,1.78L13,11h7V4l-2.35,2.35z',
};
const COMMON = ['EUR', 'USD', 'GBP', 'CHF', 'TRY', 'RON', 'RSD', 'MKD', 'BGN', 'EGP', 'AED', 'JPY', 'CNY'];
const MAX_AGE_MS = 3 * 60 * 60 * 1000;
const names = new Map(CURRENCIES.map(([code, name]) => [code, name]));

// --- small DOM helper: text always goes in as text, never as markup ---
function el(tag, props = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== null && v !== undefined) e.setAttribute(k, v);
  }
  e.append(...children);
  return e;
}
function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(s.namespaceURI, 'path');
  p.setAttribute('d', ICONS[name]);
  s.append(p);
  return s;
}
const flag = code => el('img', { class: 'flag', src: `flags/${code.toLowerCase()}.webp`, alt: '' });
const $ = id => document.getElementById(id);

// --- state ---
let rates = stored(store);
let refreshState = 'idle';
let rows = (store.get('rows') || '').split(',').filter(c => names.has(c));
if (!rows.length) rows = ['EUR', 'USD', 'EGP', 'BGN'];
let active = rows.includes(store.get('active')) ? store.get('active') : rows[0];
let input = store.get('input') ?? '100';
let selected = true;  // the active value is highlighted, and the next digit replaces it
let carried = null;   // unrounded amount carried over from another row, until the input is edited

const amount = () => carried ?? evaluate(input);
const valueOf = code => { const a = amount(); return a === null ? null : convert(rates, a, active, code); };
const calculating = () => [...input].some(c => OPERATORS.includes(c) || c === '%');
function save() {
  store.set('rows', rows.join(','));
  store.set('active', active);
  store.set('input', input);
}

function key(k) {
  if (k === '=') {
    const v = amount();
    if (v === null || !calculating()) return;
    input = plain(v); carried = v; selected = true;
  } else {
    if (k === 'C') input = '';
    else if (k === 'back') {
      input = selected ? '' : input.slice(0, -1);
      if (input === '-') input = '';
    } else input = press(selected && /[\d.]/.test(k) ? '' : input, k);
    carried = null; selected = false;
  }
  save(); drawRows();
}

function activate(code) {
  if (code === active) selected = input !== '' && !selected;
  else {
    const v = valueOf(code);
    active = code;
    input = v === null ? '' : plain(v);
    carried = v;
    selected = input !== '';
    save();
  }
}

function remove(code) {
  if (rows.length === 1) return;
  const next = rows.filter(c => c !== code);
  if (code === active) activate(next[0]);
  rows = next; save();
}

// Shows `to` in the row of `from`; if it already has a row, the two trade places.
function replace(from, to) {
  rows = rows.map(c => c === from ? to : c === to ? from : c);
  if (!rows.includes(active)) active = to; // the typed amount stays and now means the new currency
  save();
}

function shift(code, by) {
  const i = rows.indexOf(code), j = i + by;
  if (j < 0 || j >= rows.length) return false;
  rows.splice(i, 1); rows.splice(j, 0, code);
  save();
  return true;
}

// --- converter ---
function drawHeader() {
  const [y, m, d] = rates.date.split('-').map(Number);
  const date = 'Курсове от ' + new Date(y, m - 1, d)
    .toLocaleDateString('bg-BG', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/\s*г\.?$/, '');
  $('date').textContent = refreshState === 'failed' ? 'Няма връзка. ' + date : date;
  $('date').classList.toggle('warning', refreshState === 'failed');
  $('refresh').classList.toggle('loading', refreshState === 'loading');
}

function caption(code, value) {
  if (code !== active) {
    const r = convert(rates, 1, active, code);
    return r === null ? 'няма курс' : `1 ${active} = ${formatRate(r)} ${code}`;
  }
  if (value === null) return 'не може да се дели на нула';
  return calculating() ? '= ' + formatAmount(value) : names.get(code);
}

function drawRows() {
  $('rows').replaceChildren(...rows.map(code => {
    const on = code === active, value = valueOf(code);
    const text = on ? formatExpression(input) || '0' : value === null ? '—' : formatAmount(value);
    return el('div', { class: on ? 'row active' : 'row' },
      el('button', { class: 'pick', 'aria-label': `Смени ${code}`, onclick: () => go('replace', code) },
        flag(code), el('span', { class: 'code' }, code), icon('drop')),
      el('button', { class: 'value', 'data-code': code, 'aria-pressed': on, onclick: () => { activate(code); drawRows(); } },
        el('span', { class: 'number' },
          el('bdi', { class: on && selected ? 'selected' : null }, text)),
        el('span', { class: 'caption' }, el('bdi', {}, caption(code, value)))));
  }));
  // Long amounts shrink until they fit, because a cut number would read as a different one.
  for (const box of document.querySelectorAll('#rows .number, #rows .caption')) {
    const text = box.firstElementChild;
    let size = parseFloat(getComputedStyle(box).fontSize);
    while (text.offsetWidth > box.clientWidth && size > 8) box.style.fontSize = --size + 'px';
  }
}

const KEYS = [
  ['C', 'clear', 'Изчисти'], ['7'], ['8'], ['9'], ['÷', 'op', 'Делено на'],
  ['back', 'clear', 'Изтрий последния знак'], ['4'], ['5'], ['6'], ['×', 'op', 'По'],
  ['%', 'op', 'Процент'], ['1'], ['2'], ['3'], ['−', 'op', 'Минус'],
  ['0'], ['.', 'digit', 'Запетая'], ['=', 'equals', 'Равно'], ['+', 'op', 'Плюс'],
];
$('pad').append(...KEYS.map(([k, kind = 'digit', label]) =>
  el('button', { class: 'key ' + kind, 'data-key': k, 'aria-label': label, onclick: () => key(k) },
    k === 'back' ? icon('backspace') : k === '.' ? ',' : k)));
$('refresh').append(icon('refresh'));
$('refresh').addEventListener('click', refresh);
$('manage').prepend(icon('edit'));
$('manage').addEventListener('click', () => go('manage'));

// --- currency screens ---
const label = code => el('span', { class: 'label' }, el('b', {}, code), el('small', {}, names.get(code)));

function drawManage() {
  $('mine').replaceChildren(...rows.map(code => {
    const handle = el('button', { class: 'handle', 'aria-label': `Премести ${code}` }, icon('drag'));
    const item = el('li', { 'data-code': code }, handle, flag(code), label(code));
    if (rows.length > 1) {
      item.append(el('button', { class: 'icon', 'aria-label': `Премахни ${code}`, onclick: () => { remove(code); drawManage(); } }, icon('close')));
    }
    handle.addEventListener('keydown', e => {
      const by = { ArrowUp: -1, ArrowDown: 1 }[e.key];
      if (!by) return;
      e.preventDefault();
      if (shift(code, by)) { drawManage(); document.querySelector(`#mine [data-code=${code}] .handle`).focus(); }
    });
    handle.addEventListener('pointerdown', e => {
      handle.setPointerCapture(e.pointerId);
      let startY = e.clientY;
      const height = item.offsetHeight;
      item.classList.add('lifted');
      const move = ev => {
        let dy = ev.clientY - startY;
        while (dy > height / 2 && shift(code, 1)) { swap(1); dy -= height; startY += height; }
        while (dy < -height / 2 && shift(code, -1)) { swap(-1); dy += height; startY -= height; }
        item.style.transform = `translateY(${dy}px)`;
      };
      // Move the neighbour, not the dragged row: re-inserting the row would end the pointer capture.
      const swap = by => {
        if (by > 0) item.before(item.nextElementSibling);
        else item.after(item.previousElementSibling);
      };
      const end = () => { handle.removeEventListener('pointermove', move); drawManage(); };
      handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', end, { once: true });
      handle.addEventListener('pointercancel', end, { once: true });
    });
    return item;
  }));
}

let replacing = null;
function drawPicker() {
  const q = $('search').value.trim().toLowerCase();
  let found = CURRENCIES.filter(c => c.some(t => t.toLowerCase().includes(q)));
  const rank = c => { const i = COMMON.indexOf(c[0]); return i < 0 ? COMMON.length : i; };
  if (!q) found = found.sort((a, b) => rank(a) - rank(b));
  $('none').hidden = found.length > 0;
  $('none').textContent = `Няма валута, която отговаря на „${$('search').value}“.`;
  $('found').replaceChildren(...found.map(([code]) => {
    const b = el('button', { 'data-code': code, onclick: () => choose(code) }, flag(code), label(code));
    b.querySelector('img').loading = 'lazy';
    if (rows.includes(code)) b.append(icon('check'));
    return el('li', {}, b);
  }));
}
function choose(code) {
  if (replacing) replace(replacing, code);
  else if (!rows.includes(code)) { rows.push(code); save(); }
  history.back();
}
$('search').addEventListener('input', drawPicker);

// --- screens; history entries make the edge swipe go back ---
function show(state) {
  const s = state?.screen ?? 'converter';
  replacing = s === 'replace' ? state.code : null;
  $('converter').hidden = s !== 'converter';
  $('managing').hidden = s !== 'manage';
  $('picker').hidden = s !== 'add' && s !== 'replace';
  if (s === 'converter') { drawHeader(); drawRows(); }
  else if (s === 'manage') drawManage();
  else {
    $('pickerTitle').textContent = replacing ? 'Смени ' + replacing : 'Добави валута';
    $('search').value = '';
    drawPicker();
    $('found').parentElement.scrollTop = 0;
  }
}
function go(screen, code) {
  history.pushState({ screen, code }, '');
  show(history.state);
}
addEventListener('popstate', e => show(e.state));
document.querySelectorAll('.back').forEach(b => { b.append(icon('back')); b.addEventListener('click', () => history.back()); });
$('add').prepend(icon('add'));
$('add').addEventListener('click', () => go('add'));
addEventListener('resize', drawRows);

// --- rates ---
async function refresh() {
  if (refreshState === 'loading') return;
  refreshState = 'loading'; drawHeader();
  try {
    const fresh = await download(store);
    if (fresh.date >= rates.date) rates = fresh; // the site can lag a day behind the shipped rates
    refreshState = 'idle';
  }
  catch { refreshState = 'failed'; }
  drawHeader(); drawRows();
}
function refreshIfStale() {
  const age = Date.now() - Number(store.get('lastCheck'));
  if (!(age >= 0 && age < MAX_AGE_MS)) refresh();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshIfStale(); });

history.replaceState(null, '');
show(null);
refreshIfStale();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
