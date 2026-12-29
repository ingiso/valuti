// The expression typed on the keypad. Operators are + − × ÷ (U+2212 for minus), so an ASCII '-'
// can only be the sign of a negative number left behind by "=".
export const OPERATORS = '+−×÷';
const MAX_WHOLE_DIGITS = 13;
const MAX_DECIMALS = 8;
const isOp = c => OPERATORS.includes(c);
const isDigit = c => c >= '0' && c <= '9';
const clean = n => Number(n.toPrecision(15)); // drops binary noise such as 0.30000000000000004

function lastNumber(expr) {
  let i = expr.length;
  while (i > 0 && !isOp(expr[i - 1])) i--;
  return expr.slice(i);
}

export function press(expr, key) {
  const n = lastNumber(expr);
  if (isDigit(key)) {
    if (n.endsWith('%')) return expr;
    if (n === '0') return expr.slice(0, -1) + key;
    if (n.includes('.')) return n.split('.')[1].length >= MAX_DECIMALS ? expr : expr + key;
    return [...n].filter(isDigit).length >= MAX_WHOLE_DIGITS ? expr : expr + key;
  }
  if (key === '.') {
    if (!n) return expr + '0.';
    return n.includes('.') || n.endsWith('%') ? expr : expr + '.';
  }
  if (key === '%') return !/\d/.test(n) || n.endsWith('%') ? expr : expr.replace(/\.$/, '') + '%';
  if (isOp(key)) {
    if (!expr) return expr;
    return (n ? expr.replace(/\.$/, '') : expr.slice(0, -1)) + key;
  }
  return expr;
}

const number = t => t.endsWith('%') ? Number(t.slice(0, -1)) / 100 : Number(t);

function product(part) {
  const t = part.split(/([×÷])/);
  let r = number(t[0]);
  for (let i = 1; i < t.length; i += 2) {
    const n = number(t[i + 1]);
    if (t[i] === '÷' && n === 0) return null;
    r = t[i] === '×' ? r * n : r / n;
  }
  return r;
}

// Value of the expression; a trailing operator is ignored. Null when dividing by zero.
export function evaluate(expr) {
  const e = expr.replace(/[+−×÷]+$/, '');
  if (!e) return 0;
  const t = e.split(/([+−])/);
  let sum = product(t[0]);
  if (sum === null) return null;
  for (let i = 1; i < t.length; i += 2) {
    const part = t[i + 1];
    // "200 + 10%" adds ten percent of the 200, as pocket calculators do.
    const v = /^[^×÷]*%$/.test(part) ? sum * number(part) : product(part);
    if (v === null) return null;
    sum = clean(t[i] === '+' ? sum + v : sum - v);
  }
  return clean(sum);
}

// --- Bulgarian number format: non-breaking space between thousands, decimal comma ---
const shift = (n, by) => {
  const [m, e = 0] = String(n).split('e');
  return Number(m + 'e' + (Number(e) + by));
};

// Two decimals, or more for small amounts, so that a cheap currency does not show as 0,00.
export function rounded(value, extra = 0) {
  if (value === 0) return '0';
  const abs = Math.abs(value);
  const scale = abs >= 1 ? 2 + extra
    : Math.min(12, Math.max(4, 3 - Math.floor(Math.log10(abs))));
  const text = shift(Math.round(shift(clean(abs), scale)), -scale).toFixed(scale);
  const short = text.replace(/(\.\d\d\d*?)0+$/, '$1');
  return (value < 0 && Number(text) ? '-' : '') + short;
}

export const plain = value => {
  const t = rounded(value);
  const s = t.includes('.') ? t.replace(/\.?0+$/, '') : t;
  return s === '0' || s === '-0' ? '' : s;
};

function typedNumber(text) {
  const m = /^(-?)(\d*)(.*)$/.exec(text);
  return (m[1] ? '−' : '') + m[2].replace(/\B(?=(\d{3})+$)/g, '\u00A0') + m[3].replace('.', ',');
}

export const formatExpression = expr =>
  expr.split(/([+−×÷])/).map((t, i) => i % 2 ? ` ${t} ` : typedNumber(t)).join('').trimEnd();
export const formatAmount = value => typedNumber(rounded(value));
export const formatRate = value => typedNumber(rounded(value, 2));
