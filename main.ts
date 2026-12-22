// Staged basket with slow asymmetric exposure control.
// Idea: beat equal-weight buy-and-hold mainly by carrying less than full
// exposure into drawdowns, while re-risking faster than de-risking so a
// rising final window is not surrendered. Entry is staged over the first
// hours; rebalances are infrequent and threshold-gated to keep churn (and
// the 15bps round-trip cost) low. Small inverse-volatility and relative-
// strength tilts keep the basket close to the baseline it must beat.
import { runBars, type OrderInput } from './vendor/makefun-bars.ts';

const BASE = 0.75; // resting gross exposure
const FLOOR = 0.42;
const CAP = 0.99;
const REBALANCE_EVERY = 8; // bars between target reviews
const THRESHOLD = 0.025; // min |target-current| per symbol, fraction of equity

const history = new Map<string, number[]>();
let exposure = BASE;
let startSeq = -1;

function logReturns(xs: number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < xs.length; i++) out.push(Math.log(xs[i] / xs[i - 1]));
  return out;
}
function stdev(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1));
}

await runBars({
  onBatch(state) {
    if (state.warmingUp) {
      for (const s of state.hello.symbols) {
        const c = state.close(s.symbol);
        if (c !== null) {
          const arr = history.get(s.symbol) ?? [];
          arr.push(Number(c));
          history.set(s.symbol, arr);
        }
      }
      return [];
    }
    if (startSeq < 0) startSeq = state.seq;
    const age = state.seq - startSeq;
    const symbols = state.hello.symbols.map((s) => s.symbol).filter((s) => state.close(s) !== null);
    for (const s of symbols) {
      const arr = history.get(s) ?? [];
      arr.push(Number(state.close(s)!));
      if (arr.length > 200) arr.shift();
      history.set(s, arr);
    }
    if (symbols.length === 0) return [];
    // Review exposure every REBALANCE_EVERY bars from basket trend/vol.
    const staged = age < 3 ? 0.45 : age < 6 ? 0.75 : 1;
    if (age % REBALANCE_EVERY !== 0 && age > 6) return [];
    // Basket 24h momentum and realised vol (equal weight, available history).
    let mom = 0, vol = 0, counted = 0;
    const tilts = new Map<string, number>();
    for (const s of symbols) {
      const xs = history.get(s)!;
      const rets = logReturns(xs.slice(-49));
      const v = stdev(rets);
      const m24 = xs.length > 24 ? Math.log(xs[xs.length - 1] / xs[xs.length - 25]) : 0;
      mom += m24; vol += v; counted++;
      tilts.set(s, (v > 0 ? 1 / (1 + 40 * v) : 1) * Math.exp(Math.max(-0.06, Math.min(0.06, m24))));
    }
    mom /= counted; vol /= counted;
    // Target: trend lifts exposure, vol trims it; move asymmetrically.
    let target = BASE + Math.max(-0.25, Math.min(0.21, mom * 1.2)) - Math.max(0, vol - 0.012) * 4;
    target = Math.max(FLOOR, Math.min(CAP, target));
    const step = target > exposure ? Math.min(0.18, target - exposure) : Math.max(-0.06, target - exposure);
    exposure = Math.max(FLOOR, Math.min(CAP, exposure + step));
    const gross = exposure * staged;
    const tiltSum = [...tilts.values()].reduce((a, b) => a + b, 0);
    const equity = Number(state.equity);
    const orders: OrderInput[] = [];
    for (const s of symbols) {
      const want = (gross * tilts.get(s)! / tiltSum) * equity;
      const have = Number(state.value(s, state.positions.get(s)?.qty ?? 0n));
      const diff = want - have;
      if (Math.abs(diff) < THRESHOLD * equity && age > 6) continue;
      if (diff > 0) {
        const room = Number(state.weightRoom(s));
        const spend = Math.min(diff, room, Number(state.cash) * 0.98);
        if (spend >= Number(state.hello.fees.min_notional_quote_units))
          orders.push({ side: 'buy', symbol: s, notional_quote_units: BigInt(Math.floor(spend)), max_slippage_bps: 300 });
      } else if (have > 0) {
        const qty = state.positions.get(s)!.qty;
        const sellQty = (qty * BigInt(Math.floor(-diff))) / BigInt(Math.max(1, Math.floor(have)));
        if (sellQty > 0n) orders.push({ side: 'sell', symbol: s, qty: sellQty, max_slippage_bps: 300 });
      }
    }
    return orders.slice(0, state.hello.caps.max_orders_per_bar);
  },
});
