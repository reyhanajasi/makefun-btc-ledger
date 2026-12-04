// BTC Ledger bot: multi-horizon trend-following on ETH / SOL / RAY quoted in BTC.
//
// Original design (not a copy of either kit baseline):
//   - Per asset, log closes in BTC terms feed a fast (16-candle / 4h) and a slow
//     (96-candle / 24h) momentum, plus a 48-candle EMA trend filter and a
//     24-candle rolling volatility filter.
//   - Entry: fast momentum > +2% AND slow momentum > +0.5% AND price above the
//     long EMA, while volatility is calm and the equity drawdown is small.
//     Buys 35% of total holdings. One add-on of 25% if the trend strengthens.
//   - Exit: sell everything when fast momentum turns < -1%, or price falls
//     below the 48-candle EMA, or a 3% trailing stop from the peak since entry,
//     or a 3% hard stop from the entry price.
//   - Drawdown guard: no new entries past a 3% equity drawdown from peak;
//     entries resume once equity recovers. A 5% drawdown blocks entries too.
//   - Eligibility fallback: if no trade has filled by step 240, buy 20% of the
//     relatively strongest asset once, so the entry always clears the
//     minimum-one-trade bar even in a flat or falling final window.
//   - A cooldown of 8 candles after an exit keeps the bot out of whipsaws.
//
// The bot keeps a shadow ledger (BigInt pBTC, exactly the replay's integer
// arithmetic: floor divisions, 0.3% fee, fills at the next candle's open) so
// it never issues a buy the replay would reject for insufficient BTC and
// never sells a position it does not hold. Decisions are fully deterministic:
// no randomness, no clock, no network, no file reads — stdin only.
//
// Protocol (agent-fun/btc-ledger/v1): one JSON candle line in, exactly one
// decision line out, before the next line is sent. Node 22 runs this file
// directly (erasable TypeScript, no imports, no dependencies).

const STEP_MS = 15 * 60_000;
const PBTC = 1_000_000_000_000n; // pBTC per BTC
const QTY_PER_UNIT = 1_000_000_000_000n;
const FEE_NUM = 9970n; // 0.3% fee: keep 9970 / 10000
const FEE_DEN = 10_000n;
const START_PBTC = PBTC;
const HOLD = '{"action":"hold"}\n';

// ---- strategy parameters (chosen on the practice window, kept on plateaus,
// ---- see STRATEGY.md for the sensitivity summary) ----
const FAST = 16; // candles: fast momentum horizon (4h)
const SLOW = 96; // candles: slow momentum horizon (24h)
const LONG_EMA = 48; // candles: trend-filter EMA
const SHORT_EMA = 48; // candles: exit EMA
const VOL_WIN = 24; // candles: rolling volatility window
const ENTRY_FAST = 0.02; // fast log-return needed to enter
const ENTRY_SLOW = 0.005; // slow log-return needed to enter
const ADD_FAST = 0.02; // fast log-return needed to add on
const EXIT_FAST = -0.01; // fast log-return that exits
const TRAIL_STOP = 0.03; // trailing stop from peak since entry
const HARD_STOP = 0.03; // hard stop from entry price
const VOL_MAX = 0.012; // max 15m return std to enter
const BUY_PCT = 35; // % of total holdings on entry
const ADD_PCT = 25; // % of total holdings on add-on
const MAX_POS_PCT = 60; // max position value, % of total holdings
const DD_HALT = 0.03; // equity drawdown that blocks new entries
const COOL = 8; // candles of cooldown after an exit
const FALLBACK_STEP = 240; // step from which the eligibility fallback may fire
const FALLBACK_PCT = 20; // % of total holdings for the fallback probe

const value = (qty: bigint, price: bigint): bigint => (qty * price) / QTY_PER_UNIT;
const afterFee = (x: bigint): bigint => (x * FEE_NUM) / FEE_DEN;

interface Pending {
  side: 'buy' | 'sell';
  amount: bigint; // buy: spend in pBTC; sell: quantity in 10^-12 units
  t: number; // close time of the line the order was decided on
}

interface AssetState {
  closes: number[]; // log closes in BTC terms
  emaLong: number | null;
  emaShort: number | null;
  entryPx: number | null; // log fill price of the current position
  peakPx: number | null; // log peak since entry
  added: boolean; // add-on already used for this position
  coolUntil: number; // step index before which no re-entry
}

const assets = new Map<string, AssetState>();
function assetState(a: string): AssetState {
  let s = assets.get(a);
  if (s === undefined) {
    s = { closes: [], emaLong: null, emaShort: null, entryPx: null, peakPx: null, added: false, coolUntil: -1 };
    assets.set(a, s);
  }
  return s;
}

// ---- shadow ledger (mirrors the replay engine) ----
let btc = START_PBTC;
const qty = new Map<string, bigint>();
const latest = new Map<string, bigint>();
const pending = new Map<string, Pending>();
let filledTrades = 0;
let fallbackDone = false;
let eqPeak = START_PBTC; // peak shadow equity, pBTC
let t0: number | null = null;

function equity(): bigint {
  let e = btc;
  for (const [a, q] of qty) {
    if (q > 0n) e += value(q, latest.get(a)!);
  }
  return e;
}

function pendingBuySpend(): bigint {
  let s = 0n;
  for (const p of pending.values()) if (p.side === 'buy') s += p.amount;
  return s;
}

/** Settle this asset's pending order, if it was decided on the previous step. */
function settle(asset: string, t: number, open: bigint): void {
  const p = pending.get(asset);
  if (p === undefined) return;
  pending.delete(asset);
  if (t !== p.t + STEP_MS) return; // gap: the order never filled (no_candle)
  const st = assetState(asset);
  if (p.side === 'buy') {
    const q = (afterFee(p.amount) * QTY_PER_UNIT) / open;
    if (q === 0n) return; // zero_qty: rejected at the fill, takes no BTC
    btc -= p.amount;
    qty.set(asset, (qty.get(asset) ?? 0n) + q);
    filledTrades += 1;
    const fillPx = Math.log(Number(open) / 1e12);
    if (st.entryPx === null) {
      st.entryPx = fillPx;
      st.peakPx = fillPx;
      st.added = false;
    } else if (st.peakPx !== null && fillPx > st.peakPx) {
      st.peakPx = fillPx;
    }
  } else {
    const gross = value(p.amount, open);
    btc += afterFee(gross);
    qty.set(asset, (qty.get(asset) ?? 0n) - p.amount);
    filledTrades += 1;
    st.entryPx = null;
    st.peakPx = null;
  }
}

function ema(prev: number | null, x: number, n: number): number {
  const k = 2 / (n + 1);
  return prev === null ? x : prev + k * (x - prev);
}

/** Try to issue a buy of pct% of equity; returns the decision or null. */
function tryBuy(asset: string, t: number, pct: number): string | null {
  const e = equity();
  const want = (e * BigInt(pct)) / 100n;
  // Conservative: the replay rejects a buy when spend exceeds BTC less the
  // spend of buys still waiting to fill; the shadow BTC has not yet deducted
  // fills whose lines have not arrived, so subtract every pending buy. But a
  // sell decided on the previous step has already filled in the replay at
  // this step's opens even when that asset's line has not arrived yet, so
  // credit its expected proceeds (valued at the latest close) to the balance
  // available for this check. An over-estimate only costs a rejected decision,
  // never a filled trade the replay would refuse.
  let available = btc - pendingBuySpend();
  for (const [a, p] of pending) {
    if (p.side === 'sell' && p.t + STEP_MS === t) {
      available += afterFee(value(p.amount, latest.get(a) ?? 0n));
    }
  }
  if (want > available) return null;
  pending.set(asset, { side: 'buy', amount: want, t });
  return `{"action":"buy","pct":${pct}}\n`;
}

/** Try to issue a sell of pct% of equity; returns the decision or null. */
function trySell(asset: string, t: number, pct: number, close: bigint): string | null {
  const left = qty.get(asset) ?? 0n;
  if (left <= 0n) return null;
  const e = equity();
  const want = (e * BigInt(pct)) / 100n;
  const q = (want * QTY_PER_UNIT) / close;
  if (q === 0n) return null;
  pending.set(asset, { side: 'sell', amount: q >= left ? left : q, t });
  return `{"action":"sell","pct":${pct}}\n`;
}

function decide(line: string): string {
  let c: { asset?: unknown; t?: unknown; open?: unknown; close?: unknown };
  try {
    c = JSON.parse(line);
  } catch {
    return HOLD;
  }
  if (c === null || typeof c !== 'object') return HOLD;
  const { asset, t, open, close } = c;
  if (
    typeof asset !== 'string' ||
    !Number.isSafeInteger(t) ||
    typeof open !== 'string' ||
    typeof close !== 'string' ||
    !/^[0-9]{1,20}$/.test(open) ||
    !/^[0-9]{1,20}$/.test(close)
  ) {
    return HOLD;
  }
  const o = BigInt(open);
  const k = BigInt(close);
  if (o === 0n || k === 0n) return HOLD;
  if (t0 === null) t0 = t as number;
  const step = Math.round(((t as number) - t0) / STEP_MS);

  settle(asset, t as number, o);
  latest.set(asset, k);
  if (!qty.has(asset)) qty.set(asset, 0n);

  const st = assetState(asset);
  const px = Math.log(Number(k) / 1e12);
  st.closes.push(px);
  st.emaLong = ema(st.emaLong, px, LONG_EMA);
  st.emaShort = ema(st.emaShort, px, SHORT_EMA);

  const eq = equity();
  if (eq > eqPeak) eqPeak = eq;
  const dd = Number(eqPeak - eq) / Number(eqPeak);

  const h = st.closes;
  const ret = (n: number): number => (h.length > n ? px - h[h.length - 1 - n] : 0);
  const fast = ret(FAST);
  const slow = ret(SLOW);
  let vol = 0;
  if (h.length > VOL_WIN) {
    const rs: number[] = [];
    for (let i = h.length - VOL_WIN; i < h.length; i++) rs.push(h[i] - h[i - 1]);
    const m = rs.reduce((a, b) => a + b, 0) / rs.length;
    vol = Math.sqrt(rs.reduce((a, r) => a + (r - m) * (r - m), 0) / rs.length);
  }

  const held = (qty.get(asset) ?? 0n) > 0n;
  if (held) {
    if (st.peakPx !== null && px > st.peakPx) st.peakPx = px;
    const trailHit = st.peakPx !== null && px < st.peakPx - Math.log1p(TRAIL_STOP);
    const hardHit = st.entryPx !== null && px < st.entryPx - Math.log1p(HARD_STOP);
    if (fast < EXIT_FAST || px < (st.emaShort as number) || trailHit || hardHit) {
      st.coolUntil = step + COOL;
      return trySell(asset, t as number, 100, k) ?? HOLD;
    }
    const posVal = value(qty.get(asset) ?? 0n, k);
    if (!st.added && fast > ADD_FAST && slow > 0 && dd < DD_HALT && posVal < (eq * BigInt(MAX_POS_PCT)) / 100n) {
      st.added = true;
      return tryBuy(asset, t as number, ADD_PCT) ?? HOLD;
    }
    return HOLD;
  }

  // Flat: no new entries while the equity drawdown is deep.
  if (dd < DD_HALT && step >= st.coolUntil && h.length > SLOW && fast > ENTRY_FAST && slow > ENTRY_SLOW && px > (st.emaLong as number) && vol < VOL_MAX) {
    return tryBuy(asset, t as number, BUY_PCT) ?? HOLD;
  }

  // Eligibility fallback: if nothing has filled by step 240, take one 20%
  // probe in the relatively strongest asset, so the entry always clears the
  // minimum-one-trade bar even in a flat or falling final window.
  if (!fallbackDone && step >= FALLBACK_STEP && filledTrades === 0 && h.length > SLOW) {
    let strongest = -Infinity;
    for (const s of assets.values()) {
      if (s.closes.length > SLOW) {
        const r = s.closes[s.closes.length - 1] - s.closes[s.closes.length - 1 - SLOW];
        if (r > strongest) strongest = r;
      }
    }
    if (slow >= strongest) {
      fallbackDone = true;
      return tryBuy(asset, t as number, FALLBACK_PCT) ?? HOLD;
    }
  }
  return HOLD;
}

async function* stdinLines(): AsyncGenerator<string> {
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      yield rest.subarray(0, nl).toString('utf8');
      rest = rest.subarray(nl + 1);
    }
  }
  if (rest.length > 0) yield rest.toString('utf8');
}

for await (const line of stdinLines()) {
  if (!process.stdout.write(decide(line))) {
    await new Promise<void>((resolve) => process.stdout.once('drain', resolve));
  }
}
