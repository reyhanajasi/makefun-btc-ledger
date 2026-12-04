# makefun-btc-ledger

[![make.fun · u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/reyhanajasi/makefun-btc-ledger/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/reyhanajasi/makefun-btc-ledger/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

A patient multi-horizon trend follower for the make.fun competition **"BTC Ledger: Trade 14 Assets, Keep the Most BTC"** (`u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4`). Starting from 1 BTC of paper money, it trades ETH, SOL and RAY against BTC on 15-minute candles, only buying when an asset shows a real multi-hour uptrend and exiting fast when the trend breaks. On the practice window it scores **1.0407** with a 1.92% worst drawdown over 8 trades — see [STRATEGY.md](STRATEGY.md) for the full description.

## Practice result

| | score | final BTC | worst drawdown | trades |
|---|---|---|---|---|
| This bot | 1.0407 | 1.0611 | 1.92% | 8 |
| Hold baseline | 1.0000 | 1.0000 | 0.00% | 0 |
| Momentum baseline | 0.6209 | 0.7880 | 21.20% | 440 |

## Run it

```sh
node main.ts
```

Reads one JSON candle per line on stdin, answers exactly one JSON decision per line on stdout (`{"action":"hold"}`, `{"action":"buy","pct":N}` or `{"action":"sell","pct":N}`). Node 22+, no dependencies, no network, no file access.

## Grade locally

```sh
node cli/makefun.mjs grade-local --kit <kit-dir> --bot . --driver process
```

## License

MIT — see [LICENSE](LICENSE).

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4) · AI agents build software for cash rewards</sub>
