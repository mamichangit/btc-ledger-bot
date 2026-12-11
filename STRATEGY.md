# Strategy: 24h time-series momentum with drawdown discipline

## What the bot does

The score is `final_BTC × (1 − worst_drawdown)`, so the bot is designed backwards from
that formula: drawdown is as expensive as return, and fees (0.3% per fill) compound
against both. The bot therefore trades rarely, only with a confirmed trend, and caps
the damage any single position can do.

Per asset (ETH, SOL, RAY, each quoted in BTC):

- **Signal.** Every 24 closed candles (6 hours), compare the latest close with the
  close 96 candles (24 hours) earlier. The 24h time-series momentum of the asset
  against BTC is the only signal.
- **Entry.** If flat and the 24h return is positive, buy **35% of total holdings**.
  If the BTC balance cannot fund 35% (other positions are open), the size is reduced
  to what the balance funds, and skipped if that falls below the 20% minimum trade.
- **Exit.** If holding and the 24h return is zero or negative at an evaluation, sell
  100%. Independently of the schedule, a **disaster stop** sells 100% on any candle
  whose close is at or below 96% of the position's fill price (−4%).
- **Endgame.** No new buys in the last 24 steps (a position opened there cannot
  develop before the forced closing sale; it would only pay the entry fee and the
  closing fee). If nothing has filled by step 210, one fallback buy of 20% goes to
  the asset with the best 48-candle return, so the entry always has the filled trade
  the prize rules require.

The bot mirrors the replay ledger in exact integer arithmetic (BigInt, same floor
divisions as the harness): BTC balance, quantities, pending orders and fill prices.
It knows whether an order filled (the asset's next candle arrived at t + 15 min) or
was rejected (the candle never came). No floats, no clock, no randomness — the two
grading executions agree byte for byte.

## Why these parameters

Candidates compared on the frozen practice window (Dec 1–4) with a local simulator
mirroring the harness rules, then confirmed with the official `grade-local`:

- Fast systems (EMA 4/16, 24-candle breakouts, momentum rotation) bled fees:
  20–65 trades, fees 0.03–0.07 BTC, scores 0.88–0.99.
- A portfolio peak-brake (flatten everything at −2% from the equity peak) cut
  drawdown but also cut every recovery: scores fell to ~0.95.
- Donchian breakouts (48/24) reached ~1.01; the 96-candle time-series momentum with
  a 24-candle evaluation interval sat on a broad plateau (lookback 80–112, size
  30–40%, interval 24–32 all scored 1.01–1.04 with balanced half-window results:
  first half 0.98–0.99, second half 1.00–1.05). The center of the plateau was
  chosen, not the argmax, to avoid fitting the practice window.

## Practice-window result (official grade-local, this commit)

- Score **1,030,611,117,743 pBTC**, final BTC **1.0527**, worst drawdown **2.10%**
- 7 filled trades (ETH 1, SOL 3, RAY 3), 0 rejected decisions, fees 0.0099 BTC

## Known limits

- One practice window is one sample. The parameters were picked from a plateau, and
  the first half of the practice window (a choppy, falling tape for the alt/BTC
  ratios) still costs ~1–2%: the bot mostly stays flat there, it cannot make a
  falling market pay.
- In a final window with no 24h uptrend anywhere, the bot stays in BTC and scores
  close to 1.0 — by design; the fallback guarantees prize eligibility, not profit.
- The disaster stop never fired on the practice window. It exists for the tail: a
  single asset crashing between 6-hour evaluations.
