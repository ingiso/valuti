import { SEED } from './data.js';

// Free daily rates, no key: https://github.com/fawazahmed0/exchange-api
export const SOURCES = [
  'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/eur.min.json',
  'https://latest.currency-api.pages.dev/v1/currencies/eur.min.json',
];
// The lev was replaced by the euro at this fixed rate; market feeds drift away from it.
const BGN_PER_EURO = 1.95583;

export function parse(root) {
  if (!/^\d{4}-\d\d-\d\d$/.test(root?.date)) throw new Error('No date');
  const eur = {};
  for (const [k, v] of Object.entries(root.eur)) if (typeof v === 'number' && v > 0) eur[k.toUpperCase()] = v;
  eur.EUR = 1;
  eur.BGN = BGN_PER_EURO;
  if (Object.keys(eur).length < 100) throw new Error('Incomplete rates');
  return { date: root.date, eur };
}

export const convert = (rates, amount, from, to) => {
  if (from === to) return amount;
  const a = rates.eur[from], b = rates.eur[to];
  return a && b ? amount * b / a : null;
};

// The last downloaded rates, or the shipped ones when those are newer.
export function stored(store) {
  const shipped = parse(SEED);
  try {
    const saved = parse(JSON.parse(store.get('rates')));
    return saved.date >= shipped.date ? saved : shipped;
  } catch { return shipped; }
}

export async function download(store) {
  let failure;
  for (const url of SOURCES) {
    try {
      const res = await fetch(url, { cache: 'no-cache', signal: AbortSignal.timeout(10000) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const json = await res.json();
      const rates = parse(json);
      store.set('rates', JSON.stringify(json));
      store.set('lastCheck', String(Date.now()));
      return rates;
    } catch (e) { failure = e; }
  }
  throw failure;
}
