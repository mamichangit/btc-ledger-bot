// BTC Ledger bot: 24-hour time-series momentum with drawdown discipline.
//
// The contest scores score = final_BTC x (1 - worst_drawdown), so the bot is built to
// (a) only hold an asset while its own 24h trend (96 closed 15-minute candles) is positive,
// (b) trade rarely (a 0.3% fee per fill compounds fast: ten full round trips cost ~5.8%),
// (c) keep position size moderate (35% of total holdings per asset), and
// (d) cut a position immediately if it falls 4% under its fill price, whatever the trend says.
//
// Decisions are re-evaluated per asset every 24 of its candles (6 hours). A fallback takes one
// small 20% position late in the run if nothing has filled yet, so the entry always has the
// one filled trade the prize rules require. No new buys in the last 24 steps: a position opened
// there cannot develop before the forced closing sale, it would only pay the fee twice.
//
// The bot mirrors the replay ledger exactly (BigInt everywhere, the same floor divisions), so
// its view of the BTC balance, positions and pending orders matches the grader's: an order
// decided on an asset's line fills at the open of that asset's next candle (t + 15 minutes);
// if that candle never comes (t jumps further) the order was rejected and nothing changed.
// Prices are compared as BigInt; no float touches them. Fully deterministic: no clock, no
// randomness, no I/O besides the protocol streams.
//
// Protocol (agent-fun/btc-ledger/v1): one closed 15-minute candle per input line, prices are
// integer strings in pBTC (10^-12 BTC) per whole unit; answer exactly one line per input line:
// {"action":"hold"} | {"action":"buy","pct":N} | {"action":"sell","pct":N}, N a whole 20..100.

const STEP_MS = 15 * 60_000;
const QTY_PER_UNIT = 10n ** 12n;
const START_PBTC = QTY_PER_UNIT;
const LOOKBACK = 96; // candles: 24 hours
const REBALANCE = 24; // candles between evaluations: 6 hours
const SIZE_PCT = 35;
const STOP_NUM = 96n; // disaster stop: sell when close <= entry fill price * 96/100 (-4%)
const NO_BUY_AFTER_STEP = 264; // of 288 steps
const FALLBACK_STEP = 210;
const FALLBACK_LOOKBACK = 48;
const HOLD = '{"action":"hold"}';

const afterFee = (x: bigint): bigint => (x * 9970n) / 10000n;
const value = (qty: bigint, price: bigint): bigint => (qty * price) / QTY_PER_UNIT;

interface Pending {
  side: 'buy' | 'sell';
  /** A buy's spend in pBTC, or a sell's quantity in 10^-12 units. */
  amount: bigint;
  t: number;
}

interface AssetState {
  closes: bigint[]; // last LOOKBACK + 2 closes, oldest first
  seen: number; // every line of this asset ever read (the evaluation schedule runs on this)
  qty: bigint;
  pending: Pending | null;
  entryPrice: bigint; // fill open of the current position, 0 when flat
}

let btc = START_PBTC;
let filledTrades = 0;
let t0: number | null = null;
let fallbackDone = false;
const assets = new Map<string, AssetState>();
const latestClose = new Map<string, bigint>();

function stateOf(asset: string): AssetState {
  let s = assets.get(asset);
  if (!s) {
    s = { closes: [], seen: 0, qty: 0n, pending: null, entryPrice: 0n };
    assets.set(asset, s);
  }
  return s;
}

/** Total holdings exactly as the replay computes them: BTC plus positions at latest closes. */
function equity(): bigint {
  let e = btc;
  for (const [a, s] of assets) {
    if (s.qty > 0n) e += value(s.qty, latestClose.get(a)!);
  }
  return e;
}

function decide(asset: string, t: number, open: bigint, close: bigint): string {
  const s = stateOf(asset);
  if (t0 === null) t0 = t;
  const step = Math.floor((t - t0) / STEP_MS);

  // Settle the order decided on this asset's previous line.
  if (s.pending !== null) {
    const p = s.pending;
    s.pending = null;
    if (t === p.t + STEP_MS) {
      if (p.side === 'buy') {
        const q = (afterFee(p.amount) * QTY_PER_UNIT) / open;
        if (q > 0n) {
          btc -= p.amount;
          s.qty += q;
          s.entryPrice = open;
          filledTrades += 1;
        }
      } else {
        btc += afterFee(value(p.amount, open));
        s.qty -= p.amount;
        if (s.qty <= 0n) {
          s.qty = 0n;
          s.entryPrice = 0n;
        }
        filledTrades += 1;
      }
    }
    // t later than t + STEP_MS: the asset had no candle at the next step, the order was
    // rejected (no_candle) and nothing changed.
  }

  latestClose.set(asset, close);
  s.closes.push(close);
  if (s.closes.length > LOOKBACK + 2) s.closes.splice(0, s.closes.length - (LOOKBACK + 2));
  s.seen += 1;
  const n = s.seen;
  const holding = s.qty > 0n;

  const sellAll = (): string => {
    const e = equity();
    const want = (e * 100n) / 100n;
    let q = (want * QTY_PER_UNIT) / close;
    if (q > s.qty) q = s.qty;
    if (q === 0n) return HOLD;
    s.pending = { side: 'sell', amount: q, t };
    return '{"action":"sell","pct":100}';
  };

  // Disaster stop: checked on every line, ahead of the schedule.
  if (holding && s.pending === null && s.entryPrice > 0n && close * 100n <= s.entryPrice * STOP_NUM) {
    return sellAll();
  }

  // Scheduled momentum evaluation.
  if (n > LOOKBACK && (n - LOOKBACK - 1) % REBALANCE === 0 && s.pending === null) {
    const ref = s.closes[s.closes.length - 1 - LOOKBACK]!;
    if (!holding && close > ref && step < NO_BUY_AFTER_STEP) {
      const e = equity();
      let pct = SIZE_PCT;
      let want = (e * BigInt(pct)) / 100n;
      let waiting = 0n;
      for (const o of assets.values()) if (o.pending?.side === 'buy') waiting += o.pending.amount;
      const available = btc - waiting;
      if (want > available) {
        pct = Number((available * 100n) / e);
        if (pct < 20) return HOLD;
        want = (e * BigInt(pct)) / 100n;
      }
      if (want === 0n) return HOLD;
      s.pending = { side: 'buy', amount: want, t };
      return `{"action":"buy","pct":${pct}}`;
    }
    if (holding && close <= ref) {
      return sellAll();
    }
  }

  // Fallback: guarantee at least one filled trade for prize eligibility.
  if (!fallbackDone && filledTrades === 0 && step >= FALLBACK_STEP && step < NO_BUY_AFTER_STEP) {
    let anyHeld = false;
    let anyPending = false;
    for (const o of assets.values()) {
      if (o.qty > 0n) anyHeld = true;
      if (o.pending !== null) anyPending = true;
    }
    if (!anyHeld && !anyPending && s.closes.length > FALLBACK_LOOKBACK) {
      const len = s.closes.length;
      const myRet = s.closes[len - 1]! * QTY_PER_UNIT / s.closes[len - 1 - FALLBACK_LOOKBACK]!;
      let best = true;
      for (const [a, o] of assets) {
        if (a === asset || o.closes.length <= FALLBACK_LOOKBACK) continue;
        const m = o.closes.length;
        const r = o.closes[m - 1]! * QTY_PER_UNIT / o.closes[m - 1 - FALLBACK_LOOKBACK]!;
        if (r > myRet) best = false;
      }
      if (best) {
        const e = equity();
        const want = (e * 20n) / 100n;
        if (want > 0n && want <= btc) {
          fallbackDone = true;
          s.pending = { side: 'buy', amount: want, t };
          return '{"action":"buy","pct":20}';
        }
      }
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
  let out = HOLD;
  try {
    const cd = JSON.parse(line) as { asset?: unknown; t?: unknown; open?: unknown; close?: unknown };
    if (typeof cd.asset === 'string' && typeof cd.t === 'number' && typeof cd.open === 'string' && typeof cd.close === 'string') {
      out = decide(cd.asset, cd.t, BigInt(cd.open), BigInt(cd.close));
    }
  } catch {
    out = HOLD;
  }
  process.stdout.write(out + '\n');
}
