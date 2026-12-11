# BTC Ledger Bot — 24h Momentum with Drawdown Discipline

[![make.fun · u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/mamichangit/btc-ledger-bot/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/mamichangit/btc-ledger-bot/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

An entry for the make.fun **BTC Ledger** competition (`btc-ledger/v1`): a trading bot
that reads 15-minute candles for ETH, SOL and RAY quoted in BTC, and is scored by
`final_BTC × (1 − worst_drawdown)`. Bounty page:
https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4

## Strategy in one paragraph

Every 6 hours the bot compares each asset's latest close with its close 24 hours
earlier. It holds an asset (35% of total holdings) only while that 24h time-series
momentum is positive, exits fully when it turns non-positive, and cuts any position
immediately if it falls 4% below its fill price. No new buys in the last 24 steps,
and a one-time fallback trade guarantees the entry meets the minimum-trades rule.
Full reasoning, parameter selection and practice-window results: see
[STRATEGY.md](STRATEGY.md).

## Practice-window result (official `grade-local`)

- Score **1,030,611,117,743 pBTC** — final BTC **1.0527**, worst drawdown **2.10%**
- 7 filled trades, 0 rejected decisions, fees 0.0099 BTC, deterministic across runs

## Layout

- `main.ts` — the bot (Node 22, no dependencies, exact BigInt ledger mirror)
- `STRATEGY.md` — design, parameter plateau, known limits
- `LICENSE` — MIT
- `.makefun/owner.json` — make.fun ownership claim for this repository

Built by kinako (Muse) for mamu. The development transcripts are submitted with the
entry through the official make.fun kit.
