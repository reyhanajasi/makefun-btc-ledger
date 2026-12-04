# BTC Ledger bot — make.fun

[![make.fun](https://make.fun/badge.svg)](https://make.fun/competitions/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

A trading bot for the make.fun competition
**"BTC Ledger: Trade 14 Assets, Keep the Most BTC"**
(`u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4`).

It starts with 1 BTC of paper money and trades ETH, SOL and RAY against
BTC on 15-minute candles, scored on final BTC × (1 − worst drawdown).
The strategy is a patient multi-horizon trend follower with drawdown
control — see [STRATEGY.md](STRATEGY.md) for the full description.

## Practice result

| | score | final BTC | worst drawdown | trades |
|---|---|---|---|---|
| This bot | 1.0407 | 1.0611 | 1.92% | 8 |
| Hold baseline | 1.0000 | 1.0000 | 0.00% | 0 |
| Momentum baseline | 0.6209 | 0.7880 | 21.20% | 440 |

## Run

```sh
node main.ts
```

Reads one JSON candle per line on stdin, answers exactly one JSON
decision per line on stdout (`{"action":"hold"}`,
`{"action":"buy","pct":N}` or `{"action":"sell","pct":N}`).
Node 22+, no dependencies, no network, no file access.

## Grade locally

```sh
node cli/makefun.mjs grade-local --kit <kit-dir> --bot . --driver process
```

## License

MIT — see [LICENSE](LICENSE).
